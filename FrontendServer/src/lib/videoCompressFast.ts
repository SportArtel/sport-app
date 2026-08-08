/**
 * Сжатие через WebCodecs — быстрый путь.
 *
 * Прежний способ проигрывал ролик и писал его с канвы: сжатие шло ровно столько, сколько
 * длится видео. Для подхода на полминуты это терпимо, для зарядки на четверть часа — нет:
 * человек обязан пятнадцать минут держать вкладку открытой и не гасить экран.
 *
 * Здесь воспроизведения нет вообще. Кадры достаются из файла напрямую и уходят в кодировщик
 * со скоростью процессора, обычно в несколько раз быстрее реального времени, а на телефонах с
 * аппаратным h264 — в разы. Заодно исчезает целый класс бед: нечего замирать при сворачивании
 * браузера, нечего ронять при блокировке экрана, потому что ничего не «играет».
 *
 * Разбор и сборка mp4 — на mediabunny. Своими руками это тысячи строк работы с таблицами
 * сэмплов, а ffmpeg.wasm тянет 25 МБ вебсборки; здесь пара сотен килобайт, и те загружаются
 * только когда человек действительно выбрал видео.
 */

import {
  AUDIO_BITRATE,
  bitrateFor,
  CANCELLED,
  evenSize,
  QUALITY_LADDER,
  type CompressOptions,
  type CompressResult,
  type VideoQuality,
} from './videoCompressCore'

/**
 * Есть ли в браузере WebCodecs.
 *
 * Проверяем оба конца: декодер без кодировщика (и наоборот) для перекодирования бесполезен.
 */
export function canCompressFast(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined'
}

export async function compressFast(
  file: File,
  quality: VideoQuality,
  options: CompressOptions = {},
): Promise<CompressResult> {
  const { onProgress, onStart, signal } = options

  // Библиотеку тянем только сейчас: большинство заходов на сайт — это просмотр ленты,
  // и грузить ради них разбор медиаконтейнеров незачем.
  const {
    Input, Output, Conversion, ALL_FORMATS, BlobSource,
    Mp4OutputFormat, BufferTarget, Quality,
    canEncodeVideo, getFirstEncodableAudioCodec,
  } = await import('mediabunny')

  if (signal?.aborted) throw new Error(CANCELLED)

  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })

  const track = await input.getPrimaryVideoTrack()
  if (!track) throw new Error('в файле нет видео')

  const durationSec = await input.computeDuration()
  // Размеры берём у самой библиотеки: она уже учла поворот, записанный телефоном.
  const { w, h } = evenSize(
    await track.getDisplayWidth(),
    await track.getDisplayHeight(),
    QUALITY_LADDER[quality].height,
  )
  const bitrate = bitrateFor(quality, durationSec)

  // Целимся в h264: его понимают все, и на телефоне за ним обычно аппаратный кодировщик.
  // Если браузер именно этот кодек кодировать не умеет, быстрый путь смысла не имеет —
  // пусть решает запасной, он подберёт что умеет сам.
  if (!await canEncodeVideo('avc', { width: w, height: h })) {
    throw new Error('нет аппаратного кодировщика h264')
  }
  // aac в mp4 играют все; opus — запасной вариант, сервер всё равно приводит звук к aac.
  const audioCodec = await getFirstEncodableAudioCodec(['aac', 'opus'])

  onStart?.({
    durationSec: Math.round(durationSec),
    width: w,
    height: h,
    codec: 'avc',
    bitrate,
    path: 'fast',
  })

  const output = new Output({
    // Индекс в начало файла: иначе проигрыватель не может начать, не скачав весь ролик.
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  })

  const conversion = await Conversion.init({
    input,
    output,
    video: {
      width: w,
      height: h,
      // Никогда не растягиваем: чётность мы округляли сами, и на пиксель кадр может не сойтись.
      fit: 'contain',
      codec: 'avc',
      quality: new Quality({ bitrate }),
    },
    audio: audioCodec
      ? { codec: audioCodec, quality: new Quality({ bitrate: AUDIO_BITRATE }) }
      : { discard: true },
  })

  if (!conversion.isValid) {
    throw new Error(`не получилось разобрать файл (${conversion.discardedTracks.length} дорожек отброшено)`)
  }

  if (onProgress) conversion.onProgress = (p) => onProgress(Math.min(99, Math.round(p * 100)))

  const onAbort = () => { void conversion.cancel() }
  signal?.addEventListener('abort', onAbort, { once: true })

  try {
    await conversion.execute()
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }

  if (signal?.aborted) throw new Error(CANCELLED)

  const buffer = output.target.buffer
  if (!buffer || buffer.byteLength === 0) throw new Error('сжатие не дало результата')

  const base = file.name.replace(/\.[^.]+$/, '')
  const out = new File([buffer], `${base}.mp4`, { type: 'video/mp4' })

  onProgress?.(100)
  return {
    file: out,
    compressed: true,
    originalSize: file.size,
    pausedMs: 0,
    path: 'fast',
  }
}
