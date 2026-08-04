import { useState } from 'react'
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import type { AdminUserItem, PaginatedResponse } from '@/types'

const statusMap: Record<string, { label: string; classes: string }> = {
  active:  { label: 'Активен',      classes: 'bg-emerald-100 text-emerald-700' },
  banned:  { label: 'Заблокирован', classes: 'bg-red-100 text-red-700' },
  deleted: { label: 'Удалён',       classes: 'bg-neutral-100 text-neutral-700' },
}

const roleMap: Record<string, { label: string; classes: string }> = {
  user:      { label: 'User',      classes: 'bg-neutral-100 text-neutral-700' },
  admin:     { label: 'Admin',     classes: 'bg-amber-100 text-amber-700' },
  superuser: { label: 'Superuser', classes: 'bg-purple-100 text-purple-700' },
}

function getInitials(name: string | null): string {
  if (!name) return '??'
  return name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
}

export default function AdminUsersPage() {
  const [status, setStatus] = useState('')
  const [role, setRole] = useState('')
  const [search, setSearch] = useState('')

  const { data, isLoading } = useQuery<PaginatedResponse<AdminUserItem>>(
    ['admin-users', status, role, search],
    async () => {
      const params: Record<string, string> = { limit: '100' }
      if (status) params.status = status
      if (role) params.role = role
      if (search) params.q = search
      const res = await api.get('/admin/users', { params })
      return res.data
    },
  )

  const resetFilters = () => { setStatus(''); setRole(''); setSearch('') }

  return (
    <>
      <header className="h-16 border-b border-neutral-200 bg-white flex items-center justify-between px-6">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Участники</h1>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Filters */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Поиск</label>
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Имя..." className="h-10 w-48 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Статус</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 w-40 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900">
                <option value="">Все</option>
                <option value="active">Активен</option>
                <option value="banned">Заблокирован</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Роль</label>
              <select value={role} onChange={(e) => setRole(e.target.value)} className="h-10 w-40 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900">
                <option value="">Все роли</option>
                <option value="user">User</option>
                <option value="admin">Admin</option>
                <option value="superuser">Superuser</option>
              </select>
            </div>
            <button onClick={resetFilters} className="h-10 px-4 rounded-lg bg-transparent text-neutral-700 text-sm font-medium hover:bg-neutral-100 transition">Сбросить</button>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50">
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">ID</th>
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Участник</th>
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Рейтинг</th>
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Статус</th>
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Роль</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {isLoading && (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-neutral-500">Загрузка...</td></tr>
                )}
                {data?.items.map((u) => {
                  const st = statusMap[u.status] || { label: u.status, classes: 'bg-neutral-100 text-neutral-700' }
                  const rl = roleMap[u.role] || { label: u.role, classes: 'bg-neutral-100 text-neutral-700' }
                  return (
                    <tr key={u.id} className="hover:bg-neutral-50 transition cursor-pointer">
                      <td className="px-4 py-3 text-neutral-500">#{u.id}</td>
                      <td className="px-4 py-3">
                        <Link to={`/admin/users/${u.id}`} className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-full bg-neutral-200 overflow-hidden flex items-center justify-center text-xs font-medium text-neutral-600 flex-shrink-0">
                            {u.avatarUrl
                              ? <img src={u.avatarUrl} alt="" className="h-full w-full object-cover" />
                              : getInitials(u.displayName)}
                          </div>
                          <span className="font-medium text-neutral-900 hover:text-primary-600 transition">{u.displayName}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-neutral-700">{u.rating ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${st.classes}`}>{st.label}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${rl.classes}`}>{rl.label}</span>
                      </td>
                    </tr>
                  )
                })}
                {data && data.items.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-neutral-500">Пользователей не найдено</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  )
}
