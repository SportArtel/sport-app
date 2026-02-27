import { useState } from 'react'
import { Link } from 'react-router-dom'
import MainLayout from '@/components/layout/MainLayout'
import { CheckIcon } from '@/components/ui/Icons'
import type { Team } from '@/types'

type Tab = 'upcoming' | 'active' | 'finished'

// Моковые данные — в будущем заменить на React Query / API
const MOCK_UPCOMING = [
  {
    id: '1',
    title: 'Отжимания — Весенний марафон',
    description: 'Выполни максимальное количество отжиманий за 2 минуты. Сразись с командой соперников и докажи превосходство!',
    startsAt: '5 марта 2026',
    userTeam: null as Team | null,
  },
  {
    id: '2',
    title: 'Приседания — Апрельский вызов',
    description: 'Сделай максимум приседаний за 3 минуты. Результаты идут в командный зачёт. Подготовка обязательна!',
    startsAt: '12 апреля 2026',
    userTeam: 'A' as Team,
  },
  {
    id: '3',
    title: 'Планка на время — Командный спринт',
    description: 'Удержи планку как можно дольше. Каждая секунда идёт в копилку твоей команды. Минимум 60 секунд для зачёта.',
    startsAt: '20 апреля 2026',
    userTeam: 'B' as Team,
  },
]

const MOCK_ACTIVE = [
  {
    id: '4',
    title: 'Бёрпи — Зимний чемпионат',
    description: 'Максимальное количество бёрпи за 5 минут. Турнир идёт прямо сейчас — запись закрыта.',
    timeLeft: '2 дня 4 часа',
    teamACount: 12,
    teamBCount: 9,
  },
  {
    id: '5',
    title: 'Становая тяга — Открытый кубок',
    description: 'Максимальный вес в становой тяге. Один подход, одна попытка, результат на видео.',
    timeLeft: '5 часов 20 минут',
    teamACount: 7,
    teamBCount: 11,
  },
]

const MOCK_FINISHED = [
  {
    id: '6',
    title: 'Пресс — Февральский турнир',
    description: 'Максимальное количество скручиваний за 3 минуты. Командный зачёт по сумме повторений всех участников.',
    finishedAt: '1 февраля 2026',
    winner: 'A' as Team,
    teamAScore: 1240,
    teamBScore: 980,
    unit: 'повторений',
    top3: [
      { name: 'Иван Иванов', team: 'A' as Team, score: '148 повт.' },
      { name: 'Алексей Смирнов', team: 'B' as Team, score: '136 повт.' },
      { name: 'Дмитрий Козлов', team: 'A' as Team, score: '121 повт.' },
    ],
  },
]

function TeamBadge({ team }: { team: Team }) {
  return team === 'A' ? (
    <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-blue-100 text-blue-700 mb-2">
      <CheckIcon className="mr-1 h-3 w-3" />
      Вы в команде A
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-red-100 text-red-700 mb-2">
      <CheckIcon className="mr-1 h-3 w-3" />
      Вы в команде Б
    </span>
  )
}

export default function TournamentsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('upcoming')

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'upcoming', label: 'Предстоящие' },
    { id: 'active', label: 'Активные', badge: MOCK_ACTIVE.length },
    { id: 'finished', label: 'Завершённые' },
  ]

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-6">
        Турниры
      </h1>

      {/* Таб-навигация */}
      <div className="flex border-b border-neutral-200 mb-6 gap-0">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 sm:px-6 pb-3 pt-1 text-sm font-medium border-b-2 transition ${
              activeTab === tab.id
                ? 'border-primary-600 text-primary-600'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            {tab.label}
            {tab.badge ? (
              <span className="ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700">
                {tab.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* Предстоящие */}
      {activeTab === 'upcoming' && (
        <div className="space-y-3 sm:space-y-4">
          {MOCK_UPCOMING.map((t) => (
            <div
              key={t.id}
              className={`rounded-xl border shadow-sm p-4 sm:p-5 ${
                t.userTeam === 'A'
                  ? 'border-blue-300 bg-blue-100'
                  : t.userTeam === 'B'
                  ? 'border-red-300 bg-red-100'
                  : 'border-neutral-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  {t.userTeam && <TeamBadge team={t.userTeam} />}
                  <Link
                    to={`/tournaments/${t.id}/upcoming`}
                    className="block text-base sm:text-lg font-semibold text-neutral-900 hover:text-primary-600 transition"
                  >
                    {t.title}
                  </Link>
                  <p className="mt-1 text-sm text-neutral-600">{t.description}</p>
                  <p className="mt-2 text-xs text-neutral-500">Начало: {t.startsAt}</p>
                </div>
                <span className="flex-shrink-0 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-700">
                  Скоро
                </span>
              </div>

              <div className="mt-4 flex flex-col sm:flex-row gap-2">
                {!t.userTeam ? (
                  <>
                    <button type="button" className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 flex-1">
                      Записаться в команду A
                    </button>
                    <button type="button" className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 flex-1">
                      Записаться в команду Б
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 flex-1">
                      {t.userTeam === 'A' ? 'Перейти в команду Б' : 'Перейти в команду A'}
                    </button>
                    <button type="button" className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-transparent text-red-600 hover:bg-red-100 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 sm:flex-none">
                      Покинуть турнир
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Активные */}
      {activeTab === 'active' && (
        <div className="space-y-3 sm:space-y-4">
          {MOCK_ACTIVE.map((t) => (
            <div key={t.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-emerald-100 text-emerald-700">
                  <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
                  Идёт сейчас
                </span>
                <span className="text-xs text-neutral-500">До конца: {t.timeLeft}</span>
              </div>
              <Link
                to={`/tournaments/${t.id}/active`}
                className="text-base sm:text-lg font-semibold text-neutral-900 hover:text-primary-600 transition"
              >
                {t.title}
              </Link>
              <p className="mt-1 text-sm text-neutral-600">{t.description}</p>
              <div className="mt-4 flex rounded-xl overflow-hidden border border-neutral-200">
                <div className="flex-1 bg-blue-600 text-white px-3 py-3 text-center">
                  <div className="text-xs font-medium opacity-80">Команда A</div>
                  <div className="text-xl font-semibold mt-0.5">{t.teamACount}</div>
                  <div className="text-xs opacity-75">участников</div>
                </div>
                <div className="flex-1 bg-red-600 text-white px-3 py-3 text-center">
                  <div className="text-xs font-medium opacity-80">Команда Б</div>
                  <div className="text-xl font-semibold mt-0.5">{t.teamBCount}</div>
                  <div className="text-xs opacity-75">участников</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Завершённые */}
      {activeTab === 'finished' && (
        <div className="space-y-3 sm:space-y-4">
          {MOCK_FINISHED.map((t) => (
            <div key={t.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-700">
                  Завершён
                </span>
                <span className="text-xs text-neutral-500">{t.finishedAt}</span>
              </div>
              <Link
                to={`/tournaments/${t.id}/finished`}
                className="text-base sm:text-lg font-semibold text-neutral-900 hover:text-primary-600 transition"
              >
                {t.title}
              </Link>
              <p className="mt-1 text-sm text-neutral-600">{t.description}</p>

              <div className="mt-4 flex rounded-xl overflow-hidden border border-neutral-200">
                {t.winner === 'A' ? (
                  <>
                    <div className="flex-1 bg-blue-600 text-white px-3 py-3 text-center">
                      <div className="text-xs font-medium opacity-80">🏆 Победитель</div>
                      <div className="text-sm font-semibold mt-1">Команда A</div>
                      <div className="text-lg font-bold mt-0.5">{t.teamAScore.toLocaleString('ru')}</div>
                      <div className="text-xs opacity-75">{t.unit}</div>
                    </div>
                    <div className="flex-1 bg-red-100 px-3 py-3 text-center">
                      <div className="text-xs font-medium text-red-400 mt-4">Команда Б</div>
                      <div className="text-lg font-bold text-red-700 mt-0.5">{t.teamBScore.toLocaleString('ru')}</div>
                      <div className="text-xs text-red-400">{t.unit}</div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex-1 bg-blue-100 px-3 py-3 text-center">
                      <div className="text-xs font-medium text-blue-400 mt-4">Команда A</div>
                      <div className="text-lg font-bold text-blue-700 mt-0.5">{t.teamAScore.toLocaleString('ru')}</div>
                      <div className="text-xs text-blue-400">{t.unit}</div>
                    </div>
                    <div className="flex-1 bg-red-600 text-white px-3 py-3 text-center">
                      <div className="text-xs font-medium opacity-80">🏆 Победитель</div>
                      <div className="text-sm font-semibold mt-1">Команда Б</div>
                      <div className="text-lg font-bold mt-0.5">{t.teamBScore.toLocaleString('ru')}</div>
                      <div className="text-xs opacity-75">{t.unit}</div>
                    </div>
                  </>
                )}
              </div>

              <div className="mt-5">
                <div className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-3">Топ участников</div>
                <div className="space-y-2">
                  {t.top3.map((p, i) => {
                    const medals = ['🥇', '🥈', '🥉']
                    return (
                      <div key={i} className="flex items-center gap-3">
                        <span className="text-lg w-6 text-center">{medals[i]}</span>
                        <img
                          src={`https://ui-avatars.com/api/?name=${encodeURIComponent(p.name)}&background=${p.team === 'A' ? '2563eb' : 'dc2626'}&color=fff&size=28`}
                          alt=""
                          className={`h-7 w-7 rounded-full object-cover ring-2 ${p.team === 'A' ? 'ring-blue-500' : 'ring-red-500'} flex-shrink-0`}
                        />
                        <span className="text-sm text-neutral-900 flex-1">{p.name}</span>
                        <span className={`text-sm font-semibold ${p.team === 'A' ? 'text-blue-700' : 'text-red-700'}`}>{p.score}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </MainLayout>
  )
}
