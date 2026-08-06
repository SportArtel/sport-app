import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import type { ClubRequest } from '@/types'

/**
 * Заявка на открытие клуба.
 *
 * Заявитель заполняет те же поля, что есть у клуба: при одобрении клуб создаётся из них
 * как есть, администратору не приходится переписывать всё руками. Дальше клуб правится
 * обычной формой в админке.
 */

const STATUS: Record<ClubRequest['status'], { label: string; cls: string }> = {
  pending:  { label: 'на рассмотрении', cls: 'bg-amber-100 text-amber-800' },
  approved: { label: 'одобрена',        cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'отклонена',       cls: 'bg-neutral-100 text-neutral-600' },
}

export default function ClubRequestForm() {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', description: '', city: '' })
  const [links, setLinks] = useState<{ label: string; url: string }[]>([])

  const { data } = useQuery<{ items: ClubRequest[] }>(
    ['club-requests-my'],
    async () => (await api.get('/club-requests/my')).data,
  )

  const send = useMutation(
    async () => api.post('/club-requests', {
      name: form.name.trim(),
      description: form.description.trim() || null,
      city: form.city.trim() || null,
      links: links.filter((l) => l.label.trim() && l.url.trim()),
    }),
    {
      onSuccess: () => {
        setOpen(false); setError(null)
        setForm({ name: '', description: '', city: '' }); setLinks([])
        qc.invalidateQueries(['club-requests-my'])
      },
      onError: (e: any) => setError(e.response?.data?.detail ?? 'Не удалось отправить заявку'),
    },
  )

  const mine = data?.items ?? []
  const pending = mine.find((r) => r.status === 'pending')

  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5 mb-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-neutral-900">Нет подходящего клуба?</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Подайте заявку — администратор рассмотрит её и откроет клуб.
          </p>
        </div>
        {!pending && (
          <button type="button" onClick={() => { setOpen((v) => !v); setError(null) }}
                  className="h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition flex-shrink-0">
            {open ? 'Отмена' : 'Подать заявку'}
          </button>
        )}
      </div>

      {mine.length > 0 && (
        <ul className="mt-3 space-y-2">
          {mine.map((r) => (
            <li key={r.id} className="rounded-lg border border-neutral-200 px-3 py-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium text-neutral-900">{r.name}</span>
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status].cls}`}>
                  {STATUS[r.status].label}
                </span>
              </div>
              {r.reviewNote && <p className="mt-1 text-xs text-neutral-600">Ответ администратора: {r.reviewNote}</p>}
            </li>
          ))}
        </ul>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {open && !pending && (
        <form onSubmit={(e) => { e.preventDefault(); send.mutate() }} className="mt-4 space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-neutral-700">Название *</label>
              <input value={form.name} maxLength={64}
                     onChange={(e) => setForm({ ...form, name: e.target.value })}
                     className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm" />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-neutral-700">Город</label>
              <input value={form.city} maxLength={128}
                     onChange={(e) => setForm({ ...form, city: e.target.value })}
                     className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm" />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-neutral-700">Описание</label>
            <textarea value={form.description} rows={2}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm" />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-neutral-700">Ссылки на ресурсы клуба</label>
            {links.map((l, i) => (
              <div key={i} className="flex gap-2">
                <input value={l.label} placeholder="Телеграм-чат"
                       onChange={(e) => setLinks(links.map((x, j) => j === i ? { ...x, label: e.target.value } : x))}
                       className="h-10 w-36 rounded-lg border border-neutral-200 px-3 text-sm" />
                <input value={l.url} placeholder="https://t.me/…"
                       onChange={(e) => setLinks(links.map((x, j) => j === i ? { ...x, url: e.target.value } : x))}
                       className="h-10 flex-1 min-w-0 rounded-lg border border-neutral-200 px-3 text-sm" />
                <button type="button" onClick={() => setLinks(links.filter((_, j) => j !== i))}
                        className="h-10 px-3 text-sm text-red-600 hover:bg-red-50 rounded-lg transition">×</button>
              </div>
            ))}
            <button type="button" onClick={() => setLinks([...links, { label: '', url: '' }])}
                    className="text-sm text-primary-600 hover:underline">+ добавить ссылку</button>
          </div>

          <p className="text-xs text-neutral-500">
            Логотип загрузит администратор при одобрении — или вы попросите его позже.
          </p>

          <button type="submit" disabled={!form.name.trim() || send.isLoading}
                  className="h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-50">
            {send.isLoading ? 'Отправляю…' : 'Отправить заявку'}
          </button>
        </form>
      )}
    </div>
  )
}
