import { useNavigate, Link } from 'react-router-dom'
import { TrophyIcon, ArrowLeftIcon } from '@/components/ui/Icons'

const MEDALS = ['🥇', '🥈', '🥉']

const MOCK_TOURNAMENT = {
  id: '6',
  title: 'Пресс — Февральский турнир',
  description: 'Максимальное количество скручиваний за 3 минуты. Командный зачёт по сумме повторений всех участников команды.',
  finishedAt: '1 февраля 2026',
  unit: 'повторений',
  winner: 'A' as 'A' | 'B',
  userTeam: 'A' as 'A' | 'B' | null,
  teamAScore: 1240,
  teamBScore: 980,
  rankings: [
    { name: 'Иван Иванов', team: 'A' as 'A' | 'B', score: 148 },
    { name: 'Алексей Смирнов', team: 'B' as 'A' | 'B', score: 136 },
    { name: 'Дмитрий Козлов', team: 'A' as 'A' | 'B', score: 121 },
    { name: 'Михаил Волков', team: 'B' as 'A' | 'B', score: 115 },
    { name: 'Артём Карпов', team: 'A' as 'A' | 'B', score: 108 },
    { name: 'Сергей Петров', team: 'B' as 'A' | 'B', score: 103 },
    { name: 'Павел Морозов', team: 'A' as 'A' | 'B', score: 97 },
    { name: 'Роман Новиков', team: 'B' as 'A' | 'B', score: 94 },
    { name: 'Андрей Захаров', team: 'A' as 'A' | 'B', score: 89 },
    { name: 'Николай Фёдоров', team: 'B' as 'A' | 'B', score: 83 },
    { name: 'Максим Орлов', team: 'A' as 'A' | 'B', score: 78 },
    { name: 'Кирилл Лебедев', team: 'B' as 'A' | 'B', score: 71 },
    { name: 'Тимур Шаров', team: 'A' as 'A' | 'B', score: 68 },
    { name: 'Виктор Белов', team: 'B' as 'A' | 'B', score: 63 },
    { name: 'Евгений Громов', team: 'A' as 'A' | 'B', score: 53 },
    { name: 'Олег Соколов', team: 'B' as 'A' | 'B', score: 47 },
  ],
}

export default function TournamentFinishedPage() {
  const navigate = useNavigate()
  const t = MOCK_TOURNAMENT

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate(-1)} className="inline-flex items-center justify-center h-8 w-8 rounded-lg hover:bg-neutral-100 transition text-neutral-700">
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
        <div className="space-y-6 sm:space-y-8">

          {/* Шапка */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-700">
                Завершён
              </span>
              {t.userTeam && (
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${t.userTeam === 'A' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'}`}>
                  Вы в команде {t.userTeam === 'A' ? 'A' : 'Б'}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">{t.title}</h1>
            <p className="mt-2 text-sm sm:text-base text-neutral-600">{t.description}</p>
            <p className="mt-1 text-xs text-neutral-500">Завершился: {t.finishedAt}</p>
          </div>

          {/* Итоговый счёт */}
          <div>
            <div className="text-xs font-medium text-neutral-500 uppercase tracking-wide mb-3">Итоговый счёт</div>
            <div className="flex rounded-xl overflow-hidden border border-neutral-200 shadow-sm">
              {t.winner === 'A' ? (
                <>
                  <div className="flex-1 bg-blue-600 text-white px-4 py-5 flex items-center gap-2">
                    <span className="text-5xl flex-shrink-0">🏆</span>
                    <div className="text-center flex-1">
                      <div className="text-xs font-medium opacity-80">Победитель</div>
                      <div className="text-sm font-semibold mt-0.5">Команда A</div>
                      <div className="text-4xl font-bold tabular-nums mt-1">{t.teamAScore.toLocaleString('ru')}</div>
                      <div className="text-xs opacity-75 mt-1">{t.unit}</div>
                    </div>
                  </div>
                  <div className="flex-1 bg-red-50 px-4 py-5 text-center flex flex-col justify-center">
                    <div className="text-sm font-semibold text-red-700">Команда Б</div>
                    <div className="text-4xl font-bold text-red-600 tabular-nums mt-1">{t.teamBScore.toLocaleString('ru')}</div>
                    <div className="text-xs text-red-400 mt-1">{t.unit}</div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex-1 bg-blue-50 px-4 py-5 text-center flex flex-col justify-center">
                    <div className="text-sm font-semibold text-blue-700">Команда A</div>
                    <div className="text-4xl font-bold text-blue-600 tabular-nums mt-1">{t.teamAScore.toLocaleString('ru')}</div>
                    <div className="text-xs text-blue-400 mt-1">{t.unit}</div>
                  </div>
                  <div className="flex-1 bg-red-600 text-white px-4 py-5 flex items-center gap-2">
                    <span className="text-5xl flex-shrink-0">🏆</span>
                    <div className="text-center flex-1">
                      <div className="text-xs font-medium opacity-80">Победитель</div>
                      <div className="text-sm font-semibold mt-0.5">Команда Б</div>
                      <div className="text-4xl font-bold tabular-nums mt-1">{t.teamBScore.toLocaleString('ru')}</div>
                      <div className="text-xs opacity-75 mt-1">{t.unit}</div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Итоговая таблица */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Итоговая таблица</h2>
              <span className="text-sm text-neutral-500">{t.rankings.length} участников</span>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden divide-y divide-neutral-100">
              {t.rankings.map((r, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3.5">
                  <span className="flex-shrink-0 w-7 text-center">
                    {i < 3 ? (
                      <span className="text-xl">{MEDALS[i]}</span>
                    ) : (
                      <span className="text-sm text-neutral-400 font-medium">{i + 1}</span>
                    )}
                  </span>
                  <img
                    src={`https://ui-avatars.com/api/?name=${encodeURIComponent(r.name)}&background=${r.team === 'A' ? '2563eb' : 'dc2626'}&color=fff&size=36`}
                    alt=""
                    className={`h-9 w-9 rounded-full object-cover ring-2 ${r.team === 'A' ? 'ring-blue-500' : 'ring-red-500'} flex-shrink-0`}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-neutral-900 truncate">{r.name}</div>
                    <div className={`text-xs ${r.team === 'A' ? 'text-blue-600' : 'text-red-600'}`}>
                      Команда {r.team === 'A' ? 'A' : 'Б'}
                    </div>
                  </div>
                  <div className={`text-sm font-semibold tabular-nums flex-shrink-0 ${r.team === 'A' ? 'text-blue-700' : 'text-red-700'}`}>
                    {r.score} повт.
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </main>
    </div>
  )
}
