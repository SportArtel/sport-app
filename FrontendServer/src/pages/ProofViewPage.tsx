import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { TrophyIcon, ArrowLeftIcon, HandThumbUpIcon, HandThumbDownIcon, ChevronDownIcon } from '@/components/ui/Icons'

type ReportType = 'wrong_reps' | 'wrong_form' | 'violation' | null

const MOCK_RESULT = {
  id: 'r2',
  user: { name: 'Алексей Смирнов', avatarBg: 'dc2626', team: 'B' as 'A' | 'B' },
  tournamentTitle: 'Пресс — Февральский турнир',
  score: 136,
  unit: 'повторений',
  videoChanged: true,
  videoUrl: null,
}

export default function ProofViewPage() {
  const navigate = useNavigate()
  const r = MOCK_RESULT

  const [dislikeMenuOpen, setDislikeMenuOpen] = useState(false)
  const [reportType, setReportType] = useState<ReportType>(null)
  const [reportValue, setReportValue] = useState('')
  const [voted, setVoted] = useState<'like' | 'dislike' | null>(null)

  const handleLike = () => {
    setVoted('like')
    setDislikeMenuOpen(false)
  }

  const openDislikeMenu = () => {
    setDislikeMenuOpen((v) => !v)
  }

  const openReport = (type: ReportType) => {
    setReportType(type)
    setDislikeMenuOpen(false)
  }

  const closeModal = () => {
    setReportType(null)
    setReportValue('')
  }

  const submitReport = () => {
    // TODO: отправить жалобу на /api/v1/votes или /api/v1/reports
    setVoted('dislike')
    closeModal()
  }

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
            <img src="https://ui-avatars.com/api/?name=Иван+Иванов&background=0284c7&color=fff&size=32" alt="Иван Иванов" className="h-8 w-8 rounded-full object-cover" />
            <span className="text-sm font-medium hidden sm:inline">Иван Иванов</span>
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 sm:pb-10">
        <div className="max-w-2xl mx-auto space-y-6 sm:space-y-8">

          {/* Блок участника */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
            <div className="flex items-center gap-4">
              <img
                src={`https://ui-avatars.com/api/?name=${encodeURIComponent(r.user.name)}&background=${r.user.avatarBg}&color=fff&size=56`}
                alt={r.user.name}
                className={`h-14 w-14 rounded-full object-cover ring-2 ${r.user.team === 'A' ? 'ring-blue-500' : 'ring-red-500'} flex-shrink-0`}
              />
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900 truncate">
                  {r.user.name}
                </h1>
                <div className="mt-1 flex items-center gap-2 flex-wrap">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${r.user.team === 'A' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'}`}>
                    Команда {r.user.team === 'A' ? 'A' : 'Б'}
                  </span>
                  <span className="text-sm text-neutral-500">{r.tournamentTitle}</span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-3 rounded-lg bg-neutral-50 border border-neutral-200 px-4 py-3">
              <div className="flex-1">
                <div className="text-xs text-neutral-500">Количество повторений</div>
                <div className="text-2xl font-semibold text-neutral-900 tabular-nums">{r.score}</div>
              </div>
              <TrophyIcon className="h-8 w-8 text-neutral-300" />
            </div>
          </div>

          {/* Видео */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-neutral-200 flex items-center justify-between">
              <span className="text-sm font-medium text-neutral-900">Видео-доказательство</span>
              {r.videoChanged && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600">
                  <svg className="h-3.5 w-3.5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                  </svg>
                  Видео изменено
                </span>
              )}
            </div>
            <div className="relative bg-neutral-900 aspect-video flex items-center justify-center">
              <div className="absolute inset-0 flex items-center justify-center">
                <button type="button" className="inline-flex items-center justify-center h-16 w-16 rounded-full bg-white/20 backdrop-blur-sm hover:bg-white/30 transition">
                  <svg className="h-8 w-8 text-white ml-1" xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </button>
              </div>
              <img
                src="https://placehold.co/800x450/1f2937/4b5563?text=Видео+участника"
                alt="Видео участника"
                className="w-full h-full object-cover opacity-60"
              />
            </div>
          </div>

          {/* Лайк / дизлайк */}
          {voted === null && (
            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
              <div className="text-sm font-medium text-neutral-900 mb-3">Ваша оценка</div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={handleLike}
                  className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 text-sm font-medium rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                >
                  <HandThumbUpIcon className="h-5 w-5" />
                  Лайк
                </button>

                <div className="flex-1 relative">
                  <button
                    type="button"
                    onClick={openDislikeMenu}
                    className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 text-sm font-medium rounded-lg bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
                  >
                    <HandThumbDownIcon className="h-5 w-5" />
                    Дизлайк
                    <ChevronDownIcon className="h-4 w-4 ml-auto" />
                  </button>

                  {dislikeMenuOpen && (
                    <div className="absolute bottom-full mb-1 left-0 w-full rounded-xl border border-neutral-200 bg-white shadow-lg overflow-hidden z-20">
                      <button
                        type="button"
                        onClick={() => openReport('wrong_reps')}
                        className="w-full flex items-center gap-3 px-4 py-3 text-sm text-neutral-700 hover:bg-neutral-50 transition text-left"
                      >
                        Неправильное количество повторений
                      </button>
                      <div className="border-t border-neutral-100" />
                      <button
                        type="button"
                        onClick={() => openReport('wrong_form')}
                        className="w-full flex items-center gap-3 px-4 py-3 text-sm text-neutral-700 hover:bg-neutral-50 transition text-left"
                      >
                        Неправильно делает упражнение
                      </button>
                      <div className="border-t border-neutral-100" />
                      <button
                        type="button"
                        onClick={() => openReport('violation')}
                        className="w-full flex items-center gap-3 px-4 py-3 text-sm text-red-600 hover:bg-red-50 transition text-left"
                      >
                        Нарушение
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {voted === 'like' && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-sm text-emerald-700 font-medium">
              Вы поставили лайк этому результату
            </div>
          )}

          {voted === 'dislike' && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center text-sm text-red-700 font-medium">
              Ваша жалоба отправлена на рассмотрение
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
              <button
                type="button"
                onClick={closeModal}
                className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 transition flex-shrink-0"
              >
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
              <button
                type="button"
                onClick={closeModal}
                className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={submitReport}
                className={`inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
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
