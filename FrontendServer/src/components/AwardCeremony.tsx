import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { api } from '@/lib/api'
import { awardIcon, awardTitle } from '@/lib/awards'
import type { LatestRecap } from '@/types'

/**
 * Вручение наград за закрывшуюся неделю.
 *
 * Полоса над лентой, а не модальное окно на входе, и это выбор, а не экономия.
 *
 * Модалка перехватывает вход, а вход сюда целевой: человек открывает приложение, чтобы
 * записать подход. Она требует серверной отметки «показано» — в localStorage такая отметка
 * живёт на одном устройстве, и медаль «вручалась» бы заново на каждом новом. И главное:
 * показывать её можно только победителю, а значит её отсутствие само становится сообщением
 * «ты проиграл» — молчание в понедельник утром так себе подарок.
 *
 * Само торжество даёт не эта полоса, а объявление в ленте, которое видят все: вручение при
 * свидетелях, а не всплывашка себе в лицо. Полоса лишь адресует его лично.
 *
 * Привязка — к ключу недели, а не ко времени начисления. `reconcileWeekAwards` при пересчёте
 * удаляет награду и создаёт заново, то есть `awardedAt` становится сегодняшним: считай мы
 * новизну по времени, снятый в среду чужой подход заново «вручал» бы медаль за позапрошлую
 * неделю.
 */

/** Отметка о том, что вручение за эту неделю уже видели. */
const seenKey = (week: string) => `awardsSeen:${week}`

export default function AwardCeremony() {
  const { data } = useQuery<LatestRecap>(
    ['recap', 'latest'],
    async () => (await api.get('/recap/latest')).data,
    { staleTime: 5 * 60_000 },
  )
  // Состояние заводим до ранних выходов: порядок хуков не должен зависеть от ответа сервера.
  const [dismissed, setDismissed] = useState(false)

  if (!data?.week || data.awards.length === 0) return null
  if (dismissed || localStorage.getItem(seenKey(data.week.key))) return null

  const week = data.week
  const dismiss = () => {
    localStorage.setItem(seenKey(week.key), '1')
    setDismissed(true)
  }

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 shadow-sm p-4 mb-4">
      <div className="flex items-start gap-3">
        <div className="flex -space-x-1 flex-shrink-0 text-2xl leading-none">
          {/* Значки самих наград, а не общий кубок: человек должен увидеть, что именно взял. */}
          {data.awards.slice(0, 3).map((a, i) => <span key={i}>{awardIcon(a)}</span>)}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-amber-900">
            {data.awards.length === 1
              ? 'Вас наградили за прошлую неделю'
              : `Вас наградили за прошлую неделю — ${data.awards.length} награды`}
          </p>
          <ul className="mt-1 space-y-0.5">
            {data.awards.map((a, i) => (
              <li key={i} className="text-sm text-amber-900">
                {awardTitle(a)}
                {a.exerciseName && <span className="text-amber-700"> · {a.exerciseName}</span>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-amber-800/80">Неделя {week.label}</p>

          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              to={`/recap/${week.key}`}
              className="inline-flex items-center justify-center h-9 px-3.5 text-sm font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition"
            >
              Смотреть разбор недели
            </Link>
            <button
              type="button" onClick={dismiss}
              className="inline-flex items-center justify-center h-9 px-3.5 text-sm font-medium rounded-lg bg-white text-amber-900 border border-amber-300 hover:bg-amber-100 transition"
            >
              Спасибо, видел
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
