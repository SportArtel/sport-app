import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import type { AdminDashboardStats, AdminActivityItem } from '@/types'

export default function AdminDashboardPage() {
  const { data: stats } = useQuery<AdminDashboardStats>(['admin-dashboard-stats'], async () => {
    const res = await api.get('/admin/dashboard/stats')
    return res.data
  })

  const { data: activity } = useQuery<{ items: AdminActivityItem[] }>(['admin-dashboard-activity'], async () => {
    const res = await api.get('/admin/dashboard/activity', { params: { days: 14 } })
    return res.data
  })

  const maxCount = activity?.items.reduce((max: number, i: AdminActivityItem) => Math.max(max, i.count), 0) || 1

  return (
    <>
      <header className="h-16 border-b border-neutral-200 bg-white flex items-center justify-between px-6">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Дашборд</h1>
        <Link to="/tournaments" className="inline-flex items-center gap-2 h-9 px-3 rounded-lg text-sm font-medium text-neutral-700 hover:bg-neutral-100 transition">
          <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" />
          </svg>
          На сайт
        </Link>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4">
            <p className="text-xs text-neutral-500">Участников всего</p>
            <p className="text-2xl font-semibold text-neutral-900 mt-1">{stats?.totalUsers ?? '...'}</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4">
            <p className="text-xs text-neutral-500">Новые за 7 дней</p>
            <p className="text-2xl font-semibold text-neutral-900 mt-1">{stats?.newUsersLast7Days ?? '...'}</p>
            <p className="text-xs text-neutral-500 mt-1">Регистрации</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4">
            <p className="text-xs text-neutral-500">На модерации</p>
            <p className="text-2xl font-semibold text-red-600 mt-1">{stats?.pendingReportsCount ?? '...'}</p>
            <p className="text-xs text-neutral-500 mt-1">Жалобы на рассмотрении</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4">
            <p className="text-xs text-neutral-500">Рост за 7 дней</p>
            <p className="text-2xl font-semibold text-emerald-600 mt-1">
              +{stats?.newUsersLast7Days ?? '...'}
            </p>
            <p className="text-xs text-emerald-600 mt-1">новых участников</p>
          </div>
        </div>

        {/* Activity chart */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5">
          <h2 className="text-base font-semibold text-neutral-900">Активность (отправки результатов по дням)</h2>
          <p className="text-sm text-neutral-500 mt-1">Последние 14 дней</p>
          <div className="mt-4 h-48 rounded-lg bg-neutral-50 border border-dashed border-neutral-300 flex items-end justify-center gap-2 px-4 pb-4">
            {activity?.items.map((item) => (
              <div
                key={item.date}
                className="w-8 bg-primary-500 rounded-t transition-all"
                style={{ height: `${Math.max((item.count / maxCount) * 100, 4)}%` }}
                title={`${item.date}: ${item.count}`}
              />
            ))}
            {!activity && <p className="text-sm text-neutral-400 self-center">Загрузка...</p>}
          </div>
        </div>

        {/* Quick actions */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5">
          <h2 className="text-base font-semibold text-neutral-900 mb-4">Быстрые действия</h2>
          <div className="flex flex-wrap gap-3">
            <Link to="/admin/tournaments/new" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition">
              <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              Создать турнир
            </Link>
            <Link to="/admin/exercises" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-neutral-200 bg-white text-neutral-900 text-sm font-medium hover:bg-neutral-50 transition">
              <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              Добавить упражнение
            </Link>
            <Link to="/admin/moderation" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-neutral-200 bg-white text-neutral-900 text-sm font-medium hover:bg-neutral-50 transition">
              <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
              </svg>
              Открыть модерацию результатов
            </Link>
          </div>
        </div>
      </div>
    </>
  )
}
