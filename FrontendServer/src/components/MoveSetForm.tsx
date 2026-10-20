import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import type { Exercise, Measurement, PaginatedResponse } from '@/types'
import { unitLabel } from '@/types'

/**
 * Перенос подхода в другое упражнение.
 *
 * Раздел выбирается один раз и запоминается, поэтому ролик с подтягиваниями регулярно
 * уходит в отжимания — и замечают это уже в ленте. Раньше исправление стоило подхода:
 * удалить запись вместе с видео и отправить тот же файл заново, второй раз по мобильной
 * сети. Здесь меняется только упражнение: видео остаётся на сервере, число — тем же.
 *
 * Компонент общий для ленты и дневника: ошибку видно в обоих местах, и искать исправление
 * человек будет там, где увидел лишнюю карточку.
 */

/** Что ответил сервер: медали обоих упражнений пересчитываются сразу. */
export type MoveResult = {
  week: string
  /** null — неделя ещё идёт, медалей за неё не выдавали. */
  awards: { granted: number; revoked: number; weeks: number } | null
}

export default function MoveSetForm({
  setId, exerciseId, repetitions, measurement, weekBest, onMoved, onCancel,
}: {
  setId: number
  /** Где подход лежит сейчас — это упражнение из списка убираем. */
  exerciseId: number
  repetitions: number
  measurement?: Measurement
  /** Подход идёт в зачёт недели: после переноса зачёт изменится в обоих упражнениях. */
  weekBest?: boolean
  onMoved: (target: Exercise, result: MoveResult) => void
  onCancel: () => void
}) {
  const qc = useQueryClient()
  const [target, setTarget] = useState<Exercise | null>(null)

  // Тот же ключ, что и на странице записи: список упражнений почти всегда уже в кеше.
  const { data, isLoading } = useQuery<PaginatedResponse<Exercise>>(
    ['exercises', 'active'],
    async () => (await api.get('/exercises', { params: { limit: 100 } })).data,
  )
  // Между «Разным» и зачётными упражнениями не переносим: у одних результат словами, у других
  // числом, и после переноса подход остался бы без результата. Сервер такой перенос тоже отвергнет.
  const options = (data?.items ?? []).filter((e) =>
    e.isActive && e.id !== exerciseId && (e.measurement === 'FREE') === (measurement === 'FREE'))

  const move = useMutation(
    async () => (await api.patch(`/me/workouts/${setId}`, { exerciseId: target!.id })).data as MoveResult,
    {
      onSuccess: (result) => {
        // Подход уходит из одного зачёта в другой, поэтому пересчитать надо всё, что от
        // него зависит: лента, дневники обоих упражнений, таблица недели, графики и разбор.
        qc.invalidateQueries(['feed'])
        qc.invalidateQueries(['workouts'])
        qc.invalidateQueries(['weekly'])
        qc.invalidateQueries(['stats'])
        qc.invalidateQueries(['recap'])
        onMoved(target!, result)
      },
    },
  )

  return (
    <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 space-y-2">
      <p className="text-xs text-neutral-700">
        Перенести подход <b>{repetitions}</b> в другое упражнение. Видео и результат остаются
        те же — меняется только раздел, перезаливать ничего не нужно.
      </p>
      {weekBest && (
        <p className="text-xs text-neutral-700">
          Сейчас это ваш лучший подход недели. После переноса в зачёт этого упражнения пойдёт
          следующий по величине, а в новом упражнении подход встанет на своё место.
        </p>
      )}

      {isLoading && <p className="text-xs text-neutral-400">Загружаем упражнения…</p>}
      {!isLoading && options.length === 0 && (
        <p className="text-xs text-neutral-500">Переносить некуда: других упражнений нет.</p>
      )}

      <div className="flex flex-wrap gap-2">
        {options.map((ex) => (
          <button
            key={ex.id} type="button" onClick={() => setTarget(ex)}
            className={`h-9 px-3 text-xs font-medium rounded-lg border transition ${
              target?.id === ex.id
                ? 'bg-primary-600 text-white border-primary-600'
                : 'bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-100'
            }`}
          >
            {ex.name}
          </button>
        ))}
      </div>

      {/* Упражнения меряются по-разному, и одно и то же число там значит разное. Сказать
          об этом надо до нажатия: «15» после переезда из отжиманий в зарядку станет
          пятнадцатью минутами, и заметить это по цифре уже нельзя. */}
      {target && target.measurement !== measurement && (
        <p className="text-xs text-amber-700">
          В упражнении «{target.name}» результат считается в {unitLabel(target.measurement, 'long')}:
          после переноса {repetitions} будет читаться как {repetitions} {unitLabel(target.measurement, 'short')}
        </p>
      )}

      {move.isError && (
        <p className="text-xs text-red-700">Не удалось перенести подход. Попробуйте ещё раз.</p>
      )}

      <div className="flex gap-2">
        <button
          type="button" onClick={() => move.mutate()} disabled={!target || move.isLoading}
          className="h-9 px-3 text-xs font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-40"
        >
          {move.isLoading ? 'Переносим…' : target ? `Перенести в «${target.name}»` : 'Выберите упражнение'}
        </button>
        <button
          type="button" onClick={onCancel}
          className="h-9 px-3 text-xs font-medium rounded-lg bg-white border border-neutral-200 hover:bg-neutral-50 transition"
        >
          Отмена
        </button>
      </div>
    </div>
  )
}

/**
 * Что сказать после переноса.
 *
 * Медали закрытых недель пересчитываются сами — и в том упражнении, откуда подход ушёл,
 * и в том, куда пришёл. Молчать об этом нельзя: человек исправлял свою ошибку, а изменить
 * мог чужие награды.
 */
export function moveNotice(target: Exercise, { week, awards }: MoveResult): string {
  const head = `Подход перенесён в «${target.name}».`
  if (!awards) return `${head} Неделя ещё идёт — на медали это пока не влияет.`
  if (awards.weeks === 0) return `${head} Медали за неделю ${week} не изменились.`

  const parts = []
  if (awards.revoked > 0) parts.push(`отобрано ${awards.revoked}`)
  if (awards.granted > 0) parts.push(`начислено ${awards.granted}`)
  return `${head} Медали пересчитаны: ${parts.join(', ')}.`
}
