import { useState, useRef, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { ArrowLeftIcon } from '@/components/ui/Icons'
import { api } from '@/lib/api'
import type { TournamentDetail, Result, Participation } from '@/types'

const UploadIcon = () => (
  <svg className="h-6 w-6 text-neutral-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z" />
  </svg>
)

const SendIcon = () => (
  <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
  </svg>
)

const LockIcon = () => (
  <svg className="h-4 w-4 text-neutral-400" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z" clipRule="evenodd" />
  </svg>
)

const CheckIcon = () => (
  <svg className="h-5 w-5 text-emerald-500" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
    <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.857-9.809a.75.75 0 0 0-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z" clipRule="evenodd" />
  </svg>
)

export default function TournamentParticipationPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [reps, setReps] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)

  const { data: tournament } = useQuery<TournamentDetail>(
    ['tournamentDetail', id],
    async () => {
      const res = await api.get(`/tournaments/${id}`)
      return res.data
    },
    { enabled: !!id },
  )

  const { data: myResult, isLoading: _resultLoading } = useQuery<Result | null>(
    ['myResult', id],
    async () => {
      try {
        const res = await api.get(`/tournaments/${id}/results/me`)
        return res.data
      } catch {
        return null
      }
    },
    { enabled: !!id },
  )

  // Участие появляется только после отправки результата — до этого команды у пользователя нет.
  const { data: myParticipation } = useQuery<Participation | null>(
    ['myParticipation', id],
    async () => {
      try {
        const res = await api.get(`/tournaments/${id}/participations/me`)
        return res.data
      } catch {
        return null
      }
    },
    { enabled: !!id },
  )

  useEffect(() => {
    if (myResult) {
      setReps(String(myResult.repetitions))
    }
  }, [myResult])

  const submitMutation = useMutation(
    async () => {
      // 1. Submit result (repetitions)
      await api.post(`/tournaments/${id}/results`, {
        repetitions: Number(reps),
      })
    },
    {
      onSuccess: async () => {
        // Команда назначена сервером в момент отправки — перечитываем участие.
        qc.invalidateQueries(['myParticipation', id])
        qc.invalidateQueries(['tournamentDetail', id])
        // 2. Upload video if selected
        if (videoFile) {
          await uploadVideoFile()
        } else {
          qc.invalidateQueries(['myResult', id])
          navigate(`/tournaments/${id}/active`)
        }
      },
      onError: (e: any) => {
        setError(e.response?.data?.detail ?? e.response?.data?.message ?? 'Ошибка при отправке результата')
      },
    },
  )

  const uploadVideoFile = async () => {
    if (!videoFile) return
    setUploadProgress(0)
    try {
      const formData = new FormData()
      formData.append('video', videoFile)
      await api.post(`/tournaments/${id}/results/me/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => {
          if (e.total) setUploadProgress(Math.round((e.loaded / e.total) * 100))
        },
      })
      qc.invalidateQueries(['myResult', id])
      navigate(`/tournaments/${id}/active`)
    } catch (e: any) {
      setError(e.response?.data?.detail ?? 'Ошибка загрузки видео')
    } finally {
      setUploadProgress(null)
    }
  }

  const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setVideoFile(file)
      setError(null)
    }
  }

  const submitted = !!myResult
  const hasVideo = !!myResult?.videoUrl
  const canSubmit = !!reps && Number(reps) > 0
  const isLoading = submitMutation.isLoading || uploadProgress !== null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!canSubmit) return
    if (submitted) {
      // Already submitted — only upload new video
      if (videoFile) {
        uploadVideoFile()
      }
    } else {
      submitMutation.mutate()
    }
  }

  const exercise = tournament?.exercise

  return (
    <MainLayout>
      <button
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-neutral-900 transition mb-5"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Назад к турниру
      </button>

      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-2">
        Участие в турнире
      </h1>

      <div className="flex flex-wrap items-center gap-2 mb-6">
        <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-emerald-100 text-emerald-700">
          Активный
        </span>
        {myParticipation?.team && (
          <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
            myParticipation.team.ordinal === 0 ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
          }`}>
            Вы в команде {myParticipation.team.name}
          </span>
        )}
        <span className="text-sm text-neutral-600">{tournament?.title ?? ''}</span>
      </div>

      {/* Как работает назначение — до отправки команды ещё нет */}
      {!submitted && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 mb-6">
          <p className="text-sm text-neutral-700">
            Записываться заранее не нужно. Команду подберёт система в момент отправки результата —
            вас определят в ту, где сейчас слабее состав, чтобы силы были равными.
          </p>
          <p className="mt-1.5 text-xs text-neutral-500">
            Выбрать команду или перейти в другую нельзя: именно это и делает счёт честным.
          </p>
        </div>
      )}

      {/* Калибровка — пока истории мало, результат не влияет на командный счёт */}
      {myParticipation && (myParticipation.baselineN ?? 0) < 3 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 mb-6">
          <p className="text-sm text-amber-800">
            Калибровка {myParticipation.baselineN ?? 0} из 3
          </p>
          <p className="mt-1 text-xs text-amber-700">
            Пока система не знает ваш обычный уровень, ваш результат идёт в личный зачёт,
            но почти не влияет на счёт команды. С каждым турниром влияние растёт.
          </p>
        </div>
      )}

      {/* Exercise info */}
      {exercise && (
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5 mb-6">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 h-9 w-9 rounded-lg bg-primary-50 flex items-center justify-center">
              <svg className="h-5 w-5 text-primary-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
              </svg>
            </div>
            <div>
              <div className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-1">Упражнение</div>
              <div className="text-base font-semibold text-neutral-900">{exercise.name}</div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 mb-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
        <div className="space-y-5">

          {/* Video upload */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-neutral-900">Видео-доказательство</label>

            {hasVideo && !videoFile && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 flex items-center gap-3">
                <CheckIcon />
                <div className="flex-1">
                  <p className="text-sm font-medium text-emerald-800">Видео загружено</p>
                  {myResult?.isVideoEdited && (
                    <p className="text-xs text-amber-600 mt-0.5">Видео было заменено</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition flex-shrink-0"
                >
                  Заменить
                </button>
              </div>
            )}

            {!hasVideo && !videoFile && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-32 rounded-xl border-2 border-dashed border-neutral-300 bg-neutral-50 hover:bg-neutral-100 hover:border-neutral-400 transition flex flex-col items-center justify-center gap-2 cursor-pointer"
              >
                <UploadIcon />
                <span className="text-sm text-neutral-500">Нажмите для загрузки видео</span>
                <span className="text-xs text-neutral-400">MP4, MOV, AVI до 500 МБ</span>
              </button>
            )}

            {videoFile && (
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 overflow-hidden">
                <div className="relative bg-neutral-900 aspect-video flex items-center justify-center">
                  <div className="absolute inset-0 bg-gradient-to-br from-neutral-700 to-neutral-900" />
                  <div className="relative z-10 flex flex-col items-center gap-2">
                    <div className="h-12 w-12 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                      <svg className="h-6 w-6 text-white ml-0.5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
                        <path fillRule="evenodd" d="M4.5 5.653c0-1.427 1.529-2.33 2.779-1.643l11.54 6.347c1.295.712 1.295 2.573 0 3.286L7.28 19.99c-1.25.687-2.779-.217-2.779-1.643V5.653Z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <span className="text-xs text-white/70">{videoFile.name}</span>
                    <span className="text-xs text-white/50">{(videoFile.size / 1024 / 1024).toFixed(1)} МБ</span>
                  </div>
                </div>
                <div className="px-3 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-neutral-500 truncate">{videoFile.name}</span>
                  <div className="flex gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => { setVideoFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }}
                      className="inline-flex items-center justify-center h-8 px-3 text-xs font-medium rounded-lg text-red-600 border border-red-200 hover:bg-red-50 transition"
                    >
                      Удалить
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center justify-center h-8 px-3 text-xs font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
                    >
                      Заменить
                    </button>
                  </div>
                </div>
              </div>
            )}

            {uploadProgress !== null && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-neutral-500">
                  <span>Загрузка и конвертация видео...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-neutral-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary-600 transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={handleVideoChange}
            />
          </div>

          {/* Repetitions */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-neutral-900">
              Количество повторений
              <span className="text-red-500 ml-0.5">*</span>
            </label>
            {submitted ? (
              <div className="relative">
                <input
                  type="number"
                  value={reps}
                  readOnly
                  className="h-10 w-full rounded-lg border border-neutral-200 bg-neutral-100 px-3 text-sm text-neutral-700 cursor-not-allowed"
                />
                <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none">
                  <LockIcon />
                </div>
              </div>
            ) : (
              <input
                type="number"
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                placeholder="Введите число повторений"
                min={1}
                className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              />
            )}
            <p className="text-xs text-neutral-500">
              {submitted
                ? 'Количество повторений нельзя изменить после первой отправки'
                : 'Введите точное количество — после отправки его изменить нельзя, и в этот же момент назначится команда'}
            </p>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={(!canSubmit && !submitted) || isLoading || (submitted && !videoFile)}
            className="inline-flex items-center justify-center gap-2 w-full h-12 px-5 text-base font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <SendIcon />
            {uploadProgress !== null
              ? 'Загрузка видео...'
              : isLoading
                ? 'Отправка...'
                : submitted
                  ? 'Загрузить видео'
                  : 'Отправить результат'}
          </button>

        </div>
      </form>
    </MainLayout>
  )
}
