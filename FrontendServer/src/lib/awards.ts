import type { AchievementCategory, RecapAward } from '@/types'

/**
 * Как называется и как выглядит награда.
 *
 * Живёт одним местом, потому что награду показывают трое: разбор недели, объявление в ленте
 * и полоса вручения. Три собственных набора подписей разъехались бы в первый же месяц, и
 * человек читал бы про «золото за прогресс» в одном месте и «кубок прогресса» в другом.
 *
 * Значки те же, что в профиле: медаль в ленте и медаль в профиле должны быть одной медалью.
 */

export const MEDAL_ICON: Record<string, string> = {
  GOLD:   '🥇',
  SILVER: '🥈',
  BRONZE: '🥉',
}

const MEDAL_NAME: Record<string, string> = {
  GOLD:   'золото',
  SILVER: 'серебро',
  BRONZE: 'бронза',
}

/** Кубки различаются не видом, а тем, за что взяты: соревнований три, и они разные. */
const CUP_ICON: Record<string, string> = {
  TEAM:          '🏆',
  TEAM_PROGRESS: '🏆',
  CLUB:          '🎖',
}

/** Значок награды — медали по достоинству, кубки по тому, за что взяты. */
export function awardIcon(a: { type: string; category: AchievementCategory }): string {
  return MEDAL_ICON[a.type] ?? CUP_ICON[a.category] ?? '🏅'
}

/** За что дана награда: «золото за силу», «кубок команды «Синие» в прогрессе». */
export function awardTitle(a: RecapAward): string {
  const medal = MEDAL_NAME[a.type]
  if (medal) {
    return a.category === 'PROGRESS' ? `${medal} за прогресс` : `${medal} за силу`
  }
  if (a.category === 'CLUB') return `кубок клуба${a.teamName ? ` «${a.teamName}»` : ''}`
  const where = a.category === 'TEAM_PROGRESS' ? 'в прогрессе' : 'в абсолюте'
  return `кубок команды${a.teamName ? ` «${a.teamName}»` : ''} ${where}`
}

/** Подпись зачёта — заголовок раздела в разборе. */
export const CATEGORY_TITLE: Record<AchievementCategory, string> = {
  ABSOLUTE:      'Сила',
  PROGRESS:      'Прогресс',
  TEAM:          'Команды · абсолют',
  TEAM_PROGRESS: 'Команды · прогресс',
  CLUB:          'Клубы',
}
