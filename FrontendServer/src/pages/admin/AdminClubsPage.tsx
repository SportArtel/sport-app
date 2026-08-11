import { useState, useEffect, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import type { Club } from '@/types'

type Draft = {
  id?: number
  name: string
  description: string
  city: string
  logoUrl: string
  isOpen: boolean
  links: { label: string; url: string }[]
}

const empty: Draft = { name: '', description: '', city: '', logoUrl: '', isOpen: true, links: [] }

export default function AdminClubsPage() {
  const qc = useQueryClient()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [logo, setLogo] = useState<Blob | null>(null)
  const [logoName, setLogoName] = useState<string | null>(null)
  const logoRef = useRef<HTMLInputElement>(null)

  // Вставка картинки работает только пока открыта форма клуба: глобальный слушатель
  // подменял бы логотип от случайного Ctrl+V на любой странице админки.
  useEffect(() => {
    if (!draft) return
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))
      const blob = item?.getAsFile()
      if (!blob) return
      e.preventDefault()
      setLogo(blob)
      setLogoName(`вставлено из буфера, ${(blob.size / 1024).toFixed(0)} КБ`)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [draft])

  const { data } = useQuery<{ items: Club[] }>(
    ['admin-clubs'],
    async () => (await api.get('/admin/clubs')).data,
  )

  const save = useMutation(
    async (d: Draft) => {
      const body = {
        name: d.name, description: d.description || null, city: d.city || null,
        logoUrl: d.logoUrl || null, isOpen: d.isOpen,
        links: d.links.filter((l) => l.label.trim() && l.url.trim()),
      }
      // Логотип грузим после сохранения: имя файла привязано к id, а у нового клуба его ещё нет.
      const saved = d.id
        ? await api.patch(`/admin/clubs/${d.id}`, body)
        : await api.post('/admin/clubs', body)
      const clubId = d.id ?? saved.data?.id
      if (logo && clubId) {
        const form = new FormData()
        form.append('logo', logo, logo instanceof File ? logo.name : 'logo.png')
        await api.post(`/admin/clubs/${clubId}/logo`, form, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      }
      return saved
    },
    {
      onSuccess: () => {
        setDraft(null); setError(null); setLogo(null); setLogoName(null)
        qc.invalidateQueries(['admin-clubs'])
      },
      onError: (e: any) => setError(e.response?.data?.detail ?? 'Не удалось сохранить клуб'),
    },
  )

  const remove = useMutation(
    async (id: number) => api.delete(`/admin/clubs/${id}`),
    { onSuccess: () => qc.invalidateQueries(['admin-clubs']) },
  )

  const items = data?.items ?? []
  const setField = (k: keyof Draft, v: unknown) => setDraft((d) => (d ? { ...d, [k]: v } : d))

  return (
    <div>
      <div className="flex items-start justify-between gap-4 mb-2">
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Клубы</h1>
        <button
          type="button"
          onClick={() => { setDraft(draft ? null : { ...empty }); setError(null) }}
          className="h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition flex-shrink-0"
        >
          {draft ? 'Отмена' : 'Новый клуб'}
        </button>
      </div>
      <p className="text-sm text-neutral-600 mb-6">
        Клуб — постоянная компания: участник вступает один раз и выступает за него во всех
        упражнениях. Смена клуба у участника действует со следующей недели.
      </p>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 mb-4 text-sm text-red-700">{error}</div>}

      {draft && (
        <form
          onSubmit={(e) => { e.preventDefault(); save.mutate(draft) }}
          className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5 mb-6 space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Название</label>
              <input value={draft.name} onChange={(e) => setField('name', e.target.value)}
                     className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Город</label>
              <input value={draft.city} onChange={(e) => setField('city', e.target.value)}
                     className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm" />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Описание</label>
              <textarea value={draft.description} rows={2}
                        onChange={(e) => setField('description', e.target.value)}
                        className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Логотип</label>
              <div className="flex flex-wrap items-center gap-3">
                {(logo || draft.logoUrl) && (
                  <img
                    src={logo ? URL.createObjectURL(logo) : draft.logoUrl}
                    alt="" className="h-12 w-12 rounded-lg object-cover border border-neutral-200"
                  />
                )}
                <button type="button" onClick={() => logoRef.current?.click()}
                        className="h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition">
                  Выбрать файл
                </button>
                <span className="text-xs text-neutral-500">
                  {logoName ?? 'или вставьте картинку из буфера — Ctrl+V'}
                </span>
                <input ref={logoRef} type="file" accept="image/*" className="hidden"
                       onChange={(e) => {
                         const f = e.target.files?.[0]
                         if (f) { setLogo(f); setLogoName(`${f.name}, ${(f.size / 1024).toFixed(0)} КБ`) }
                       }} />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-neutral-900">Ссылки на ресурсы клуба</label>
            {draft.links.map((l, i) => (
              <div key={i} className="flex gap-2">
                <input value={l.label} placeholder="Телеграм-чат"
                       onChange={(e) => setField('links', draft.links.map((x, j) => j === i ? { ...x, label: e.target.value } : x))}
                       className="h-10 w-40 rounded-lg border border-neutral-200 px-3 text-sm" />
                <input value={l.url} placeholder="https://t.me/…"
                       onChange={(e) => setField('links', draft.links.map((x, j) => j === i ? { ...x, url: e.target.value } : x))}
                       className="h-10 flex-1 rounded-lg border border-neutral-200 px-3 text-sm" />
                <button type="button" onClick={() => setField('links', draft.links.filter((_, j) => j !== i))}
                        className="h-10 px-3 text-sm text-red-600 hover:bg-red-50 rounded-lg transition">×</button>
              </div>
            ))}
            <button type="button" onClick={() => setField('links', [...draft.links, { label: '', url: '' }])}
                    className="text-sm text-primary-600 hover:underline">+ добавить ссылку</button>
            <p className="text-xs text-neutral-500">Принимаются только адреса, начинающиеся с http:// или https://</p>
          </div>

          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" checked={draft.isOpen} onChange={(e) => setField('isOpen', e.target.checked)} />
            Открыт для вступления
          </label>

          <button type="submit" disabled={save.isLoading}
                  className="h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-50">
            {draft.id ? 'Сохранить' : 'Создать клуб'}
          </button>
        </form>
      )}

      {items.length === 0 && !draft && (
        <p className="text-sm text-neutral-500 text-center py-8">Клубов пока нет</p>
      )}

      <div className="space-y-3">
        {items.map((c) => (
          <div key={c.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-neutral-900">{c.name}</span>
                  {!c.isOpen && (
                    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs bg-neutral-100 text-neutral-600">
                      закрыт
                    </span>
                  )}
                </div>
                {c.city && <p className="text-xs text-neutral-500 mt-0.5">{c.city}</p>}
                {c.description && <p className="text-sm text-neutral-600 mt-1">{c.description}</p>}
                <p className="text-xs text-neutral-500 mt-1.5">
                  участников: {c.members} · ссылок: {c.links.length}
                </p>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <button type="button"
                        onClick={() => setDraft({
                          id: c.id, name: c.name, description: c.description ?? '', city: c.city ?? '',
                          logoUrl: c.logoUrl ?? '', isOpen: c.isOpen, links: c.links,
                        })}
                        className="h-9 px-3 text-sm rounded-lg border border-neutral-200 hover:bg-neutral-50 transition">
                  Изменить
                </button>
                <button type="button"
                        onClick={() => { if (confirm(`Удалить клуб «${c.name}»? Участники станут без клуба.`)) remove.mutate(c.id) }}
                        className="h-9 px-3 text-sm rounded-lg text-red-600 hover:bg-red-50 transition">
                  Удалить
                </button>
              </div>
            </div>

            <SubclubEditor club={c} />
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Части клуба.
 *
 * Заводит их администратор, а не участники: название части — то, за что болеют, и право
 * менять его у каждого означало бы состав, который переименовывается каждую неделю.
 *
 * Больше двух частей не даём: смысл деления — соперник, а не рассыпанный на кусочки состав.
 */
function SubclubEditor({ club }: { club: Club }) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const invalidate = () => {
    qc.invalidateQueries(['admin-clubs'])
    qc.invalidateQueries(['clubs'])
    qc.invalidateQueries(['club-members'])
  }

  const add = useMutation(
    async () => api.post(`/admin/clubs/${club.id}/subclubs`, { name: name.trim() }),
    {
      onSuccess: () => { setName(''); setError(null); invalidate() },
      onError: (e: any) => setError(e.response?.data?.detail ?? 'Не удалось создать часть'),
    },
  )

  const remove = useMutation(
    async (id: number) => api.delete(`/admin/subclubs/${id}`),
    { onSuccess: invalidate },
  )

  const parts = club.subclubs ?? []

  return (
    <div className="mt-3 border-t border-neutral-100 pt-3">
      <p className="text-xs font-medium text-neutral-700">Части клуба</p>
      <p className="mt-0.5 text-xs text-neutral-500">
        Клуб делится надвое и соревнуется сам с собой. Участник выбирает часть у себя на
        странице клубов, выбор вступает в силу со следующей недели.
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {parts.map((s) => (
          <span key={s.id} className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2 py-1 text-xs">
            {s.name}
            <button type="button"
                    onClick={() => {
                      if (confirm(`Распустить часть «${s.name}»? Участники останутся в клубе, но вне частей.`)) {
                        remove.mutate(s.id)
                      }
                    }}
                    className="text-red-600 hover:underline">
              распустить
            </button>
          </span>
        ))}
        {parts.length === 0 && <span className="text-xs text-neutral-400">клуб не поделён</span>}
      </div>

      {parts.length < 2 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={64}
                 placeholder="Название части"
                 className="h-8 w-52 rounded-lg border border-neutral-200 px-2 text-xs" />
          <button type="button" onClick={() => add.mutate()}
                  disabled={!name.trim() || add.isLoading}
                  className="h-8 px-3 text-xs font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-40">
            Добавить
          </button>
        </div>
      )}

      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
    </div>
  )
}
