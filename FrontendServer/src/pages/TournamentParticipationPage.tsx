import { useState, useRef } from 'react'
import { useNavigate, Link, useParams } from 'react-router-dom'
import MainLayout from '@/components/layout/MainLayout'
import { ArrowLeftIcon } from '@/components/ui/Icons'

const MOCK_EXERCISE = {
  name: 'Скручивания на пресс',
  description: 'Максимальное количество скручиваний за 3 минуты. Загрузите видео-доказательство и введите количество повторений.',
}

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

export default function TournamentParticipationPage() {
  const navigate = useNavigate()
  const { id } = useParams()
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Моковое состояние: первый раз или уже есть результат
  const [submitted] = useState(false)
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [videoChanged] = useState(false)
  const [reps, setReps] = useState('')

  const canSubmit = !!videoFile && !!reps && Number(reps) > 0

  const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) setVideoFile(file)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    // TODO: отправить на API /api/v1/results
    navigate(`/tournaments/${id}/active`)
  }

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
        <span className="text-sm text-neutral-600">Пресс — Февральский турнир</span>
      </div>

      {/* Инфо-карточка */}
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5 mb-6">
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0 h-9 w-9 rounded-lg bg-primary-50 flex items-center justify-center">
            <svg className="h-5 w-5 text-primary-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
            </svg>
          </div>
          <div>
            <div className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-1">Упражнение</div>
            <div className="text-base font-semibold text-neutral-900">{MOCK_EXERCISE.name}</div>
            <div className="mt-1 text-sm text-neutral-600">{MOCK_EXERCISE.description}</div>
          </div>
        </div>
      </div>

      {/* Форма */}
      <form onSubmit={handleSubmit} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
        <div className="space-y-5">

          {/* Загрузка видео */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-neutral-900">Видео-доказательство</label>

            {!videoFile ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-neutral-200 bg-neutral-50 px-4 py-10 text-center">
                <div className="h-12 w-12 rounded-full bg-neutral-100 flex items-center justify-center">
                  <UploadIcon />
                </div>
                <div>
                  <div className="text-sm font-medium text-neutral-700">Выберите видео из галереи</div>
                  <div className="mt-0.5 text-xs text-neutral-500">MP4, MOV, AVI — до 500 МБ</div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 h-9 px-3 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
                >
                  <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
                  </svg>
                  Загрузить видео
                </button>
              </div>
            ) : (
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
                  </div>
                  {videoChanged && (
                    <div className="absolute top-3 right-3 z-10">
                      <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200">
                        Видео изменено
                      </span>
                    </div>
                  )}
                </div>
                <div className="px-3 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-neutral-500 truncate">{videoFile.name}</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 flex-shrink-0"
                  >
                    Заменить
                  </button>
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

            {videoChanged && (
              <p className="text-xs text-amber-600">Видео было заменено после первой отправки</p>
            )}
            {!videoChanged && (
              <p className="text-xs text-neutral-500">Загрузите видео-доказательство выполнения упражнения</p>
            )}
          </div>

          {/* Количество повторений */}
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
                : 'Введите точное количество — изменить после отправки будет нельзя'}
            </p>
          </div>

          {/* Кнопка отправки */}
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center justify-center gap-2 w-full h-12 px-5 text-base font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            <SendIcon />
            Отправить результат
          </button>

        </div>
      </form>
    </MainLayout>
  )
}
