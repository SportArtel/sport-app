import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { api } from '@/lib/api'
import type { TournamentListItem, PaginatedResponse } from '@/types'

/**
 * Архив турниров.
 *
 * Турниры больше не проводятся: соревнование теперь считается по неделям автоматически
 * (см. страницу «Неделя»). Но 16 завершённых турниров — это реальная история сообщества
 * с результатами и наградами, поэтому она остаётся доступной для просмотра.
 */
export default function TournamentsPage() {
  const { data } = useQuery<PaginatedResponse<TournamentListItem>>(
    ['tournaments', 'finished'],
    async () => (await api.get('/tournaments', { params: { limit: 100, status: 'finished' } })).data,
  )

  const items = (data?.items ?? [])
    .filter((t) => t.status === 'finished')
    .sort((a, b) => b.endAt.localeCompare(a.endAt))

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-1">
        Архив турниров
      </h1>
      <p className="text-sm text-neutral-600 mb-5">
        История соревнований до перехода на недельный зачёт. Новые соревнования идут
        на странице{' '}
        <Link to="/weekly" className="text-primary-600 hover:underline">Неделя</Link>{' '}
        и считаются автоматически.
      </p>

      {items.length === 0 && (
        <p className="text-sm text-neutral-500 text-center py-10">Завершённых турниров нет.</p>
      )}

      <div className="space-y-3">
        {items.map((t) => (
          <Link
            key={t.id}
            to={`/tournaments/${t.id}/finished`}
            className="block rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5 hover:border-neutral-300 transition"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-base font-semibold text-neutral-900">{t.title}</div>
                {t.description && <p className="mt-1 text-sm text-neutral-600">{t.description}</p>}
                <p className="mt-2 text-xs text-neutral-500">
                  {new Date(t.startAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
                  {' – '}
                  {new Date(t.endAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              </div>
              <span className="flex-shrink-0 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-600">
                Завершён
              </span>
            </div>
          </Link>
        ))}
      </div>
    </MainLayout>
  )
}
