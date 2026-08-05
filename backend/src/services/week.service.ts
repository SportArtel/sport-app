/**
 * Соревновательная неделя.
 *
 * Неделя вычисляется из календаря, а не хранится в базе: соревнование должно существовать
 * само по себе, без того чтобы кто-то заранее его создал.
 *
 * Границы — понедельник 00:00 и воскресенье 23:59 по местному времени сообщества (UTC+3,
 * без перевода часов). Считать по UTC нельзя: воскресный вечерний подход попал бы в следующую
 * неделю, потому что в UTC это уже понедельник.
 */

/** Часовой пояс сообщества: Москва и Полоцк, UTC+3 круглый год. */
const TZ_OFFSET_MIN = 180
const MS_PER_DAY = 24 * 60 * 60 * 1000

/** Календарный день (UTC-полночь) для момента времени по местному календарю. */
function localDay(date: Date): Date {
  const shifted = new Date(date.getTime() + TZ_OFFSET_MIN * 60 * 1000)
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()))
}

/** Понедельник и воскресенье недели, в которую попадает дата. */
export function weekRange(date: Date): { from: Date; to: Date } {
  const day = localDay(date)
  // getUTCDay(): 0 — воскресенье, поэтому сдвигаем к понедельнику как началу недели.
  const shift = (day.getUTCDay() + 6) % 7
  const from = new Date(day.getTime() - shift * MS_PER_DAY)
  return { from, to: new Date(from.getTime() + 6 * MS_PER_DAY) }
}

/** Ключ недели вида 2026-W32 — по нему группируются результаты. */
export function weekKey(date: Date): string {
  const { from } = weekRange(date)
  // Номер недели по ISO: неделя принадлежит году, в котором её четверг.
  const thursday = new Date(from.getTime() + 3 * MS_PER_DAY)
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1))
  const week = Math.floor((thursday.getTime() - yearStart.getTime()) / MS_PER_DAY / 7) + 1
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** Человеческая подпись недели: «3–9 августа». */
export function weekLabel(date: Date): string {
  const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
                  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
  const { from, to } = weekRange(date)
  return from.getUTCMonth() === to.getUTCMonth()
    ? `${from.getUTCDate()}–${to.getUTCDate()} ${months[to.getUTCMonth()]}`
    : `${from.getUTCDate()} ${months[from.getUTCMonth()]} – ${to.getUTCDate()} ${months[to.getUTCMonth()]}`
}
