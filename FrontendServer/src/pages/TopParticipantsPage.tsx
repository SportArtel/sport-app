import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { api } from '@/lib/api'

const MEDALS_ICONS = ['🥇', '🥈', '🥉']

interface TopUser {
  id: number
  displayName: string | null
  avatarUrl: string | null
  /** Сумма очков за все награды — по ней и строится рейтинг. */
  rating: number
  /** Медали за силу: топ-3 по лучшему результату недели. */
  absolute?: { gold: number; silver: number; bronze: number }
  /** Медали за прогресс: топ-3 по приросту к своему уровню. */
  progress?: { gold: number; silver: number; bronze: number }
  teamCup?: number
  clubCup?: number
}

function useTopUsers() {
  return useQuery<{ items: TopUser[] }>(
    ['topUsers'],
    async () => {
      const res = await api.get('/users/top', { params: { limit: 50 } })
      return res.data
    },
  )
}

/** Медали одной лиги. Пустую лигу не рисуем — она бы только шумела. */
function MedalGroup({ label, medals }: { label: string; medals?: { gold: number; silver: number; bronze: number } }) {
  if (!medals || medals.gold + medals.silver + medals.bronze === 0) return null
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-xs text-neutral-400">{label}</span>
      {medals.gold > 0 && <span>🥇 <span className="font-semibold">{medals.gold}</span></span>}
      {medals.silver > 0 && <span>🥈 <span className="font-semibold">{medals.silver}</span></span>}
      {medals.bronze > 0 && <span>🥉 <span className="font-semibold">{medals.bronze}</span></span>}
    </span>
  )
}

export default function TopParticipantsPage() {
  const { data, isLoading } = useTopUsers()
  const leaders = data?.items ?? []

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-6">
        Топ участников
      </h1>

      <div className="flex border-b border-neutral-200 mb-6">
        <button
          type="button"
          className="px-4 sm:px-6 pb-3 pt-1 text-sm font-medium border-b-2 border-primary-600 text-primary-600 transition"
        >
          По достижениям
        </button>
      </div>

      {isLoading && (
        <p className="text-sm text-neutral-500 text-center py-8">Загрузка...</p>
      )}

      {!isLoading && leaders.length === 0 && (
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-8 text-center">
          <p className="text-sm text-neutral-500">
            Рейтинг появится после первой завершённой недели.
          </p>
          <p className="text-xs text-neutral-400 mt-2">
            Записывайте подходы — медали начисляются автоматически в конце недели.
          </p>
        </div>
      )}

      <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 mb-4 text-xs text-neutral-600">
        Медали начисляются каждую неделю в двух лигах отдельно: <b>сила</b> — топ-3 по лучшему
        результату, <b>прогресс</b> — топ-3 по приросту к своему уровню. Обе лиги стоят одинаково
        (🥇 5, 🥈 4, 🥉 3 очка), кубок команды и кубок клуба — по 1 очку.
      </div>

      <div className="space-y-3 sm:space-y-4">
        {leaders.map((p, i) => {
          const name = p.displayName ?? 'Участник'
          return (
            <div key={p.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
              <div className="flex items-center gap-4">
                <div className="flex-shrink-0 w-8 text-center">
                  {i < 3 ? (
                    <span className="text-2xl">{MEDALS_ICONS[i]}</span>
                  ) : (
                    <span className="text-sm font-semibold text-neutral-500">{i + 1}</span>
                  )}
                </div>
                <Link to={`/users/${p.id}`} className="flex-shrink-0">
                  <img
                    src={
                      p.avatarUrl ??
                      `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=6b7280&color=fff&size=40`
                    }
                    alt={name}
                    className="h-10 w-10 rounded-full object-cover"
                  />
                </Link>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <Link to={`/users/${p.id}`} className="text-base font-semibold text-neutral-900 truncate hover:underline underline-offset-2">{name}</Link>
                    <span className="text-sm text-neutral-500 tabular-nums flex-shrink-0">
                      {p.rating ?? 0} очков
                    </span>
                  </div>
                  {/* Медали разнесены по лигам: золото за силу и золото за прогресс —
                      разные достижения, одной кучей их показывать нельзя. */}
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-700">
                    <MedalGroup label="сила" medals={p.absolute} />
                    <MedalGroup label="прогресс" medals={p.progress} />
                    {(p.teamCup ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1" title="Кубки команды недели">
                        🏆 <span className="font-semibold">{p.teamCup}</span>
                      </span>
                    )}
                    {(p.clubCup ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1" title="Кубки клуба">
                        🎖 <span className="font-semibold">{p.clubCup}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </MainLayout>
  )
}
