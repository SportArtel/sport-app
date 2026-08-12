import { useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { useQuery, useMutation } from 'react-query'
import { TrophyIcon, ArrowLeftIcon } from '@/components/ui/Icons'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'

interface ResultDetail {
  id: number
  tournamentId: number
  userId: number
  teamId: number
  repetitions: number
  finalRepetitions: number
  isVideoEdited: boolean
  videoUrl: string | null
  submittedAt: string
  user: { id: number; displayName: string | null; avatarUrl: string | null }
}

interface VotesData {
  myVote: { type: 'LIKE' | 'DISLIKE'; reasonCode?: string } | null
  counts: { likes: number; dislikes: number }
  voters: { id: number; displayName: string | null; avatarUrl: string | null }[]
}

type ReportType = 'wrong_reps' | 'wrong_form' | 'violation' | null

export default function ProofViewPage() {
  const navigate = useNavigate()
  const { resultId } = useParams<{ resultId: string }>()
  const { user } = useAuth()

  const [reportType, setReportType] = useState<ReportType>(null)
  const [reportValue, setReportValue] = useState('')

  const { data: result } = useQuery<ResultDetail>(
    ['result', resultId],
    async () => {
      const res = await api.get(`/results/${resultId}`)
      return res.data
    },
    { enabled: !!resultId },
  )

  const { data: votesData } = useQuery<VotesData>(
    ['votes', resultId],
    async () => {
      const res = await api.get(`/results/${resultId}/votes`)
      return res.data
    },
    { enabled: !!resultId && !!user },
  )

  const reportMutation = useMutation(
    async ({ reasonCode, comment }: { reasonCode: string; comment: string }) => {
      await api.post(`/results/${resultId}/reports`, { reasonCode, comment })
    },
  )


  const openReport = (type: ReportType) => {
    setReportType(type)
  }

  const closeModal = () => {
    setReportType(null)
    setReportValue('')
  }

  const submitReport = () => {
    const reasonCodeMap: Record<string, string> = {
      wrong_reps: 'WRONG_REPS',
      wrong_form: 'WRONG_FORM',
      violation: 'VIOLATION',
    }
    const reasonCode = reasonCodeMap[reportType ?? 'violation'] ?? 'VIOLATION'
    reportMutation.mutate({ reasonCode, comment: reportValue })
    closeModal()
  }

  const participantName = result?.user.displayName ?? 'Участник'
  const participantAvatar =
    result?.user.avatarUrl ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(participantName)}&background=6b7280&color=fff&size=56`

  const displayName = user?.displayName ?? 'Пользователь'
  const avatarSrc =
    user?.avatarUrl ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0284c7&color=fff&size=32`

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate(-1)} className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">
              <ArrowLeftIcon className="h-5 w-5" />
            </button>
            <Link to="/tournaments" className="flex items-center gap-2.5">
              <div className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-primary-600 flex-shrink-0">
                <TrophyIcon className="h-4 w-4 text-white" />
              </div>
              <span className="font-semibold text-neutral-900 hidden sm:inline">SportApp</span>
            </Link>
          </div>
          <Link to="/profile" className="flex items-center gap-2 text-neutral-700 hover:text-neutral-900 transition">
            <img src={avatarSrc} alt={displayName} className="h-8 w-8 rounded-full object-cover" />
            <span className="text-sm font-medium hidden sm:inline">{displayName}</span>
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 sm:pb-10">
        <div className="max-w-2xl mx-auto space-y-6 sm:space-y-8">

          {/* Блок участника */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
            <div className="flex items-center gap-4">
              <img
                src={participantAvatar}
                alt={participantName}
                className="h-14 w-14 rounded-full object-cover ring-2 ring-neutral-300 flex-shrink-0"
              />
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900 truncate">
                  {participantName}
                </h1>
                <div className="mt-1 flex items-center gap-3 flex-wrap">
                  {result && (
                    <>
                      <span className="text-sm text-neutral-500">
                        {result.finalRepetitions} повторений
                      </span>
                      {result.isVideoEdited && (
                        <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-amber-100 text-amber-700">
                          Видео изменено
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Видео */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-neutral-200 flex items-center justify-between">
              <span className="text-sm font-medium text-neutral-900">Видео-доказательство</span>
            </div>
            <div className="relative bg-neutral-900 aspect-video flex items-center justify-center">
              {result?.videoUrl && result.videoUrl.startsWith('/uploads/') ? (
                <video
                  src={result.videoUrl}
                  className="w-full h-full"
                  controls
                  playsInline
                />
              ) : result?.videoUrl && /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(result.videoUrl) ? (
                <iframe
                  src={result.videoUrl.replace('watch?v=', 'embed/')}
                  className="w-full h-full"
                  sandbox="allow-scripts allow-same-origin"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center">
                  <p className="text-sm text-neutral-400">Видео не прикреплено</p>
                </div>
              )}
            </div>
          </div>

          {/*
            Оценивать здесь больше нечего: голосование было частью живого турнира, где оно
            решало судьбу результата до его закрытия. Все турниры завершены, и новый голос
            не изменил бы ни одного места в уже подведённой таблице. Оставить кнопку значило
            бы предложить действие без последствий.

            Пожаловаться по-прежнему можно: жалоба идёт администратору, а не в зачёт.
          */}
          {user && result && result.userId !== user.id && (
            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
              <p className="text-sm text-neutral-600">
                Турнир завершён — оценки закрыты. Ниже видно, кто оценил результат тогда.
              </p>
              <button
                type="button"
                onClick={() => openReport('violation')}
                className="mt-2 text-xs text-neutral-400 hover:text-red-600 transition"
              >
                Пожаловаться администратору
              </button>
            </div>
          )}

          {/* Список лайкнувших */}
          {votesData && votesData.voters.length > 0 && (
            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
              <div className="text-sm font-medium text-neutral-900 mb-3">
                Оценили ({votesData.counts.likes} {votesData.counts.likes === 1 ? 'лайк' : votesData.counts.likes < 5 ? 'лайка' : 'лайков'}{votesData.counts.dislikes > 0 ? `, ${votesData.counts.dislikes} ${votesData.counts.dislikes === 1 ? 'жалоба' : votesData.counts.dislikes < 5 ? 'жалобы' : 'жалоб'}` : ''})
              </div>
              <div className="flex flex-wrap gap-2">
                {votesData.voters.map((voter) => (
                  <Link
                    key={voter.id}
                    to={`/users/${voter.id}`}
                    className="inline-flex items-center gap-2 rounded-full bg-neutral-50 border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-100 transition"
                  >
                    <img
                      src={voter.avatarUrl ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(voter.displayName ?? '?')}&background=6b7280&color=fff&size=24`}
                      alt={voter.displayName ?? 'Пользователь'}
                      className="h-5 w-5 rounded-full object-cover"
                    />
                    {voter.displayName ?? 'Пользователь'}
                  </Link>
                ))}
              </div>
            </div>
          )}

        </div>
      </main>

      {/* Модальные окна */}
      {reportType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-neutral-900/40 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-lg p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 mb-4">
              <h2 className="text-lg font-semibold text-neutral-900">
                {reportType === 'wrong_reps' && 'Укажите правильное количество повторений'}
                {reportType === 'wrong_form' && 'Что вы считаете неправильным?'}
                {reportType === 'violation' && 'Укажите для администратора какое нарушение'}
              </h2>
              <button type="button" onClick={closeModal} className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 transition flex-shrink-0">
                <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">
                {reportType === 'wrong_reps' ? 'Количество повторений' : 'Описание'}
              </label>
              {reportType === 'wrong_reps' ? (
                <input
                  type="number"
                  min="0"
                  value={reportValue}
                  onChange={(e) => setReportValue(e.target.value)}
                  placeholder="Введите число"
                  className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                />
              ) : (
                <textarea
                  value={reportValue}
                  onChange={(e) => setReportValue(e.target.value)}
                  rows={4}
                  placeholder={reportType === 'wrong_form' ? 'Опишите, что именно выполнено неправильно...' : 'Опишите нарушение для администратора...'}
                  className="min-h-[96px] w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                />
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={closeModal} className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition">
                Отмена
              </button>
              <button
                type="button"
                onClick={submitReport}
                className={`inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg text-white transition ${
                  reportType === 'violation'
                    ? 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-500'
                    : 'bg-primary-600 hover:bg-primary-700 focus-visible:ring-primary-500'
                }`}
              >
                Отправить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
