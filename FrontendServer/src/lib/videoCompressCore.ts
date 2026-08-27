/**
 * Общая часть двух способов сжатия: типы, лесенка качества и расчёт битрейта.
 *
 * Способов ровно два. Быстрый (videoCompressFast) кодирует через WebCodecs со скоростью
 * процессора. Медленный (videoCompress) проигрывает ролик и пишет с экрана в реальном времени —
 * он остаётся для браузеров, где WebCodecs нет. Всё, что у них общее, лежит здесь: иначе
 * настройки качества разъезжаются между путями и один начинает отдавать не то, что другой.
 */

/** Причина в CompressResult, когда человек выбрал другой файл, не дождавшись первого. */
export const CANCELLED = 'отменено'

export type CompressResult = {
  /** Что отправлять. При неудаче — исходный файл. */
  file: File
  /** Сжали или вернули оригинал. */
  compressed: boolean
  originalSize: number
  /** Почему не сжали — для подписи в интерфейсе. */
  reason?: string
  /** Сколько обработка простояла: свёрнутая вкладка, затык декодера. Для диагностики. */
  pausedMs: number
  /** Каким путём шли. Разница в скорости десятикратная, и в логах её надо различать. */
  path: 'fast' | 'realtime'
}

/**
 * Каким способом браузер умеет писать картинку с канвы.
 *
 * `manual` — кадры подаём сами через `requestFrame()`, записывается ровно нарисованное.
 * `auto`   — канву опрашивает браузер по таймеру: дёрганее, но не зависит от `requestFrame`.
 * `none`   — не работает ни так, ни так, и сжатия на этом телефоне не будет.
 */
export type CaptureMode = 'manual' | 'auto' | 'none'

export type CompressStartInfo = {
  durationSec: number
  width: number
  height: number
  /** Во что кодируем. */
  codec: string
  /**
   * Размер кадра, который уходит в кодировщик. Отдельно от размеров исходника: спотыкается
   * кодировщик о него, а в логе до сих пор были видны только исходные 1080×1920.
   */
  canvasWidth?: number
  canvasHeight?: number
  /** С каким битрейтом пишем: на длинных роликах он ниже потолка. */
  bitrate: number
  path: 'fast' | 'realtime'
  /**
   * Как кадры попадают в запись на запасном пути: подаём сами (`manual`) или браузер
   * опрашивает канву (`auto`). `none` — не работает ни то, ни другое, и сжатия не будет.
   *
   * В логе нужно, чтобы видеть, на каких телефонах что не работает. Особенно `none`: такой
   * человек сжать ролик не может вообще, а сам он об этом не напишет — он просто уйдёт
   * пересжимать видео через телеграм или бросит попытку.
   */
  capture?: CaptureMode
  /**
   * Какие настройки записи телефон согласился принять: битрейт, нарезка по времени, оба или
   * ничего. Разведка перебирает их и отдаёт лучшие рабочие — а лог показывает, на чём именно
   * телефон споткнулся, вместо ещё одной недели догадок.
   */
  setup?: string
}

export type CompressOptions = {
  onProgress?: (percent: number) => void
  /**
   * Зовётся, когда параметры ролика уже известны и кодирование вот-вот начнётся.
   *
   * Нужен для диагностики: если вкладку убьёт нехваткой памяти, никакого события «упало» не
   * придёт — процесс браузера умирает молча. Зато видно отметку о начале без отметки о конце,
   * а вместе с ней и то, на чём именно телефон споткнулся.
   */
  onStart?: (info: CompressStartInfo) => void
  /** Разрешение готового ролика. По умолчанию — рекомендованное для его длины. */
  quality?: VideoQuality
  /**
   * Быстрый путь не смог, уходим на запасной.
   *
   * Отдельно от общей неудачи: тут сжатие всё ещё будет, просто вдесятеро дольше. В логах это
   * главный признак, что на телефонах какой-то модели WebCodecs не работает как обещано.
   */
  onFallback?: (reason: string) => void
  /**
   * Шаг обработки пройден.
   *
   * Отметки ставятся в хвосте запасного пути — там, где вкладка и умирает. Смысл ровно
   * такой же, как у чёрного ящика: события уходят по одному через sendBeacon, поэтому
   * последнее ДОШЕДШЕЕ и называет шаг, на котором телефону не хватило памяти. Никакого
   * «упало» браузер не пришлёт — процесс содержимого умирает молча.
   *
   * Шаги хвоста идут в этом порядке, и каждый из них — подозреваемый:
   *   playback_ended        — ролик доиграл, это те самые 99% на экране
   *   recorder_stopped      — кодировщик отдал последний кусок
   *   source_released       — отпущены декодер исходника, канва, поток и звуковой граф
   *   blob_ready            — куски собраны в один файл
   *   picture_check_started — заводим второй декодер, проверить картинку
   *   picture_check_done    — проверка ответила
   */
  onStage?: (stage: string, info: Record<string, unknown>) => void
  /** Отмена: человек выбрал другой файл, пока шло сжатие предыдущего. */
  signal?: AbortSignal
}

// ---------------------------------------------------------------------------
// Качество
// ---------------------------------------------------------------------------

export type VideoQuality = '480p' | '360p' | '240p'

/**
 * Лесенка качества.
 *
 * 480p при 2 Мбит/с — то, с чем жили до сих пор: на подходе видно и хват, и подбородок над
 * перекладиной, движение не рассыпается. Ниже спускаемся только ради длины: зарядку меряют
 * минутами, и постоянный битрейт превращает её в сотни мегабайт, которые человек отдаёт по
 * мобильной сети, а потом кто-то по такой же сети смотрит.
 */
export const QUALITY_LADDER: Record<VideoQuality, {
  height: number
  bitrate: number
  label: string
  hint: string
}> = {
  '480p': { height: 480, bitrate: 2_000_000, label: '480p',
            hint: 'как раньше — лучше видно детали' },
  '360p': { height: 360, bitrate: 1_200_000, label: '360p',
            hint: 'вдвое легче, движение и счёт видны' },
  '240p': { height: 240, bitrate:   600_000, label: '240p',
            hint: 'для самых длинных роликов' },
}

/** Дольше этого сжимать в 480p уже расточительно — и по времени, и по размеру. */
const LONG_CLIP_SEC = 3 * 60
const VERY_LONG_CLIP_SEC = 8 * 60

export function recommendedQuality(durationSec: number): VideoQuality {
  if (!isFinite(durationSec) || durationSec <= 0) return '480p'
  if (durationSec > VERY_LONG_CLIP_SEC) return '240p'
  if (durationSec > LONG_CLIP_SEC) return '360p'
  return '480p'
}

/** Стоит ли вообще спрашивать человека про качество, или ролик короткий и выбор не нужен. */
export function needsQualityChoice(durationSec: number): boolean {
  return isFinite(durationSec) && durationSec > LONG_CLIP_SEC
}

/**
 * Потолок размера готового ролика.
 *
 * Второй предохранитель поверх лесенки: даже на выбранном качестве очень длинный ролик не
 * должен разрастись до неподъёмного файла.
 */
const TARGET_MAX_BYTES = 120 * 1024 * 1024
/** Ниже не опускаемся даже на очень длинном ролике: там уже начинается каша вместо движения. */
const MIN_VIDEO_BITRATE = 500_000

export const AUDIO_BITRATE = 64_000

export function bitrateFor(quality: VideoQuality, durationSec: number): number {
  const base = QUALITY_LADDER[quality].bitrate
  if (!isFinite(durationSec) || durationSec <= 0) return base
  const fitted = (TARGET_MAX_BYTES * 8) / durationSec
  return Math.round(Math.min(base, Math.max(MIN_VIDEO_BITRATE, fitted)))
}

/**
 * Размер кадра, который кодировщик согласится принять.
 *
 * Кратность 16, а не 2. Чётность нужна субдискретизации 4:2:0, но аппаратные кодировщики в
 * Android работают макроблоками 16×16, и невыровненная сторона на части чипов не берётся
 * вовсе — молча, без ошибки и без единого байта на выходе.
 *
 * Появилось это как версия про телефон Алексея: его канва была 270×480, где 270 = 16·16 + 14,
 * а проходившая разведка писала 64×64. Версия не подтвердилась — 27 августа он снял тот же
 * ролик на выровненных 272×480 и получил то же молчание. Выравнивание оставлено потому, что
 * оно правильно само по себе и ничего не стоит: пропорции меняются меньше чем на процент,
 * а любому кодировщику так удобнее. Но причина была не в нём.
 */
export function encoderSize(width: number, height: number, targetHeight: number): { w: number; h: number } {
  const scale = Math.min(1, targetHeight / height)
  return {
    w: Math.max(16, Math.round((width * scale) / 16) * 16),
    h: Math.max(16, Math.round((height * scale) / 16) * 16),
  }
}

export function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} МБ`
    : `${Math.max(1, Math.round(bytes / 1024))} КБ`
}

// ---------------------------------------------------------------------------
// Разведка файла
// ---------------------------------------------------------------------------

export type VideoProbe = { durationSec: number; width: number; height: number }

/**
 * Длительность и размер кадра до начала обработки.
 *
 * Нужны, чтобы решить, спрашивать ли про качество: у пятнадцатиминутной зарядки выбор надо
 * предложить ДО кодирования, иначе человек прождёт впустую и переделает всё заново. Читаем
 * элементом video, а не разбором контейнера: браузер сам применит поворот и заглянет в файл
 * ровно настолько, насколько нужно для метаданных.
 */
export function probeVideoFile(file: File): Promise<VideoProbe | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    const done = (result: VideoProbe | null) => {
      URL.revokeObjectURL(url)
      video.removeAttribute('src')
      resolve(result)
    }
    video.preload = 'metadata'
    video.onloadedmetadata = () => {
      const { duration, videoWidth, videoHeight } = video
      done(isFinite(duration) && duration > 0 && videoWidth > 0
        ? { durationSec: duration, width: videoWidth, height: videoHeight }
        : null)
    }
    video.onerror = () => done(null)
    video.src = url
  })
}

/**
 * Дольше этого картинку не ждём. Файл лежит в памяти, и первый кадр из него телефон достаёт
 * за доли секунды; запас здесь на медленный аппарат, а не на сомнительный файл.
 */
const PICTURE_CHECK_TIMEOUT_MS = 4_000

/**
 * Показывает ли файл картинку.
 *
 * Именно картинку, а не объявленную видеодорожку — это разные вещи, и разница стоила нам
 * подхода №31. MediaRecorder пишет заголовок дорожки в момент старта записи, ещё до первого
 * кадра. Если кадры потом так и не пришли, в файле остаётся дорожка, о которой и `videoWidth`,
 * и ffprobe рапортуют «vp8, 1080×1920», — а смотреть там нечего.
 *
 * Поэтому спрашиваем не контейнер, а декодер: requestVideoFrameCallback зовётся, только когда
 * настоящий кадр отдан на отрисовку. Нет кадров — не позовётся, и мы уйдём по таймауту.
 * Там, где его нет, остаётся прежняя проверка по заголовку: она слабее, но хуже, чем было,
 * от неё не станет.
 */
export function hasPicture(blob: Blob): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const video = document.createElement('video') as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number
    }
    let timer: ReturnType<typeof setTimeout> | null = null
    // Свёрнутую вкладку браузер придерживает вместе с воспроизведением, и кадра можно не
    // дождаться у совершенно исправного ролика. Это «не знаю», а не «картинки нет»: молча
    // забраковать хорошее сжатие дороже, чем пропустить — на сервере стоит та же проверка.
    let undecidable = document.hidden
    const onHidden = () => { if (document.hidden) undecidable = true }
    document.addEventListener('visibilitychange', onHidden)

    const done = (result: boolean) => {
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onHidden)
      video.onerror = null
      video.onloadeddata = null
      video.pause()
      URL.revokeObjectURL(url)
      video.removeAttribute('src')
      resolve(result)
    }

    timer = setTimeout(() => done(undecidable), PICTURE_CHECK_TIMEOUT_MS)
    // Без звука и без показа: проверка идёт в стороне от интерфейса, а беззвучное
    // воспроизведение разрешено без жеста человека — иначе кадры никуда не поедут.
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.onerror = () => done(false)

    if (typeof video.requestVideoFrameCallback === 'function') {
      video.requestVideoFrameCallback(() => done(true))
      video.onloadeddata = () => { video.play().catch(() => {}) }
    } else {
      video.onloadeddata = () => done(video.videoWidth > 0)
    }
    video.src = url
  })
}
