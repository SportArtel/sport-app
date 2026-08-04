import type { PrismaClient, TournamentSchedule } from '@prisma/client'

/**
 * «Конвейер» регулярных турниров.
 *
 * Расписание заранее создаёт следующий турнир и продолжает это делать, пока администратор
 * не остановит его вручную. Следующий старт получается сдвигом предыдущего на intervalDays —
 * это избавляет от арифметики с часовыми поясами и переводом часов: какое время админ выбрал
 * однажды, такое и останется.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000
/** Предохранитель на случай долгого простоя: не создавать бесконечную ленту за один проход. */
const MAX_CREATES_PER_RUN = 4

const MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
]

/** Часовой пояс сообщества (UTC+3, без перевода часов) — только для подстановок в название. */
const DISPLAY_TZ_OFFSET_MIN = 180

function shiftToDisplayTz(date: Date): Date {
  return new Date(date.getTime() + DISPLAY_TZ_OFFSET_MIN * 60 * 1000)
}

function formatDay(date: Date): string {
  const d = shiftToDisplayTz(date)
  return `${d.getUTCDate()} ${MONTHS_GENITIVE[d.getUTCMonth()]}`
}

function formatPeriod(from: Date, to: Date): string {
  const a = shiftToDisplayTz(from)
  const b = shiftToDisplayTz(to)
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()}–${b.getUTCDate()} ${MONTHS_GENITIVE[b.getUTCMonth()]}`
    : `${formatDay(from)} – ${formatDay(to)}`
}

/** Подставляет дату в шаблон названия. Без подстановок название остаётся как есть. */
export function renderTitle(template: string, startAt: Date, endAt: Date): string {
  return template
    .replace(/\{дата\}/g, formatDay(startAt))
    .replace(/\{период\}/g, formatPeriod(startAt, endAt))
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY)
}

export type ScheduleRunResult = {
  scheduleId: number
  created: { tournamentId: number; title: string; startAt: Date }[]
  skipped: number
}

/**
 * Прогоняет одно расписание: создаёт турниры, до которых дошло время.
 *
 * Слоты, которые целиком остались в прошлом (сервер лежал или конвейер стоял), пропускаются —
 * создавать турнир, который уже должен был закончиться, бессмысленно.
 */
export async function runSchedule(
  prisma: PrismaClient,
  schedule: TournamentSchedule,
  now = new Date(),
  maxCreates = MAX_CREATES_PER_RUN,
): Promise<ScheduleRunResult> {
  const created: ScheduleRunResult['created'] = []
  let nextStartAt = schedule.nextStartAt
  let skipped = 0

  // Пропуск прошедших слотов не тратит лимит: иначе после долгого простоя конвейер
  // упёрся бы в него, так и не дойдя до актуального турнира.
  for (let guard = 0; created.length < maxCreates && guard < maxCreates + 52; guard++) {
    const endAt = new Date(nextStartAt.getTime() + schedule.durationMinutes * 60 * 1000)

    if (endAt <= now) {
      nextStartAt = addDays(nextStartAt, schedule.intervalDays)
      skipped++
      continue
    }

    const createFrom = addDays(nextStartAt, -schedule.createAheadDays)
    if (now < createFrom) break

    const title = renderTitle(schedule.title, nextStartAt, endAt)
    const tournament = await prisma.tournament.create({
      data: {
        title,
        description:       schedule.description,
        exerciseId:        schedule.exerciseId,
        scoringMethod:     schedule.scoringMethod,
        status:            'upcoming',
        startAt:           nextStartAt,
        endAt,
        // Окно сдачи совпадает с турниром: участие создаётся отправкой результата,
        // отдельное окно только запутывало бы.
        submissionOpenAt:  nextStartAt,
        submissionCloseAt: endAt,
        createdBy:         schedule.createdBy,
        teams: {
          create: [
            { name: schedule.teamAName, ordinal: 0 },
            { name: schedule.teamBName, ordinal: 1 },
          ],
        },
      },
    })

    created.push({ tournamentId: tournament.id, title, startAt: nextStartAt })
    nextStartAt = addDays(nextStartAt, schedule.intervalDays)
  }

  if (created.length > 0 || skipped > 0) {
    await prisma.tournamentSchedule.update({
      where: { id: schedule.id },
      data:  {
        nextStartAt,
        lastRunAt:        now,
        lastTournamentId: created.length > 0 ? created[created.length - 1].tournamentId : schedule.lastTournamentId,
      },
    })
  }

  return { scheduleId: schedule.id, created, skipped }
}

/** Прогоняет все запущенные расписания. Вызывается планировщиком. */
export async function runActiveSchedules(prisma: PrismaClient, now = new Date()): Promise<ScheduleRunResult[]> {
  const schedules = await prisma.tournamentSchedule.findMany({
    where:   { isActive: true, deletedAt: null },
    orderBy: { id: 'asc' },
  })

  const results: ScheduleRunResult[] = []
  for (const schedule of schedules) {
    try {
      results.push(await runSchedule(prisma, schedule, now))
    } catch (err) {
      // Одно сломанное расписание не должно останавливать остальные и весь планировщик.
      console.error(`Schedule ${schedule.id} failed:`, err)
    }
  }
  return results
}
