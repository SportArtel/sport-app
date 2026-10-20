import type { Achievement, AwardCounts } from '@/types'

/**
 * Награды по лигам — в своём профиле и на странице участника.
 *
 * Одна разметка на обе страницы: свои медали и чужие должны читаться одинаково, иначе
 * «золото» в двух местах выглядело бы двумя разными наградами.
 */

/**
 * Свои награды приходят списком, чужие — уже подсчитанными; здесь список сводится к тем же
 * числам. Медали — по лигам: золото за силу и золото за прогресс — разные достижения, и
 * человек должен видеть, за что именно он их получил.
 */
export function countAwards(list: Achievement[]): AwardCounts {
  const count = (type: string, category?: string) =>
    list.filter((a) => a.type === type && (!category || (a.category ?? 'ABSOLUTE') === category)).length
  return {
    absolute: { gold: count('GOLD', 'ABSOLUTE'), silver: count('SILVER', 'ABSOLUTE'), bronze: count('BRONZE', 'ABSOLUTE') },
    progress: { gold: count('GOLD', 'PROGRESS'), silver: count('SILVER', 'PROGRESS'), bronze: count('BRONZE', 'PROGRESS') },
    // Кубков два: за «Абсолют» и за «Прогресс». Складывать их в одно число значит потерять
    // разницу между «наша команда подтянулась больше всех» и «наша команда больше всех прибавила».
    teamCup:         count('TEAM_CUP', 'TEAM'),
    teamCupProgress: count('TEAM_CUP', 'TEAM_PROGRESS'),
    clubCup:         count('CLUB_CUP', 'CLUB'),
  }
}

const total = (c: AwardCounts) =>
  c.absolute.gold + c.absolute.silver + c.absolute.bronze +
  c.progress.gold + c.progress.silver + c.progress.bronze +
  c.teamCup + c.teamCupProgress + c.clubCup

export default function AwardsSummary({ counts, empty }: { counts: AwardCounts; empty: React.ReactNode }) {
  if (total(counts) === 0) {
    return <p className="text-sm text-neutral-500 text-center py-6">{empty}</p>
  }

  return (
    <div className="space-y-4">
      {([
        ['Сила', 'топ-3 недели по лучшему результату', counts.absolute],
        ['Прогресс', 'топ-3 недели по приросту к своему уровню', counts.progress],
      ] as const).map(([title, hint, m]) => (
        <div key={title}>
          <div className="flex items-baseline gap-2 mb-2">
            <span className="text-sm font-medium text-neutral-900">{title}</span>
            <span className="text-xs text-neutral-500">{hint}</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[['🥇', m.gold, 'Золото'], ['🥈', m.silver, 'Серебро'], ['🥉', m.bronze, 'Бронза']].map(
              ([icon, c, label]) => (
                <div key={String(label)} className="flex flex-col items-center gap-1 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
                  <span className="text-2xl sm:text-3xl">{icon}</span>
                  <span className="text-lg font-bold text-neutral-900 tabular-nums">{c}</span>
                  <span className="text-xs text-neutral-500">{label}</span>
                </div>
              ))}
          </div>
        </div>
      ))}

      <div>
        <div className="text-sm font-medium text-neutral-900 mb-2">Кубки</div>
        <div className="grid grid-cols-3 gap-3">
          <div className="flex flex-col items-center gap-1 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
            <span className="text-2xl sm:text-3xl">🏆</span>
            <span className="text-lg font-bold text-neutral-900 tabular-nums">{counts.teamCup}</span>
            <span className="text-xs text-neutral-500 text-center">Команда · абсолют</span>
          </div>
          <div className="flex flex-col items-center gap-1 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
            <span className="text-2xl sm:text-3xl">🥇</span>
            <span className="text-lg font-bold text-neutral-900 tabular-nums">{counts.teamCupProgress}</span>
            <span className="text-xs text-neutral-500 text-center">Команда · прогресс</span>
          </div>
          <div className="flex flex-col items-center gap-1 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
            <span className="text-2xl sm:text-3xl">🎖</span>
            <span className="text-lg font-bold text-neutral-900 tabular-nums">{counts.clubCup}</span>
            <span className="text-xs text-neutral-500 text-center">Клуб</span>
          </div>
        </div>
      </div>
    </div>
  )
}
