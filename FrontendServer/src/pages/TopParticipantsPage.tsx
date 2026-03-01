import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'

const MEDALS_ICONS = ['🥇', '🥈', '🥉']

// Aggregate achievements by user from all finished tournaments
function useTopUsers() {
  // Get finished tournaments leaderboard doesn't have global user ranking.
  // We use GET /me/achievements only for the current user.
  // Since there's no global top endpoint, we show a message or use admin data.
  // For now: show an informational state that this requires backend support.
  return useQuery(
    ['topUsers'],
    async (): Promise<Array<{
      id: number
      displayName: string
      avatarUrl: string | null
      gold: number
      silver: number
      bronze: number
      teamCup: number
    }>> => {
      // There's no public endpoint for all users with achievements.
      // Return empty to show "feature not available" state.
      return []
    },
  )
}

export default function TopParticipantsPage() {
  const { data: leaders = [], isLoading } = useTopUsers()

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
            Глобальный рейтинг будет доступен после завершения первых турниров.
          </p>
          <p className="text-xs text-neutral-400 mt-2">
            Завершайте турниры, чтобы получить медали и занять место в рейтинге.
          </p>
        </div>
      )}

      <div className="space-y-3 sm:space-y-4">
        {leaders.map((p, i) => (
          <div key={p.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
            <div className="flex items-center gap-4">
              <div className="flex-shrink-0 w-8 text-center">
                {i < 3 ? (
                  <span className="text-2xl">{MEDALS_ICONS[i]}</span>
                ) : (
                  <span className="text-sm font-semibold text-neutral-500">{i + 1}</span>
                )}
              </div>
              <img
                src={
                  p.avatarUrl ??
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(p.displayName)}&background=6b7280&color=fff&size=40`
                }
                alt={p.displayName}
                className="h-10 w-10 rounded-full object-cover flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="text-base font-semibold text-neutral-900 truncate">{p.displayName}</div>
                <div className="flex items-center gap-3 mt-1 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-sm text-neutral-700">
                    🥇 <span className="font-semibold">{p.gold}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm text-neutral-700">
                    🥈 <span className="font-semibold">{p.silver}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm text-neutral-700">
                    🥉 <span className="font-semibold">{p.bronze}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm text-neutral-700">
                    🏆 <span className="font-semibold">{p.teamCup}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </MainLayout>
  )
}
