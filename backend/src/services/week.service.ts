/**
 * Соревновательная неделя.
 *
 * Неделя вычисляется из календаря, а не хранится в базе: соревнование должно существовать
 * само по себе, без того чтобы кто-то заранее его создал.
 *
 * Границы — понедельник 00:00 и воскресенье 23:59:59 **по Гринвичу**. Участники из разных
 * стран, поэтому привязка к чьему-то местному времени сделала бы правила неравными: у одних
 * неделя закрывалась бы вечером, у других под утро. UTC не принадлежит никому.
 *
 * Цена решения: у каждого участника граница недели приходится на своё местное время, поэтому
 * интерфейс обязан показывать момент закрытия в его часовом поясе — сам он пересчитывать
 * не должен. Для этого наружу отдаётся точный момент конца недели (endsAt).
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000

/** Календарный день по Гринвичу. */
function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

/** Понедельник и воскресенье недели, в которую попадает дата (даты, без времени). */
export function weekRange(date: Date): { from: Date; to: Date } {
  const day = utcDay(date)
  // getUTCDay(): 0 — воскресенье, поэтому сдвигаем к понедельнику как началу недели.
  const shift = (day.getUTCDay() + 6) % 7
  const from = new Date(day.getTime() - shift * MS_PER_DAY)
  return { from, to: new Date(from.getTime() + 6 * MS_PER_DAY) }
}

/** Точный момент закрытия недели — его интерфейс переводит в местное время участника. */
export function weekEndsAt(date: Date): Date {
  const { to } = weekRange(date)
  return new Date(to.getTime() + MS_PER_DAY - 1000)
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
