import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { api } from '@/lib/api'
import type { TournamentListItem, PaginatedResponse } from '@/types'

type Tab = 'upcoming' | 'active' | 'finished'

const STATUS_UPCOMING = ['upcoming']
const STATUS_ACTIVE = ['active']
const STATUS_FINISHED = ['finished']

function useAllTournaments() {
  return useQuery<PaginatedResponse<TournamentListItem>>(
    ['tournaments', 'all'],
    async () => {
      const res = await api.get('/tournaments', { params: { limit: 100 } })
      return res.data
    },
    { keepPreviousData: true },
  )
}


/**
 * Инструкция с разобранным примером. Механику распределения и подсчёта иначе пришлось бы
 * каждый раз объяснять в чате, поэтому она описана там же, где человек ждёт следующий турнир.
 */
function HowItWorks() {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
      <h2 className="text-base font-semibold text-neutral-900">Записываться заранее не нужно</h2>
      <p className="mt-1.5 text-sm text-neutral-600">
        Раньше в команду надо было записаться до начала турнира, и кто не успел — пропускал неделю.
        Теперь этого шага нет: когда турнир начнётся, просто отправьте результат с видео.
        Команду выберет система в тот же момент.
      </p>

      <h3 className="mt-4 text-sm font-semibold text-neutral-900">Как вас определяют в команду</h3>
      <p className="mt-1 text-sm text-neutral-600">
        У каждого есть <span className="font-medium">уровень</span> — среднее его последних пяти
        результатов. Система складывает уровни тех, кто уже сдал, и отправляет вас в ту команду,
        где сумма меньше. Так составы получаются равными по силе.
      </p>
      <div className="mt-2 rounded-lg bg-neutral-50 border border-neutral-200 p-3 text-sm text-neutral-700 space-y-1">
        <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">Пример</p>
        <p>В синей команде уже сдали двое с уровнями 30.40 и 16.00 — сумма 46.40.</p>
        <p>В красной — двое с уровнями 25.33 и 19.00 — сумма 44.33.</p>
        <p className="font-medium text-neutral-900">
          Вы отправляете результат → у красных сумма меньше → вы в красной команде.
        </p>
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        Выбрать команду или перейти в другую нельзя — именно поэтому никто не может перебежать
        к тем, кто выигрывает.
      </p>

      <h3 className="mt-4 text-sm font-semibold text-neutral-900">Как считается победа</h3>
      <p className="mt-1 text-sm text-neutral-600">
        Побеждает не команда с большей суммой повторений, а та, что сильнее превзошла свой
        обычный уровень. Ваш вклад — это результат минус ваш уровень.
      </p>
      <div className="mt-2 rounded-lg bg-neutral-50 border border-neutral-200 p-3 overflow-x-auto">
        <table className="w-full text-sm min-w-[22rem]">
          <thead>
            <tr className="text-xs text-neutral-500">
              <th className="text-left font-medium pb-1.5">Участник</th>
              <th className="text-right font-medium pb-1.5">Сделал</th>
              <th className="text-right font-medium pb-1.5">Уровень</th>
              <th className="text-right font-medium pb-1.5">Вклад</th>
            </tr>
          </thead>
          <tbody className="text-neutral-700">
            <tr><td className="py-0.5 text-blue-700">Синий 1</td><td className="text-right tabular-nums">31</td><td className="text-right tabular-nums">30.40</td><td className="text-right tabular-nums">+0.60</td></tr>
            <tr><td className="py-0.5 text-blue-700">Синий 2</td><td className="text-right tabular-nums">17</td><td className="text-right tabular-nums">16.00</td><td className="text-right tabular-nums">+1.00</td></tr>
            <tr className="border-t border-neutral-200 font-medium text-blue-700">
              <td className="py-1">Синие</td><td className="text-right tabular-nums">48</td><td /><td className="text-right tabular-nums">+1.60</td>
            </tr>
            <tr><td className="py-0.5 pt-2 text-red-700">Красный 1</td><td className="text-right tabular-nums pt-2">26</td><td className="text-right tabular-nums pt-2">25.33</td><td className="text-right tabular-nums pt-2">+0.67</td></tr>
            <tr><td className="py-0.5 text-red-700">Красный 2</td><td className="text-right tabular-nums">19</td><td className="text-right tabular-nums">19.00</td><td className="text-right tabular-nums">+0.00</td></tr>
            <tr><td className="py-0.5 text-red-700">Красный 3</td><td className="text-right tabular-nums">16</td><td className="text-right tabular-nums">15.40</td><td className="text-right tabular-nums">+0.60</td></tr>
            <tr className="border-t border-neutral-200 font-medium text-red-700">
              <td className="py-1">Красные</td><td className="text-right tabular-nums">61</td><td /><td className="text-right tabular-nums">+1.27</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-neutral-600">
        Красные сделали на 13 повторений больше, но <span className="font-medium">выигрывают синие</span>:
        они превзошли себя на 1.60, а красные на 1.27. Считается до сотых — доля повторения
        решает исход.
      </p>

      <h3 className="mt-4 text-sm font-semibold text-neutral-900">Можно улучшить результат</h3>
      <p className="mt-1 text-sm text-neutral-600">
        Пока турнир идёт, результат разрешено пересдавать — отправьте новое, большее число
        с новым видео. Засчитается лучшая попытка. В меньшую сторону поменять нельзя.
      </p>

      <h3 className="mt-4 text-sm font-semibold text-neutral-900">Если вы только начали</h3>
      <p className="mt-1 text-sm text-neutral-600">
        Первые три турнира ваш уровень ещё определяется. Вы полноценно участвуете, попадаете
        в команду и боретесь за медали по количеству повторений, но на командный счёт пока
        не влияете — иначе было бы нечестно, ведь ваш обычный результат системе ещё неизвестен.
      </p>
      <p className="mt-2 text-xs text-neutral-500">
        Разбор с реальными числами каждого турнира — на его странице, в блоке «Как считается счёт».
      </p>
    </div>
  )
}

function UpcomingCard({ t }: { t: TournamentListItem }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <Link
            to={`/tournaments/${t.id}/upcoming`}
            className="block text-base sm:text-lg font-semibold text-neutral-900 hover:text-primary-600 transition"
          >
            {t.title}
          </Link>
          <p className="mt-1 text-sm text-neutral-600">{t.description}</p>
          <p className="mt-2 text-xs text-neutral-500">
            Начало: {new Date(t.startAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
        <span className="flex-shrink-0 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-700">
          Скоро
        </span>
      </div>

      <div className="mt-4 rounded-lg bg-neutral-50 border border-neutral-200 px-3 py-2.5">
        <p className="text-xs text-neutral-600">
          Записываться не нужно. Когда турнир начнётся, просто отправьте результат — команда
          подберётся автоматически, чтобы составы получились равными по силе.
        </p>
      </div>
    </div>
  )
}


export default function TournamentsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('upcoming')

  const { data: allData } = useAllTournaments()
  const allItems = allData?.items ?? []

  const upcomingItems = allItems.filter((t) => STATUS_UPCOMING.includes(t.status))
  const activeItems = allItems.filter((t) => STATUS_ACTIVE.includes(t.status))
  const finishedItems = allItems.filter((t) => STATUS_FINISHED.includes(t.status))

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'upcoming', label: 'Предстоящие' },
    { id: 'active', label: 'Активные', badge: activeItems.length || undefined },
    { id: 'finished', label: 'Завершённые' },
  ]

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-6">
        Турниры
      </h1>

      <div className="flex border-b border-neutral-200 mb-6 gap-0">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 sm:px-6 pb-3 pt-1 text-sm font-medium border-b-2 transition ${
              activeTab === tab.id
                ? 'border-primary-600 text-primary-600'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            {tab.label}
            {tab.badge ? (
              <span className="ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700">
                {tab.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* Предстоящие */}
      {activeTab === 'upcoming' && (
        <div className="space-y-3 sm:space-y-4">
          {/* Объяснение живёт на вкладке, а не в карточке: запись отменена во всей системе,
              и увидеть это надо в том числе когда предстоящих турниров ещё нет. */}
          <HowItWorks />
          {upcomingItems.length === 0 && (
            <p className="text-sm text-neutral-500 text-center py-8">Нет предстоящих турниров</p>
          )}
          {upcomingItems.map((t) => (
            <UpcomingCard key={t.id} t={t} />
          ))}
        </div>
      )}

      {/* Активные */}
      {activeTab === 'active' && (
        <div className="space-y-3 sm:space-y-4">
          {activeItems.length === 0 && (
            <p className="text-sm text-neutral-500 text-center py-8">Нет активных турниров</p>
          )}
          {activeItems.map((t) => {
            const now = new Date()
            const end = new Date(t.endAt)
            const diffMs = end.getTime() - now.getTime()
            const diffH = Math.floor(diffMs / 3600000)
            const diffD = Math.floor(diffH / 24)
            const timeLeft = diffMs <= 0
              ? 'Завершается'
              : diffD > 0
              ? `${diffD} дн. ${diffH % 24} ч.`
              : `${diffH} ч. ${Math.floor((diffMs % 3600000) / 60000)} мин.`

            return (
              <div key={t.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-emerald-100 text-emerald-700">
                    <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
                    Идёт сейчас
                  </span>
                  <span className="text-xs text-neutral-500">До конца: {timeLeft}</span>
                </div>
                <Link
                  to={`/tournaments/${t.id}/active`}
                  className="text-base sm:text-lg font-semibold text-neutral-900 hover:text-primary-600 transition"
                >
                  {t.title}
                </Link>
                <p className="mt-1 text-sm text-neutral-600">{t.description}</p>
                <div className="mt-3">
                  <Link
                    to={`/tournaments/${t.id}/active`}
                    className="inline-flex items-center justify-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition"
                  >
                    Перейти к турниру
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Завершённые */}
      {activeTab === 'finished' && (
        <div className="space-y-3 sm:space-y-4">
          {finishedItems.length === 0 && (
            <p className="text-sm text-neutral-500 text-center py-8">Нет завершённых турниров</p>
          )}
          {finishedItems.map((t) => (
            <div key={t.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-700">
                  Завершён
                </span>
              </div>
              <Link
                to={`/tournaments/${t.id}/finished`}
                className="text-base sm:text-lg font-semibold text-neutral-900 hover:text-primary-600 transition"
              >
                {t.title}
              </Link>
              <p className="mt-1 text-sm text-neutral-600">{t.description}</p>
              <div className="mt-3">
                <Link
                  to={`/tournaments/${t.id}/finished`}
                  className="inline-flex items-center justify-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
                >
                  Посмотреть результаты
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </MainLayout>
  )
}
