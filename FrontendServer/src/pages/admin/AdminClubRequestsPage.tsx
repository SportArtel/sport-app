import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import type { ClubRequest } from '@/types'

/**
 * Разбор заявок на открытие клуба.
 *
 * Одобрение создаёт клуб прямо из полей заявки — переписывать их руками не нужно.
 * Дальше клуб правится обычной формой в разделе «Клубы»: заявка после решения не
 * редактируется и остаётся историей того, что было заявлено и как решили.
 */

const STATUS: Record<ClubRequest['status'], { label: string; cls: string }> = {
  pending:  { label: 'ждёт решения', cls: 'bg-amber-100 text-amber-800' },
  approved: { label: 'одобрена',     cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'отклонена',    cls: 'bg-neutral-100 text-neutral-600' },
}

export default function AdminClubRequestsPage() {
  const qc = useQueryClient()
  const [filter, setFilter] = useState<'pending' | 'all'>('pending')
  const [note, setNote] = useState<Record<number, string>>({})
  const [error, setError] = useState<string | null>(null)

  const { data } = useQuery<{ items: ClubRequest[] }>(
    ['admin-club-requests', filter],
    async () => (await api.get('/admin/club-requests', {
      params: filter === 'pending' ? { status: 'pending' } : {},
    })).data,
  )

  const decide = useMutation(
    async ({ id, action }: { id: number; action: 'approve' | 'reject' }) =>
      api.post(`/admin/club-requests/${id}/${action}`, { note: note[id]?.trim() || undefined }),
    {
      onSuccess: () => {
        setError(null)
        qc.invalidateQueries(['admin-club-requests'])
        qc.invalidateQueries(['admin-clubs'])
      },
      onError: (e: any) => setError(e.response?.data?.detail ?? 'Не удалось применить решение'),
    },
  )

  const items = data?.items ?? []

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 mb-2">Заявки на клубы</h1>
      <p className="text-sm text-neutral-600 mb-4">
        При одобрении клуб создаётся из полей заявки, а заявитель вступает в него со следующей
        недели. Логотип и остальное потом правится в разделе «Клубы».
      </p>

      <div className="flex gap-2 mb-4">
        {([['pending', 'Ждут решения'], ['all', 'Все']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setFilter(id)}
                  className={`h-9 px-3.5 text-sm font-medium rounded-lg border transition ${
                    filter === id ? 'bg-primary-600 text-white border-primary-600'
                                  : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'}`}>
            {label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 mb-4 text-sm text-red-700">{error}</div>}

      {items.length === 0 && (
        <p className="text-sm text-neutral-500 text-center py-8">
          {filter === 'pending' ? 'Нерассмотренных заявок нет' : 'Заявок пока нет'}
        </p>
      )}

      <div className="space-y-3">
        {items.map((r) => (
          <div key={r.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-base font-semibold text-neutral-900">{r.name}</span>
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status].cls}`}>
                    {STATUS[r.status].label}
                  </span>
                </div>
                <p className="text-xs text-neutral-500 mt-0.5">
                  от {r.user?.displayName ?? '—'} · {new Date(r.createdAt).toLocaleDateString('ru-RU')}
                  {r.city && ` · ${r.city}`}
                </p>
                {r.description && <p className="text-sm text-neutral-600 mt-1.5">{r.description}</p>}
                {r.links.length > 0 && (
                  <ul className="mt-1.5 text-sm space-y-0.5">
                    {r.links.map((l, i) => (
                      <li key={i}>
                        <span className="text-neutral-500">{l.label}: </span>
                        <a href={l.url} target="_blank" rel="noopener noreferrer"
                           className="text-primary-600 hover:underline break-all">{l.url}</a>
                      </li>
                    ))}
                  </ul>
                )}
                {r.reviewNote && (
                  <p className="mt-2 text-xs text-neutral-500">Решение: {r.reviewNote}</p>
                )}
              </div>
            </div>

            {r.status === 'pending' && (
              <div className="mt-3 pt-3 border-t border-neutral-100 space-y-2">
                <input
                  value={note[r.id] ?? ''}
                  onChange={(e) => setNote({ ...note, [r.id]: e.target.value })}
                  placeholder="Комментарий (обязателен при отказе)"
                  className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm"
                />
                <div className="flex gap-2">
                  <button type="button" disabled={decide.isLoading}
                          onClick={() => decide.mutate({ id: r.id, action: 'approve' })}
                          className="h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-50">
                    Одобрить и создать клуб
                  </button>
                  <button type="button" disabled={decide.isLoading}
                          onClick={() => decide.mutate({ id: r.id, action: 'reject' })}
                          className="h-10 px-4 text-sm font-medium rounded-lg bg-white text-red-600 border border-neutral-200 hover:bg-red-50 transition disabled:opacity-50">
                    Отклонить
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
