import { useEffect, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { api, ensureFreshAccessToken } from '@/lib/api'
import { DiaryChart, StatTile } from '@/components/charts/Charts'
import WeekDeadline, { weekTimeLeft } from '@/components/WeekDeadline'
import MoveSetForm, { moveNotice } from '@/components/MoveSetForm'
import type { WorkoutLog, WorkoutDay, Measurement } from '@/types'
import { freeResultLabel, unitLabel } from '@/types'
import {
  compressVideo, canCompressVideo, describeVideoSupport, formatSize, CANCELLED,
  probeVideoFile, recommendedQuality, needsQualityChoice, QUALITY_LADDER, bitrateFor,
  type VideoQuality,
} from '@/lib/videoCompress'
import { reportClientEvent } from '@/lib/clientLog'
import { useAuth } from '@/context/AuthContext'

const today = () => new Date().toISOString().slice(0, 10)

/**
 * Отправка идёт в две стадии, и вторая не видна человеку: после того как байты ушли, сервер
 * ещё перекодирует ролик, не отвечая. Без разделения индикатор замирает на 99% с подписью
 * «загрузка» — выглядит как повисшая страница, и её закрывают, теряя подход.
 *
 * Поэтому на экране это разные шаги — 2 и 3, — а не один затянувшийся: молчаливое ожидание
 * должно быть названо, иначе оно читается как поломка.
 */
type UploadPhase = 'idle' | 'uploading' | 'processing'

/**
 * Ход одной попытки отправки — то, что об этих двух шагах можно измерить с этой стороны.
 *
 * На экране шаги 2 и 3 разделены, а в логе до сих пор были одним числом, и семиминутная
 * отправка не раскладывалась на «телефон отдавал байты» и «сервер молчал». Разбирать при этом
 * нечего: по логам сервера видно, что тело запроса он получает от nginx за триста миллисекунд,
 * а сколько шло само тело — не видно вообще, потому что nginx копит его целиком и только потом
 * будит приложение. Всё, что происходит на шаге 2, знает один телефон.
 *
 * Поэтому здесь не только граница шагов, но и то, чем отличается медленный канал от вставшего:
 * четверти отправки, скрытая вкладка и попытки браузера начать тело заново.
 */
type UploadAttempt = {
  startedAt: number
  /** Когда ушёл последний байт: граница шага 2 и шага 3. Ноль — до конца не дошло. */
  sentAt: number
  loaded: number
  /**
   * Сколько прошло к четверти, половине и трём четвертям.
   *
   * Одна средняя скорость не отличает «канал был плох с самого начала» от «встало на середине»,
   * а лечится это разным: первое — размером файла, второе — вообще не размером.
   */
  quarterMs: number[]
  /** Сколько раз счётчик отправленного пошёл назад — браузер начал тело заново. */
  restarts: number
  /** Сколько отправка шла со скрытой вкладкой и сколько раз вкладка пряталась. */
  hiddenMs: number
  hiddenCount: number
  /** Начало текущего скрытого промежутка. Ноль — вкладка на виду. */
  hiddenSince: number
}

const startAttempt = (): UploadAttempt => ({
  startedAt:   Date.now(),
  sentAt:      0,
  loaded:      0,
  quarterMs:   [],
  restarts:    0,
  hiddenMs:    0,
  hiddenCount: 0,
  // Отправку могли начать из уже свёрнутой вкладки — тогда скрытый промежуток идёт со старта.
  hiddenSince: document.visibilityState === 'hidden' ? Date.now() : 0,
})

/** Закрывает незавершённый скрытый промежуток: отчёт может лечь ровно посреди него. */
function settleHidden(a: UploadAttempt): void {
  if (!a.hiddenSince) return
  a.hiddenMs += Date.now() - a.hiddenSince
  a.hiddenSince = 0
}

/**
 * Сколько шли байты и сколько после этого молчал сервер.
 *
 * Пока отправка не дошла до конца, всё прошедшее — это шаг 2: сервер о ней ещё не знает.
 */
function attemptTiming(a: UploadAttempt): { uploadMs: number; serverMs: number } {
  const now = Date.now()
  return a.sentAt
    ? { uploadMs: a.sentAt - a.startedAt, serverMs: now - a.sentAt }
    : { uploadMs: now - a.startedAt, serverMs: 0 }
}

/**
 * Столько же, сколько принимают nginx и сервер.
 *
 * Проверять надо здесь: сервер отвергает такой файл сразу по заголовкам и обрывает соединение,
 * а браузер показывает это как обычный сбой сети. Человек видит «связь прервалась», жмёт повтор
 * и снова гонит полтерабайта трафика — так один участник отправлял ролик на 526 МБ семь раз
 * подряд, каждый раз впустую.
 */
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024

/**
 * Потолок для НЕсжатого файла — ниже серверного.
 *
 * Серверный предел отвечает на вопрос «что мы согласны принять», а этот — на вопрос «что
 * реально доедет с телефона». Мобильная отдача — это единицы мегабит в секунду, и предел
 * здесь про терпение сети, а не про сервер: nginx тело запроса буферизует, так что время
 * отдачи с телефона его 300-секундного ожидания вообще не тратит — 112 МБ доехали за
 * 151 секунду, и бэкенд получил их за 716 мс.
 *
 * Пока остаётся 150 МБ, хотя логи позволяют и больше: 112 МБ по мобильной сети на 725 КБ/с
 * уходят целиком, а обрывы начинались только на 383–400 МБ. Поднять порог — значит признать,
 * что несжатый ролик это нормальный путь, и заодно закрыть себе главный вопрос: помогло ли
 * освобождение памяти в запасном пути. Сначала пусть сжатие честно доработает до конца хоть
 * на одном телефоне, где раньше умирало, — а расширение порога подождёт до этого ответа.
 */
const MAX_UNCOMPRESSED_BYTES = 150 * 1024 * 1024

/** Столько же, сколько примет сервер. Фото с телефона весит единицы мегабайт. */
const MAX_PHOTO_BYTES = 30 * 1024 * 1024
/** Фото на подход из «Разного» — как и на сервере; столько же Telegram кладёт в один альбом. */
const MAX_PHOTOS = 10

/**
 * Обходной путь для телефонов, которые не умеют сжимать сами.
 *
 * Сжатие в браузере держится на WebCodecs, а где их нет — на записи с канвы в реальном
 * времени, и вот этот запасной путь на Firefox под Android до конца не доходит: на длинном
 * ролике вкладку убивает раньше, чем сжатие успевает отдать результат. Сказать такому
 * человеку «дайте сжатию доработать» — значит послать его по кругу, который не замыкается.
 *
 * Телеграм делает ровно то же самое, только на своей стороне и надёжно: 480p на выходе —
 * это h264, который наш сервер даже не перекодирует, а только перекладывает в другой
 * контейнер (секунды вместо полуминуты), и весит он раз в двадцать меньше оригинала.
 *
 * Сжимать — в «Избранном», а не в канале группы: в канал подход теперь выкладывает сам
 * сайт, и ролик, сжатый через канал, оказался бы там дважды.
 *
 * Подсказка живёт в двух местах, и расходиться этим текстам нельзя.
 */
function TelegramTip({ tone }: { tone: 'calm' | 'alarm' }) {
  const base = tone === 'alarm' ? 'text-red-800' : 'text-neutral-500'
  return (
    <p className={`text-xs ${base}`}>
      Телефон снимает щедро — минута тянет на 150–200 МБ. Если отправка не идёт или сжатие
      подводит, есть обходной путь: отправьте ролик себе в «Избранное» в Telegram с качеством
      480p, скачайте сжатое обратно на телефон и приложите сюда уже его. Файл станет легче
      примерно в двадцать раз и уйдёт за секунды.
    </p>
  )
}

/** «2 мин», «15 мин», «40 сек» — чтобы ожидание было названо словами, а не процентами. */
function humanDuration(sec: number): string {
  if (sec < 90) return `${Math.round(sec)} сек`
  return `${Math.round(sec / 60)} мин`
}

function uploadErrorText(e: any): string {
  if (e?.response?.data?.detail) return e.response.data.detail
  if (e?.response?.status === 401) {
    // Обновление страницы здесь — худший совет: выбранный файл живёт только в этой вкладке и
    // перезагрузку не переживает. А вот вход в соседней вкладке возвращает сессию, не трогая
    // форму, — и повтор отправки уходит уже с новым токеном.
    return 'Сессия истекла. Войдите заново в соседней вкладке и нажмите «Повторить отправку» — ' +
           'выбранное видео останется. Если обновить эту страницу, файл придётся выбирать заново.'
  }
  // Ответа нет вообще: оборвалась связь или браузер отменил запрос.
  if (!e?.response) {
    return 'Связь прервалась во время отправки. Видео никуда не делось — нажмите «Повторить отправку».'
  }
  return 'Не удалось сохранить подход'
}

/**
 * Подходы «Разного» — списком: график по ним строить не из чего, результат записан словами.
 * Переноса тут нет: из «Разного» подходу некуда переехать, зачётным упражнениям нужно число.
 */
function FreeSetsList({ days, onDelete }: { days: WorkoutDay[]; onDelete: (setId: number) => void }) {
  const sets = [...days].reverse().flatMap((d) => d.sets.map((s) => ({ ...s, date: d.date })))
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
      <h3 className="text-base font-semibold text-neutral-900">Мои подходы</h3>
      <ul className="mt-2 divide-y divide-neutral-100">
        {sets.map((s) => (
          <li key={s.id} className="py-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            <span className="text-neutral-500 whitespace-nowrap">{fmtDay(s.date)}</span>
            <span className={s.removed ? 'text-neutral-400 line-through' : 'text-neutral-900'}>{freeResultLabel(s)}</span>
            {s.videoUrl && !s.removed && (
              <a href={s.videoUrl} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline">
                {s.mediaKind !== 'photo' ? 'видео' : s.photoUrls.length > 1 ? `фото ×${s.photoUrls.length}` : 'фото'}
              </a>
            )}
            {s.removed && (
              <span className="text-amber-700">снят администратором{s.removedReason ? `: ${s.removedReason}` : ''}</span>
            )}
            {s.editable && (
              <button type="button" onClick={() => onDelete(s.id)}
                      className="text-xs text-neutral-400 hover:text-red-600 transition">
                удалить
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Подходы участника. Каждый подход — отдельная запись со своим видео: за день их может быть
 * сколько угодно (18, потом 16, потом 15).
 *
 * В зачёт недели идёт лучший подход, поэтому записывать всё подряд безопасно — лишние лёгкие
 * подходы недельный максимум не уменьшают. Это прямо написано в интерфейсе, иначе люди будут
 * бояться «испортить себе статистику» и перестанут записывать.
 */
export default function WorkoutDiary({ exerciseId, exerciseName, measurement }: { exerciseId: number; exerciseName: string; measurement?: Measurement }) {
  const qc = useQueryClient()
  const { user } = useAuth()
  // Бот не подключён — о реакциях под постом человек не узнает. Сказать об этом уместнее всего,
  // когда пост только что ушёл.
  const notify = user?.telegramNotify
  const connectBotUrl = notify && !notify.connected ? notify.connectUrl : null
  const fileRef = useRef<HTMLInputElement>(null)
  // «Разное»: упражнение и результат пишутся словами, числа и зачёта там нет.
  const free = measurement === 'FREE'
  const [reps, setReps] = useState('')
  // День подхода — сегодняшний, пока человек сам не выбрал другой. Не день, когда открыли
  // страницу: вкладку на телефоне не закрывают сутками, и запомненная при открытии дата назавтра
  // записывала подход вчерашним днём — в дневнике один день выходил двойным, а следующий пустым.
  const [pickedDate, setPickedDate] = useState<string | null>(null)
  const [currentDay, setCurrentDay] = useState(today())
  const date = pickedDate ?? currentDay
  const [note, setNote] = useState('')
  const [freeName, setFreeName] = useState('')
  const [freeResult, setFreeResult] = useState('')
  const [video, setVideo] = useState<File | null>(null)
  // Фото к «Разному» — до десяти разом. Видео при этом нет: к подходу либо одно, либо другое.
  const [photos, setPhotos] = useState<File[]>([])
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([])
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Сжатие идёт в реальном времени, поэтому у него свой индикатор: без него человек не
  // понимает, почему кнопка не нажимается, и жмёт её ещё раз.
  const [squeeze, setSqueeze] = useState<number | null>(null)
  const [videoInfo, setVideoInfo] = useState<{ saved: number; reason?: string } | null>(null)
  const [phase, setPhase] = useState<UploadPhase>('idle')
  const [done, setDone] = useState(false)
  // Галочка «выложить в канал» стоит так, как человек оставил её в прошлый раз: участники
  // просили, чтобы она помнила их выбор. Прошлый выбор помнит сервер — он общий у сайта и
  // приложения, — а здесь только то, что переставили сейчас.
  const [postChoice, setPostChoice] = useState<boolean | null>(null)
  const [doneToTelegram, setDoneToTelegram] = useState(false)
  // Что ушло — видео или сколько фото: к моменту подтверждения выбранное уже сброшено.
  const [donePhotos, setDonePhotos] = useState(0)
  // Длительность ролика = длительность сжатия. На двухминутном подходе это уже стоит сказать
  // заранее, иначе человек ждёт секунды и уходит со страницы на середине.
  const [clipSec, setClipSec] = useState<number | null>(null)
  // Длинный ролик ждёт решения о качестве: файл выбран, но кодировать ещё не начали.
  const [pending, setPending] = useState<{ file: File; durationSec: number } | null>(null)
  // Подход, записанный не в то упражнение. Выбор нового раздела показываем поверх страницы:
  // жмут «перенести» в таблице, а она бывает на полтора экрана, и панель под ней осталась бы
  // за краем видимого.
  const [moving, setMoving] = useState<{ id: number; repetitions: number; weekBest: boolean } | null>(null)
  const [moved, setMoved] = useState<string | null>(null)
  const [quality, setQuality] = useState<VideoQuality>('480p')
  // Быстрый путь кодирует со скоростью процессора, запасной — со скоростью воспроизведения.
  // Разница в ожидании десятикратная, и обещать одно вместо другого нельзя.
  const [compressPath, setCompressPath] = useState<'fast' | 'realtime' | null>(null)
  // Сжатие предыдущего файла надо уметь прервать: оно идёт в реальном времени, и если человек
  // выбрал другой ролик, старая обработка не только жжёт батарею, но и перезапишет выбор.
  const compressRef = useRef<AbortController | null>(null)
  // Размер того, что человек снял, до всякого сжатия — по нему видно, справилось ли сжатие
  // вообще. В состоянии его держать незачем: на экран он не выводится.
  const originalSizeRef = useRef(0)
  // Ход текущей попытки отправки, для диагностики обрыва и медленной сети.
  const attemptRef = useRef<UploadAttempt>(startAttempt())

  // Что происходило в момент, когда страница закрылась. Читаем из обработчика pagehide,
  // поэтому держим в ссылке, а не в замыкании эффекта.
  const liveRef = useRef({ phase, progress, squeeze, size: 0 })
  liveRef.current = { phase, progress, squeeze, size: video?.size ?? photos.reduce((a, f) => a + f.size, 0) }

  // Вкладку вернули на экран назавтра или она простояла открытой за полночь — в поле уже новый день.
  useEffect(() => {
    const refresh = () => setCurrentDay(today())
    document.addEventListener('visibilitychange', refresh)
    const timer = setInterval(refresh, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      clearInterval(timer)
    }
  }, [])

  // Миниатюры выбранных фото: видно, то ли выбрано, ещё до отправки.
  useEffect(() => {
    const urls = photos.map((f) => URL.createObjectURL(f))
    setPhotoPreviews(urls)
    return () => urls.forEach((u) => URL.revokeObjectURL(u))
  }, [photos])

  useEffect(() => {
    const onHide = () => {
      const s = liveRef.current
      // Сжатие сообщает о себе отдельно: там статус отправки ещё idle, и раньше уход со
      // страницы посреди обработки не оставлял в логах ни строчки — ровно те случаи, когда
      // телефон не вытягивал кодирование и вкладку убивало.
      if (s.squeeze !== null) {
        reportClientEvent('video_compress_interrupted', { percent: s.squeeze, size: s.size })
        return
      }
      if (s.phase === 'idle') return
      const attempt = attemptRef.current
      settleHidden(attempt)
      reportClientEvent('workout_upload_interrupted', {
        phase: s.phase, percent: s.progress ?? -1, size: s.size,
        // Сколько человек продержался и был ли он всё это время на другой вкладке: страницу
        // закрывают как раз тогда, когда отправка встала, и различить эти два случая надо.
        ...attemptTiming(attempt),
        restarts: attempt.restarts,
        hiddenMs: attempt.hiddenMs, hiddenCount: attempt.hiddenCount,
      })
    }
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      compressRef.current?.abort()
    }
  }, [])

  const { data } = useQuery<WorkoutLog>(
    ['workouts', exerciseId],
    async () => (await api.get('/me/workouts', { params: { exerciseId, days: 180 } })).data,
    { enabled: !!exerciseId },
  )
  const postToTelegram = postChoice ?? data?.telegramChannel?.postToTelegram ?? true

  const save = useMutation(
    async () => {
      const form = new FormData()
      form.append('exerciseId', String(exerciseId))
      if (free) {
        form.append('freeName', freeName.trim())
        if (freeResult.trim()) form.append('freeResult', freeResult.trim())
      } else {
        form.append('repetitions', reps)
      }
      // Сегодняшний день берём в момент отправки: поле могло ещё не успеть обновиться.
      form.append('performedOn', pickedDate ?? today())
      if (note.trim()) form.append('note', note.trim())
      // До видео: поля после файла сервер уже не прочтёт — он берёт их вместе с файлом.
      if (data?.telegramChannel) form.append('postToTelegram', postToTelegram ? '1' : '0')
      if (photos.length > 0) for (const f of photos) form.append('photo', f, f.name)
      else form.append('video', video!, video!.name)
      // Сколько байт реально ушло до обрыва и сколько это заняло. Без этих двух чисел
      // «связь прервалась» неотличимо от «сервер отверг запрос, не начав его читать»:
      // первое лечится размером файла, второе — лимитами, и лечить наугад нечего.
      //
      // Отсчёт начинаем до обновления токена, а не после: для человека шаг 2 идёт уже с этой
      // секунды — он смотрит на «0%», пока мы ходим за токеном, и если поход подвиснет, ждать
      // будет он, а не отчёт.
      const attempt = startAttempt()
      attemptRef.current = attempt
      // Свёрнутая вкладка — первый подозреваемый в семиминутной отправке: телефон придерживает
      // фоновую страницу, а в логе «плохой канал» и «ушли из вкладки» до сих пор выглядели
      // одинаково — те же байты за то же время без всякой пометки, чем человек был занят.
      const onVisibility = () => {
        if (document.visibilityState === 'hidden') {
          attempt.hiddenSince = Date.now()
          attempt.hiddenCount += 1
        } else {
          settleHidden(attempt)
        }
      }
      document.addEventListener('visibilitychange', onVisibility)
      try {
        // Токен обновляем до отправки, а не после неудачи: иначе телефон отдаёт всё видео
        // впустую и получает 401 на последнем байте.
        await ensureFreshAccessToken()
        setProgress(0)
        setPhase('uploading')
        await api.post('/me/workouts', form, {
          skipAuthRedirect: true,
          onUploadProgress: (e) => {
            // Счётчик пошёл назад — браузер начал тело заново, обычно после обрыва соединения,
            // которое он переиспользовал. Для человека это удвоенное ожидание на ровном месте,
            // и в логе такое видно только отсюда: снаружи это одна успешная отправка.
            if (e.loaded < attempt.loaded) attempt.restarts += 1
            attempt.loaded = e.loaded
            if (!e.total) return
            const percent = Math.round((e.loaded / e.total) * 100)
            while (attempt.quarterMs.length < 3 && percent >= 25 * (attempt.quarterMs.length + 1)) {
              attempt.quarterMs.push(Date.now() - attempt.startedAt)
            }
            setProgress(percent)
            // Байты кончились — дальше сервер молча перекодирует, и это самая долгая часть.
            if (percent >= 100) {
              if (!attempt.sentAt) attempt.sentAt = Date.now()
              setPhase('processing')
            }
          },
        })
      } finally {
        document.removeEventListener('visibilitychange', onVisibility)
        settleHidden(attempt)
      }
    },
    {
      onSuccess: () => {
        // Сколько ушло и за сколько. Обрыв отправки мы уже писали, а удачную — нет, и сравнить
        // «медленно, но дошло» с «оборвалось» было не с чем.
        const attempt = attemptRef.current
        const { uploadMs, serverMs } = attemptTiming(attempt)
        reportClientEvent('workout_upload_done', {
          sentBytes: attempt.loaded,
          // Шаг 2 и шаг 3 по отдельности. Раньше здесь стояло одно число на оба, и отправка,
          // которая семь минут ползла по сети, ничем не отличалась от семи минут обработки.
          uploadMs, serverMs,
          elapsedMs: uploadMs + serverMs,
          // Скорость считаем только по сетевой части: работа сервера занижала её тем сильнее,
          // чем короче ролик, и «медленный канал» приходилось прикидывать на глаз.
          kbPerSec: Math.round(attempt.loaded / 1024 / Math.max(1, uploadMs / 1000)),
          ms25: attempt.quarterMs[0] ?? 0,
          ms50: attempt.quarterMs[1] ?? 0,
          ms75: attempt.quarterMs[2] ?? 0,
          restarts: attempt.restarts,
          hiddenMs: attempt.hiddenMs, hiddenCount: attempt.hiddenCount,
        })
        setReps(''); setNote(''); setFreeName(''); setFreeResult(''); setVideo(null); setError(null); setVideoInfo(null)
        // Дата — про один подход: следующий снова пишется сегодняшним днём. Галочка «выложить»
        // остаётся как была: так её запомнил и сервер.
        setPickedDate(null)
        setDoneToTelegram(!!data?.telegramChannel && postToTelegram)
        setDonePhotos(photos.length)
        setPhotos([])
        if (fileRef.current) fileRef.current.value = ''
        // Подтверждение держим на экране до следующего действия: человек только что смотрел
        // на два индикатора подряд и должен увидеть, чем всё кончилось, а не пустую форму.
        setDone(true)
        qc.invalidateQueries(['workouts', exerciseId])
      },
      // Файл намеренно не сбрасываем: человек снял подход один раз, и терять его из-за
      // оборвавшейся связи он не должен — форма остаётся готовой к повтору.
      onError: (e: any) => {
        setError(uploadErrorText(e))
        const attempt = attemptRef.current
        reportClientEvent('workout_upload_failed', {
          phase: liveRef.current.phase,
          percent: liveRef.current.progress ?? -1,
          // Что отправляли и что было до сжатия: один и тот же сбой на 380 МБ означает
          // разное, если это оригинал, который сжать не удалось, и если это результат сжатия.
          sentBytes: video?.size ?? photos.reduce((a, f) => a + f.size, 0),
          originalBytes: originalSizeRef.current,
          compressed: !!videoInfo && videoInfo.saved > 0,
          compressPath: compressPath ?? 'none',
          compressSkipReason: videoInfo?.reason ?? '',
          type: video?.type ?? (photos.length > 0 ? `${photos.length} photos` : ''),
          // Дошло ли до сервера хоть что-то и за сколько. Четверти сюда не кладём: где именно
          // оборвалось, уже сказано в percent, а в строку лога влезает двадцать полей.
          uploadedBytes: attempt.loaded,
          ...attemptTiming(attempt),
          restarts: attempt.restarts,
          hiddenMs: attempt.hiddenMs, hiddenCount: attempt.hiddenCount,
          status: e?.response?.status ?? 0,
          code: e?.response?.data?.code ?? e?.code ?? 'NO_RESPONSE',
          // Ответ без нашего JSON — значит отвечали не мы, а nginx или промежуточный прокси.
          // Ровно этого не хватило, чтобы понять августовские 413 с первого взгляда.
          answeredBy: e?.response ? (e.response.data?.code ? 'app' : 'proxy') : 'none',
          bodyHint: typeof e?.response?.data === 'string' ? e.response.data.slice(0, 120) : '',
        })
      },
      onSettled: () => { setProgress(null); setPhase('idle') },
    },
  )

  const remove = useMutation(
    async (id: number) => api.delete(`/me/workouts/${id}`),
    {
      // Удалённый подход исчезает не только из дневника: он мог быть зачётным за неделю,
      // и лента с таблицей показывали бы его ещё долго после удаления.
      onSuccess: () => {
        qc.invalidateQueries(['workouts', exerciseId])
        qc.invalidateQueries(['feed'])
        qc.invalidateQueries(['weekly'])
      },
    },
  )

  const days = data?.days ?? []
  const totals = data?.totals
  const week = data?.currentWeek

  /**
   * Идёт ли подход в зачёт ТЕКУЩЕЙ недели.
   *
   * В дневнике полгода истории, и старый подход с тем же числом повторений к зачёту
   * отношения не имеет — предупреждать о нём значит пугать зря.
   */
  const isWeekBestNow = (id: number) => {
    const day = days.find((d) => d.sets.some((s) => s.id === id))
    const set = day?.sets.find((s) => s.id === id)
    return !!(week && day && set && day.date >= week.from && day.date <= week.to && set.repetitions === week.best)
  }

  /**
   * Выбран файл.
   *
   * Короткий ролик сжимаем сразу — там выбирать нечего, а лишний вопрос только мешает. Длинный
   * сначала показываем: качество надо решить ДО кодирования, иначе человек прождёт обработку
   * впустую и запустит её заново с другими настройками.
   */
  /**
   * Выбраны файлы. Видео — одно, и дальше оно идёт через сжатие. Фото — только в «Разном», до
   * десяти, и сжимать их здесь незачем: сервер сам уменьшит снимки и уберёт из них метаданные —
   * вместе с координатами, где они сделаны.
   */
  const pickFiles = (list: File[]) => {
    const images = list.filter((f) => f.type.startsWith('image/'))
    if (images.length === 0) {
      if (list.length > 1) { setError('Видео — одно на подход. Несколько видео — это несколько подходов.'); return }
      void pickFile(list[0])
      return
    }
    if (!free) {
      setError('Фото подходит только для «Разного». В зачётных упражнениях нужно видео: по нему считают повторения.')
      return
    }
    if (images.length !== list.length) {
      setError(`К подходу — одно видео или до ${MAX_PHOTOS} фото, вместе их не приложить.`)
      return
    }
    if (images.length > MAX_PHOTOS) {
      setError(`Не больше ${MAX_PHOTOS} фото на подход, а выбрано ${images.length}.`)
      return
    }
    compressRef.current?.abort()
    compressRef.current = null
    setVideo(null); setVideoInfo(null); setPending(null); setSqueeze(null); setDone(false); setError(null)
    setPhotos(images)
  }

  const pickFile = async (f: File) => {
    compressRef.current?.abort()
    compressRef.current = null
    setError(null); setVideoInfo(null); setDone(false); setVideo(f); setPhotos([])
    setPending(null); setSqueeze(null)
    originalSizeRef.current = f.size
    // До всякой обработки: что этот браузер вообще умеет. Дальше по логу видно не только чем
    // кончилось, но и с чем начинали — без этого разбор упирается в догадки о чужом телефоне.
    reportClientEvent('video_browser_support', { size: f.size, type: f.type, ...describeVideoSupport() })
    if (!canCompressVideo()) return

    const probe = await probeVideoFile(f)
    setClipSec(probe?.durationSec ?? null)
    const recommended = probe ? recommendedQuality(probe.durationSec) : '480p'
    setQuality(recommended)

    if (probe && needsQualityChoice(probe.durationSec)) {
      setPending({ file: f, durationSec: probe.durationSec })
      return
    }
    void runCompression(f, recommended)
  }

  const runCompression = async (f: File, chosen: VideoQuality) => {
    setPending(null)
    const ctrl = new AbortController()
    compressRef.current = ctrl
    setSqueeze(0)

    const startedAt = Date.now()
    // Чем шло сжатие, знает только onStart, а нужно это в отчёте о результате.
    let capture = ''
    let clipDurationSec = 0

    const res = await compressVideo(f, {
      quality:    chosen,
      onProgress: setSqueeze,
      signal:     ctrl.signal,
      onStart: (info) => {
        setClipSec(info.durationSec)
        setCompressPath(info.path)
        capture = info.capture ?? ''
        clipDurationSec = info.durationSec
        reportClientEvent('video_compress_started', {
          size: f.size, type: f.type, quality: chosen, ...info,
        })
      },
      // Быстрый путь не смог — дальше будет медленный. Знать об этом важнее всего остального:
      // именно так выяснится, что на каких-то телефонах WebCodecs только обещан.
      onFallback: (reason) => reportClientEvent('video_compress_slow_path', {
        reason, size: f.size, type: f.type,
      }),
      // Чёрный ящик хвоста. Событий много и идут они подряд, но только в последние секунды
      // обработки и только по одному короткому beacon на шаг — это дешевле, чем ещё раз
      // выяснять судьбу вкладки по записи экрана с телефона.
      onStage: (name, info) => reportClientEvent('video_compress_stage', {
        stage: name, size: f.size, ...info,
      }),
    })

    // Пока шло сжатие, человек мог выбрать другой файл — его результат уже в состоянии,
    // и затирать его нельзя.
    if (ctrl.signal.aborted || res.reason === CANCELLED) return
    compressRef.current = null
    setSqueeze(null)
    setVideo(res.file)
    setVideoInfo(res.compressed
      // Причину несёт и удачное сжатие: вторая попытка проходит без звука, и человеку надо
      // сказать, почему его ролик стал немым. Иначе он решит, что звук пропал сам.
      ? { saved: res.originalSize - res.file.size, reason: res.reason }
      : { saved: 0, reason: res.reason })
    // Запасной путь означает, что на сервер уедет оригинал — а это как раз те десятки
    // мегабайт, на которых отправка с телефона и обрывается.
    if (!res.compressed) {
      reportClientEvent('video_compress_fallback', {
        reason: res.reason ?? '', size: f.size, type: f.type,
        pausedMs: res.pausedMs, path: res.path, capture,
      })
      return
    }
    // Удачное сжатие до сих пор не оставляло в логе ни строчки: были отметки о начале, о
    // пропуске и о провале, а чем кончилось хорошее — неизвестно. Из-за этого немой подход
    // №31 пришлось вычислять арифметикой по весу файла вместо того, чтобы прочитать.
    reportClientEvent('video_compress_done', {
      path: res.path, capture, durationSec: clipDurationSec,
      fromBytes: res.originalSize, toBytes: res.file.size,
      // Во сколько раз полегчало: по этому числу видно вырожденный результат вроде «в 240 раз».
      shrankTimes: Math.round((res.originalSize / Math.max(1, res.file.size)) * 10) / 10,
      elapsedMs: Date.now() - startedAt, pausedMs: res.pausedMs,
    })
  }

  // Повтор после сбоя идёт этим же путём: иначе он обходил бы проверки и снова гнал на сервер
  // файл, который тот заведомо не примет.
  const startUpload = () => {
    setError(null); setDone(false)
    if (free && !freeName.trim()) { setError('Напишите, что за упражнение'); return }
    if (!free && (!reps || Number(reps) < 0)) { setError('Введите количество повторений'); return }
    if (photos.length > 0) {
      const heavy = photos.find((f) => f.size > MAX_PHOTO_BYTES)
      if (heavy) {
        setError(`Фото «${heavy.name}» весит ${formatSize(heavy.size)}, а сервер принимает до ${formatSize(MAX_PHOTO_BYTES)}.`)
        return
      }
      save.mutate()
      return
    }
    if (!video) { setError(free ? 'К подходу нужно приложить видео или фото' : 'К подходу нужно приложить видео'); return }
    if (video.size > MAX_UPLOAD_BYTES) {
      setError(
        `Видео весит ${formatSize(video.size)}, а сервер принимает до ${formatSize(MAX_UPLOAD_BYTES)}. ` +
        'Снимите ролик покороче — на один подход обычно хватает минуты — или дайте сжатию доработать до конца.',
      )
      return
    }
    // Сжатие не сработало, а файл большой: с телефона он не уедет, и «попробовать всё же»
    // здесь не помощь. Десятого августа человек так отправил 383 МБ четыре раза подряд и
    // остался без подхода — предел в 500 МБ его не остановил, потому что он в этот предел
    // укладывался. Дело не в лимите сервера, а в мобильной сети: nginx ждёт ответа 300
    // секунд, и полгигабайта в это окно не проходят ни при каком терпении.
    const compressed = !!videoInfo && videoInfo.saved > 0
    if (!compressed && video.size > MAX_UNCOMPRESSED_BYTES) {
      setError(
        `Видео весит ${formatSize(video.size)}, и сжать его не удалось${videoInfo?.reason ? ` (${videoInfo.reason})` : ''}. ` +
        'Такой файл с телефона почти наверняка оборвётся на середине. Снимите ролик покороче — ' +
        'на один подход обычно хватает минуты — или выберите его заново, чтобы сжатие отработало.',
      )
      reportClientEvent('workout_upload_blocked_uncompressed', {
        sentBytes: video.size, originalBytes: originalSizeRef.current,
        reason: videoInfo?.reason ?? 'сжатие не запускалось',
        type: video.type,
      })
      return
    }
    save.mutate()
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    startUpload()
  }

  /**
   * Выход из сжатия, если оно встало.
   *
   * Пока идёт обработка, кнопка отправки заблокирована — а сжатие идёт в реальном
   * времени и зависит от того, отдаёт ли телефон кадры. Стоит ему их не отдать (свернули
   * браузер, погас экран), и форма превращается в тупик: индикатор стоит, отправить нельзя,
   * остаётся только уйти со страницы и снять подход заново. Такой тупик недопустим —
   * оригинал всегда можно отправить как есть, это лишь дороже по трафику.
   */
  const skipCompression = () => {
    compressRef.current?.abort()
    compressRef.current = null
    setSqueeze(null)
    setVideoInfo({ saved: 0, reason: 'сжатие пропущено' })
    reportClientEvent('video_compress_skipped', {
      size: video?.size ?? 0, type: video?.type ?? '', percent: squeeze ?? -1,
    })
  }

  // Пока ждём выбора качества, отправлять нечего: под рукой только несжатый оригинал.
  const busy = save.isLoading || progress !== null || squeeze !== null || pending !== null

  /**
   * Файл, который отправлять бесполезно: сервер его не примет или сеть не довезёт.
   *
   * Раньше это знала только проверка внутри startUpload, а кнопка оставалась синей и живой.
   * На записи экрана видно, чем это кончается: человек читает красный отказ, тут же видит под
   * ним обычную кнопку отправки и жмёт её — в логах двенадцать нажатий подряд за минуту, все
   * с одинаковым отказом. Кнопка обещала действие, которого не было.
   */
  const isPhoto = photos.length > 0
  const hasFile = !!video || isPhoto
  const photoBytes = photos.reduce((a, f) => a + f.size, 0)
  const heavyPhoto = photos.find((f) => f.size > MAX_PHOTO_BYTES) ?? null
  const cannotSend = isPhoto
    ? heavyPhoto !== null
    : !!video && (video.size > MAX_UPLOAD_BYTES ||
        (video.size > MAX_UNCOMPRESSED_BYTES && !(videoInfo && videoInfo.saved > 0)))
  const sendLabel = isPhoto ? 'Отправить фото на сервер' : 'Отправить видео на сервер'

  return (
    <div className="space-y-3">
      <form onSubmit={submit} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
        <h2 className="text-base font-semibold text-neutral-900">Записать подход</h2>
        <p className="mt-1 text-sm text-neutral-600">
          {free
            ? <>Всё, чего нет среди зачётных упражнений: напишите, что делали и какой результат.
                «{exerciseName}» в зачёт недели не идёт — без таблиц и медалей.</>
            : <>{exerciseName}. {measurement === 'MINUTES' ? 'Занятий' : 'Подходов'} в день сколько угодно —
                каждое со своим видео. Результат в {unitLabel(measurement, 'long')}.</>}
        </p>

        {week && !free && (
          <div className="mt-3 rounded-lg bg-neutral-50 border border-neutral-200 px-3 py-2.5">
            <p className="text-sm text-neutral-700">
              В зачёт недели идёт <span className="font-medium">лучший подход</span>.
              {week.best !== null
                ? <> Сейчас это <span className="font-medium">{week.best}</span> (подходов за неделю: {week.sets}).</>
                : ' На этой неделе подходов ещё нет.'}
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Записывать можно всё подряд: слабые подходы максимум не понижают и статистику не портят.
            </p>
            <WeekDeadline endsAt={week.endsAt} className="mt-1.5 text-xs text-neutral-500" />
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-neutral-700">Дата</label>
            {/* Раньше подход можно было записать на любую прошедшую дату. Теперь прошлые недели
                заморожены: открыта идущая и ещё сутки — прошлая. Календарь не предлагает дни,
                которые сервер всё равно отклонит. */}
            <input type="date" value={date} min={week?.openFrom} max={currentDay}
                   onChange={(e) => setPickedDate(e.target.value && e.target.value !== today() ? e.target.value : null)}
                   title="Записать можно за идущую неделю, а за прошлую — ещё сутки после её закрытия"
                   className="h-10 rounded-lg border border-neutral-200 px-3 text-sm" />
          </div>
          {free ? (
            <>
              {/* Заметки здесь нет: результат и так пишется словами, и третье текстовое поле
                  на телефоне было бы лишним. */}
              <div className="space-y-1.5 flex-1 min-w-[10rem]">
                <label className="block text-xs font-medium text-neutral-700">
                  Что за упражнение <span className="text-red-500">*</span>
                </label>
                <input type="text" value={freeName} maxLength={80} onChange={(e) => setFreeName(e.target.value)}
                       placeholder="планка"
                       className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm" />
              </div>
              <div className="space-y-1.5 flex-1 min-w-[10rem]">
                <label className="block text-xs font-medium text-neutral-700">Результат (необязательно)</label>
                <input type="text" value={freeResult} maxLength={80} onChange={(e) => setFreeResult(e.target.value)}
                       placeholder="3 подхода по 20"
                       className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm" />
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-neutral-700">
                  {measurement === 'MINUTES' ? 'Минут' : 'Повторений'}
                </label>
                {/* Подсказка намеренно скромная: цифра в пустом поле читается как ожидаемая
                    норма, и новичку незачем сравнивать себя с ней прямо на входе. */}
                <input type="number" min={0} value={reps} onChange={(e) => setReps(e.target.value)} placeholder="8"
                       className="h-10 w-28 rounded-lg border border-neutral-200 px-3 text-sm" />
              </div>
              <div className="space-y-1.5 flex-1 min-w-[10rem]">
                <label className="block text-xs font-medium text-neutral-700">Заметка (необязательно)</label>
                <input type="text" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)}
                       placeholder="второй подход, тяжело"
                       className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm" />
              </div>
            </>
          )}
        </div>

        <div className="mt-3 space-y-1.5">
          <label className="block text-xs font-medium text-neutral-700">
            {free ? `Видео или до ${MAX_PHOTOS} фото` : 'Видео'} <span className="text-red-500">*</span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => fileRef.current?.click()}
                    className="h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition">
              {hasFile ? (free ? 'Выбрать заново' : 'Заменить видео') : (free ? 'Выбрать видео или фото' : 'Выбрать видео')}
            </button>
            {isPhoto && progress === null && (
              <span className="text-xs text-neutral-500">{photos.length} фото · {formatSize(photoBytes)}</span>
            )}
            {video && squeeze === null && progress === null && (
              <span className="text-xs text-neutral-500">
                {formatSize(video.size)}
                {videoInfo && videoInfo.saved > 0 && (
                  <span className="text-emerald-700">
                    {' '}· сжато, сэкономлено {formatSize(videoInfo.saved)}
                  </span>
                )}
                {videoInfo?.reason && (
                  <span className="text-neutral-400">
                    {' · '}{videoInfo.saved > 0 ? videoInfo.reason : `отправим как есть: ${videoInfo.reason}`}
                  </span>
                )}
              </span>
            )}
            <input ref={fileRef} type="file" accept={free ? 'video/*,image/*' : 'video/*'} multiple={free} className="hidden"
                   onChange={(e) => { const list = [...(e.target.files ?? [])]; if (list.length > 0) pickFiles(list) }} />
          </div>
          {photoPreviews.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {photoPreviews.map((u, i) => (
                <img key={u} src={u} alt={`фото ${i + 1}`}
                     className="h-14 w-14 rounded-md border border-neutral-200 object-cover" />
              ))}
            </div>
          )}
          {/* Пока ничего не выбрано — самое время рассказать про лёгкий путь: после выбора
              человек уже ждёт сжатия, и менять файл ему поздно.

              И второй раз — когда сжатие не сработало, независимо от веса файла. Такому
              человеку телеграм нужен не как совет на будущее, а прямо сейчас: его браузер
              сжимать не умеет и не научится, а узнал он об этом только что. */}
          {(!video || videoInfo?.reason) && !isPhoto && <TelegramTip tone="calm" />}
        </div>

        {/* Длинный ролик: спрашиваем качество до кодирования. Для зарядки на четверть часа
            разрешение решает и размер файла, и то, сколько человек будет его отдавать. */}
        {pending && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 space-y-2">
            <p className="text-sm font-medium text-amber-900">
              Ролик длинный — {humanDuration(pending.durationSec)}. Выберите качество.
            </p>
            <p className="text-xs text-amber-800">
              Чем ниже разрешение, тем меньше файл и тем быстрее он уйдёт по мобильной сети.
              Для зарядки движения хорошо видны и в меньшем — деталь важна на подходе, а не здесь.
            </p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(QUALITY_LADDER) as VideoQuality[]).map((q) => {
                const chosen = q === quality
                const advised = q === recommendedQuality(pending.durationSec)
                return (
                  <button key={q} type="button" onClick={() => setQuality(q)}
                          className={`h-9 px-3 text-sm font-medium rounded-lg border transition ${
                            chosen
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-50'}`}>
                    {QUALITY_LADDER[q].label}{advised ? ' · советуем' : ''}
                  </button>
                )
              })}
            </div>
            <p className="text-xs text-amber-800">
              {QUALITY_LADDER[quality].hint}. Получится примерно{' '}
              {formatSize(bitrateFor(quality, pending.durationSec) * pending.durationSec / 8)}.
            </p>
            <button type="button" onClick={() => void runCompression(pending.file, quality)}
                    className="h-10 px-4 text-sm font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition">
              Сжать видео
            </button>
          </div>
        )}

        {/* Пауза между шагами. Сжатие запускается выбором файла, а отправка — кнопкой, потому
            что до неё человек ещё вводит повторения. Без этой подсказки после сжатия непонятно,
            закончилось ли что-то вообще и не потерялось ли видео. */}
        {isPhoto && progress === null && !done && (
          heavyPhoto ? (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
              <p className="text-sm font-medium text-red-900">
                Фото «{heavyPhoto.name}» слишком большое — {formatSize(heavyPhoto.size)} при пределе {formatSize(MAX_PHOTO_BYTES)}.
              </p>
              <p className="mt-0.5 text-xs text-red-800">Уменьшите его или пришлите снимком экрана.</p>
            </div>
          ) : (
            <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5">
              <p className="text-sm text-neutral-800">
                {photos.length === 1 ? 'Фото готово' : `${photos.length} фото готовы`} к отправке — {formatSize(photoBytes)}.
              </p>
              <p className="mt-0.5 text-xs text-neutral-500">
                Проверьте название и результат и нажмите «{sendLabel}».
              </p>
            </div>
          )
        )}
        {video && squeeze === null && progress === null && !done && !pending && (
          cannotSend ? (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
              <p className="text-sm font-medium text-red-900">
                {/* Про сжатие говорим прямо: «слишком большое» на файле, который в предел
                    сервера укладывается, звучит как придирка, и человек жмёт отправку снова. */}
                {video.size > MAX_UPLOAD_BYTES
                  ? `Это видео слишком большое — ${formatSize(video.size)} при пределе ${formatSize(MAX_UPLOAD_BYTES)}.`
                  : `Видео весит ${formatSize(video.size)}, и сжать его не удалось${videoInfo?.reason ? ` — ${videoInfo.reason}` : ''}.`}
              </p>
              <p className="mt-0.5 text-xs text-red-800">
                Отправить его не получится. Снимите ролик покороче — на один подход обычно хватает
                минуты — или выберите видео заново и дайте сжатию доработать до конца.
              </p>
              {/* Здесь человек уже в тупике, и совет «дайте сжатию доработать» ему мог не
                  помочь ни разу: на его телефоне оно до конца и не доходит. Обходной путь
                  нужен ровно в этой точке, а не только на входе. */}
              <div className="mt-1.5"><TelegramTip tone="alarm" /></div>
            </div>
          ) : (
            <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5">
              <p className="text-sm text-neutral-800">
                Видео готово к отправке — {formatSize(video.size)}
                {videoInfo && videoInfo.saved > 0 && `, сжали и сэкономили ${formatSize(videoInfo.saved)}`}
                {videoInfo?.reason && (videoInfo.saved > 0
                  ? `, ${videoInfo.reason}`
                  : `, отправим как есть: ${videoInfo.reason}`)}.
              </p>
              <p className="mt-0.5 text-xs text-neutral-500">
                Шаг 2 сам не начнётся. Проверьте {free ? 'название и результат' : 'количество повторений'} и
                нажмите «{sendLabel}» — дальше отправка и обработка идут сами.
              </p>
            </div>
          )
        )}

        {/* Шаг 1. Сжатие идёт на телефоне и занимает столько же, сколько длится ролик, —
            без явной нумерации человек считает, что видео уже улетает на сервер. */}
        {squeeze !== null && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 space-y-1.5">
            <div className="flex justify-between text-xs font-medium text-emerald-900">
              <span>Шаг 1 из 3: сжимаю видео на телефоне</span><span>{squeeze}%</span>
            </div>
            <div className="h-2 rounded-full bg-emerald-200 overflow-hidden">
              <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${squeeze}%` }} />
            </div>
            <p className="text-xs text-emerald-800">
              Пожалуйста, не закрывайте браузер и не уходите со страницы — обработка идёт прямо
              на телефоне
              {compressPath === 'realtime' && clipSec
                ? ` и займёт около ${humanDuration(clipSec)}: столько же, сколько длится ролик`
                : ' и обычно заметно быстрее, чем длится сам ролик'}.
              Сама она видео не отправит: когда закончится, нажмите «Отправить видео на сервер» —
              и пойдёт шаг 2.
            </p>
            <button type="button" onClick={skipCompression}
                    className="text-xs font-medium text-emerald-900 underline underline-offset-2">
              Долго? Отправить без сжатия
            </button>
          </div>
        )}

        {/* Шаги 2 и 3. Запрос один, но для человека это разные стадии: пока идут байты, есть
            проценты, а после последнего байта сервер молча перекодирует ролик. Раньше обе жили
            под номером «2 из 2», и вторая выглядела как зависшая страница на 100% — самое
            долгое ожидание было единственным, которое ничего о себе не сообщало.

            Проценты у шага 3 не показываем намеренно: сервер о ходе обработки не отчитывается,
            и рисовать движение, которого мы не знаем, значит врать. */}
        {progress !== null && (
          <div className="mt-3 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2.5 space-y-1.5">
            <div className="flex justify-between text-xs font-medium text-primary-900">
              {phase === 'processing'
                ? <span>{isPhoto ? 'Сервер готовит фото' : 'Шаг 3 из 3: сервер готовит видео'}</span>
                : <><span>{isPhoto ? 'Отправляю фото на сервер' : 'Шаг 2 из 3: отправляю видео на сервер'}</span><span>{progress}%</span></>}
            </div>
            <div className="h-2 rounded-full bg-primary-200 overflow-hidden">
              <div className={`h-full rounded-full bg-primary-600 transition-all ${phase === 'processing' ? 'animate-pulse' : ''}`}
                   style={{ width: `${progress}%` }} />
            </div>
            <p className="text-xs text-primary-900">
              {phase === 'processing' && isPhoto
                ? 'Фото дошло. Сервер уменьшает его и убирает служебные данные снимка — например, ' +
                  'координаты места съёмки. Это пара секунд.'
                : phase === 'processing'
                ? 'Видео дошло целиком. Сервер переводит его в единый формат, чтобы ролик открывался ' +
                  'на любом телефоне, и проверяет, что картинка на месте. Обычно это до минуты, но если ' +
                  'в ту же минуту отправляет кто-то ещё — ваш ролик подождёт очереди. Пожалуйста, ' +
                  'не закрывайте страницу и дождитесь подтверждения.'
                : 'Пожалуйста, не закрывайте браузер до конца отправки.'}
            </p>
          </div>
        )}

        {done && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5">
            <p className="text-sm font-medium text-emerald-900">
              {donePhotos > 1 ? `${donePhotos} фото успешно отправлены`
                : donePhotos === 1 ? 'Фото успешно отправлено' : 'Видео успешно отправлено'}
            </p>
            <p className="mt-0.5 text-xs text-emerald-800">
              {doneToTelegram
                ? 'Подход записан — он уже в вашем дневнике, появится в ленте и через минуту-другую в телеграм-канале.'
                : 'Подход записан — он уже в вашем дневнике и появится в ленте.'}
            </p>
            {doneToTelegram && connectBotUrl && (
              <p className="mt-1.5 text-xs text-emerald-800">
                Хотите узнавать о реакциях и комментариях под постом?{' '}
                <a href={connectBotUrl} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
                  Подключите бота
                </a>{' '}
                — он будет писать вам в Telegram.
              </p>
            )}
          </div>
        )}

        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

        {/* Прямо над кнопкой: решают это в момент отправки, а не когда выбирают файл. */}
        {data?.telegramChannel && (
          <label className="mt-4 flex items-start gap-2.5 cursor-pointer">
            <input type="checkbox" checked={postToTelegram} disabled={busy}
                   onChange={(e) => setPostChoice(e.target.checked)}
                   className="mt-0.5 h-4 w-4 flex-shrink-0 accent-primary-600" />
            <span className="text-sm text-neutral-800">
              Выложить этот подход в{' '}
              {data.telegramChannel.url
                ? <a href={data.telegramChannel.url} target="_blank" rel="noreferrer"
                     className="font-medium underline underline-offset-2">телеграм-канал</a>
                : 'телеграм-канал'}
              <span className="block text-xs text-neutral-500">
                С подписью: ваше имя и ник в Telegram из профиля, упражнение и результат.
                Перенесёте или удалите подход здесь — пост в канале поправится сам.
              </span>
            </span>
          </label>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || cannotSend}
                  className="h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-50">
            {/* Кнопка называет ровно то действие, которое сейчас произойдёт, а пока
                заблокирована — объясняет, чего ждёт. Одна и та же надпись на всех стадиях
                стирала между ними разницу: человек, дождавшийся зелёного «видео успешно
                отправлено», видел под ним прежнее «Записать подход» и не понимал, закончилось
                ли предыдущее или он смотрит на ту же незавершённую отправку. */}
            {cannotSend ? 'Это видео отправить нельзя'
              : pending !== null ? 'Выберите качество выше'
              : squeeze !== null ? 'Сжимаю видео…'
              : phase === 'processing' ? 'Сервер обрабатывает…'
              : busy ? 'Отправляю…'
              : done ? 'Записать следующий подход'
              : hasFile ? sendLabel
              : 'Записать новый подход'}
          </button>
          {/* Повтор без пересъёмки: файл после неудачной отправки остаётся выбранным. */}
          {error && video && !busy && (
            <button type="button" onClick={startUpload}
                    className="h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition">
              Повторить отправку
            </button>
          )}
        </div>
      </form>

      {free && days.length > 0 && (
        <FreeSetsList
          days={days}
          onDelete={(id) => {
            if (confirm('Удалить подход вместе с видео? Файл сотрётся с сервера безвозвратно.')) remove.mutate(id)
          }}
        />
      )}

      {!free && days.length > 0 && totals && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* С какого дня, а не «за полгода»: окно дневника — полгода, но записей в нём бывает
                меньше, и «71 тренировка за полгода» читалась как пропущенная половина дней. */}
            <StatTile label="Тренировок" value={String(totals.trainings)}
                      sub={`подходов: ${totals.sets}, с ${new Date(days[0].date).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}`} />
            <StatTile label="Лучший подход" value={totals.best !== null ? String(totals.best) : '—'} />
            <StatTile label={`Всего ${unitLabel(measurement, 'long')}`} value={totals.volume.toLocaleString('ru-RU')} />
            <StatTile
              label="Лучшее за неделю"
              value={week?.best !== null && week?.best !== undefined ? String(week.best) : '—'}
              sub={week ? `идёт в зачёт, ${weekTimeLeft(week.endsAt)}` : 'идёт в зачёт'}
            />
          </div>

          <DiaryChart
            title="Мои тренировки"
            hint="Столбец — лучший подход дня. В подсказке все подходы за день и объём. Кнопка «Таблицей» — список подходов, там же можно перенести подход в другое упражнение или удалить лишний."
            days={days}
            onDeleteSet={(id) => {
              const warning = isWeekBestNow(id)
                ? '\n\nЭто лучший подход недели — сейчас в зачёт идёт именно он. После удаления зачётным станет следующий по величине.'
                : ''
              if (confirm(`Удалить подход вместе с видео? Файл сотрётся с сервера безвозвратно.${warning}`)) {
                remove.mutate(id)
              }
            }}
            onMoveSet={(id) => {
              const set = days.flatMap((d) => d.sets).find((s) => s.id === id)
              if (!set) return
              setMoved(null)
              setMoving({ id, repetitions: set.repetitions, weekBest: isWeekBestNow(id) })
            }}
          />
        </>
      )}

      {/* Перенесённый подход исчезает из этого дневника — он теперь в другом упражнении.
          Без строчки об этом пропажа читается как удаление, которого человек не просил. */}
      {moved && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
          {moved} В этом дневнике его больше нет — он в новом упражнении, вместе с видео.
        </p>
      )}

      {moving && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4"
             onClick={() => setMoving(null)}>
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <MoveSetForm
              setId={moving.id}
              exerciseId={exerciseId}
              repetitions={moving.repetitions}
              measurement={measurement}
              weekBest={moving.weekBest}
              onCancel={() => setMoving(null)}
              onMoved={(target, result) => { setMoving(null); setMoved(moveNotice(target, result)) }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
