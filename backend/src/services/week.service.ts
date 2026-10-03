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

/**
 * Сколько после закрытия недели в неё ещё можно дописать подход — сутки.
 *
 * Неделя закрывается в воскресенье 23:59 по Гринвичу, а занимаются люди по своим часам: в
 * Москве это уже понедельник 02:59, и вечерний подход воскресенья нередко доезжает утром —
 * видео тяжёлое, с мобильной сети отправка срывается и повторяется. Без запаса такой подход
 * терялся бы целиком. Сутки — достаточно, чтобы дописать вчерашнее, и мало, чтобы переписывать
 * историю.
 */
export const LATE_SET_GRACE_MS = MS_PER_DAY

/**
 * Можно ли ещё менять подходы этой даты: записывать, удалять, переносить в другое упражнение.
 *
 * Можно, пока неделя идёт, и сутки после её закрытия. Дальше неделя заморожена: её таблицы,
 * медали и счёт частей от действий участников больше не меняются. Раньше подход можно было
 * записать на любую прошедшую дату, и итог закрытой недели мог перемениться когда угодно, а
 * удаление своих старых сильных подходов занижало уровень — и облегчало будущий «Прогресс».
 *
 * Снять подход закрытой недели по-прежнему может администратор: это модерация, а не правка
 * своей истории.
 */
export function weekOpenForSets(day: Date, now = new Date()): boolean {
  return now.getTime() <= weekEndsAt(day).getTime() + LATE_SET_GRACE_MS
}

/** Самый ранний день, на который сейчас можно записать подход. */
export function earliestSetDay(now = new Date()): Date {
  const prev = new Date(now.getTime() - 7 * MS_PER_DAY)
  return weekRange(weekOpenForSets(prev, now) ? prev : now).from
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

/**
 * Дата внутри недели по её ключу — обратная операция к `weekKey`.
 *
 * Нужна разбору недели: у него постоянный адрес вида `/recap/2026-W32`, а весь расчёт ведётся
 * от даты. Смещением от сегодняшнего дня такой адрес не сделать — через неделю то же смещение
 * будет означать другую неделю, и сохранённая ссылка начнёт врать.
 *
 * Возвращает четверг: он лежит в середине недели, поэтому от него безопасно считать что
 * угодно, не боясь съехать на соседнюю. null — если ключ не разбирается или в этом году такой
 * недели нет: 53-я есть не у каждого года, а `2026-W99` не существует нигде.
 */
export function weekFromKey(key: string): Date | null {
  const m = /^(\d{4})-W(\d{2})$/.exec(key)
  if (!m) return null
  const year = Number(m[1])
  const week = Number(m[2])
  if (week < 1 || week > 53) return null

  // Неделя 1 — та, в которую попадает первый четверг года: ровно это и означает формула
  // в `weekKey`, где номер недели считается по её четвергу.
  const jan1 = new Date(Date.UTC(year, 0, 1))
  const toThursday = (4 - (jan1.getUTCDay() || 7) + 7) % 7
  const thursday = new Date(jan1.getTime() + (toThursday + (week - 1) * 7) * MS_PER_DAY)

  // Обратная сверка, а не доверие формуле: она же и отсекает несуществующую 53-ю неделю,
  // которая иначе молча превратилась бы в первую неделю следующего года.
  return weekKey(thursday) === key ? thursday : null
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
                'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

/** Человеческая подпись недели: «3–9 августа». */
export function weekLabel(date: Date): string {
  const { from, to } = weekRange(date)
  return from.getUTCMonth() === to.getUTCMonth()
    ? `${from.getUTCDate()}–${to.getUTCDate()} ${MONTHS[to.getUTCMonth()]}`
    : `${from.getUTCDate()} ${MONTHS[from.getUTCMonth()]} – ${to.getUTCDate()} ${MONTHS[to.getUTCMonth()]}`
}

/**
 * Подпись дня: «5 октября», а для другого года — «5 октября 2025».
 *
 * Нужна там, где речь о моменте, а не о неделе: «с понедельника, 5 октября». Подпись недели
 * диапазоном в такую фразу не встаёт — «с 5–11 октября» читается как опечатка.
 */
export function dayLabel(date: Date, now = new Date()): string {
  const day = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`
  return date.getUTCFullYear() === now.getUTCFullYear() ? day : `${day} ${date.getUTCFullYear()}`
}
