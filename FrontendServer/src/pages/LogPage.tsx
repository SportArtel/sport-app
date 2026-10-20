import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { api } from '@/lib/api'
import WorkoutDiary from '@/components/WorkoutDiary'
import { useAndroidRelease } from '@/pages/AppPage'
import type { Exercise, PaginatedResponse } from '@/types'

/**
 * Ежедневная точка входа: человек открывает сайт, чтобы записать подход, а не чтобы
 * изучать статистику. Поэтому форма живёт на отдельном экране, а не внутри «Статистики».
 */
export default function LogPage() {
  const [exerciseId, setExerciseId] = useState<number | null>(null)
  // Приложение — тот самый выход для тех, у кого видео из браузера не уходит. Показываем его
  // только на Android и только когда APK уже выложен: ссылка в никуда хуже, чем никакой.
  const android = /Android/i.test(navigator.userAgent)
  const { data: release } = useAndroidRelease(android)

  const { data: exercises, isLoading } = useQuery<PaginatedResponse<Exercise>>(
    ['exercises', 'active'],
    async () => (await api.get('/exercises', { params: { limit: 100 } })).data,
    {
      onSuccess: (d) => {
        // Запоминаем последнее выбранное упражнение: у большинства оно одно и то же
        // изо дня в день, и выбирать его каждый раз заново — лишний шаг.
        if (exerciseId !== null) return
        const saved = Number(localStorage.getItem('lastExerciseId'))
        const items = d.items.filter((e) => e.isActive)
        const found = items.find((e) => e.id === saved) ?? items[0]
        if (found) setExerciseId(found.id)
      },
    },
  )

  const items = (exercises?.items ?? []).filter((e) => e.isActive)
  const selected = items.find((e) => e.id === exerciseId) ?? null

  const pick = (id: number) => {
    setExerciseId(id)
    localStorage.setItem('lastExerciseId', String(id))
  }

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-1">
        Записать подход
      </h1>
      <p className="text-sm text-neutral-600 mb-5">
        Каждый подход отдельно, со своим видео. В зачёт недели идёт лучший результат.
      </p>

      {android && release && (
        <Link
          to="/app"
          className="block mb-5 rounded-xl border border-primary-200 bg-primary-50 px-4 py-3 hover:bg-primary-50/70 transition"
        >
          <p className="text-sm font-medium text-primary-900">Есть приложение для Android</p>
          <p className="mt-0.5 text-xs text-primary-900">
            Видео сжимается телефоном за секунды и уходит в фоне — даже если свернуть приложение. Скачать →
          </p>
        </Link>
      )}

      {items.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-5">
          {items.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => pick(ex.id)}
              className={`h-9 px-3.5 text-sm font-medium rounded-lg border transition ${
                exerciseId === ex.id
                  ? 'bg-primary-600 text-white border-primary-600'
                  : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              {ex.name}
            </button>
          ))}
        </div>
      )}

      {isLoading && <p className="text-sm text-neutral-500 py-8 text-center">Загрузка…</p>}

      {!isLoading && items.length === 0 && (
        <p className="text-sm text-neutral-500 py-8 text-center">
          Упражнений пока нет — их заводит администратор.
        </p>
      )}

      {selected && <WorkoutDiary exerciseId={selected.id} exerciseName={selected.name} measurement={selected.measurement} />}

      {selected && (
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            to="/weekly"
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
          >
            Как идёт соревнование недели →
          </Link>
          <Link
            to="/stats"
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
          >
            Графики и статистика
          </Link>
          <Link
            to="/help"
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
          >
            Как это работает
          </Link>
        </div>
      )}
    </MainLayout>
  )
}
