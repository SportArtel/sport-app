import { useState, useRef, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import type { AdminUserDetail, AdminUserParticipation, AdminUserResult, AdminUserAchievement, PaginatedResponse } from '@/types'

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

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' })
}

const PROVIDER_LABELS: Record<string, string> = { google: 'Google', telegram: 'Telegram' }

/**
 * Ник в Telegram за участника.
 *
 * Вошедшим через Telegram ник приходит сам, а вошедшие через Google в профиль заглядывают
 * редко — и их видео выходили бы в канал под одним именем, хотя администратор знает каждого
 * по группе. Проверку формата делает сервер: страница только для администраторов, и
 * повторять правило ещё и здесь незачем.
 */
function TelegramNickField({ userId, current, providers }: { userId: string; current: string | null; providers: string[] }) {
  const queryClient = useQueryClient()
  const [value, setValue] = useState(current ? `@${current}` : '')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { setValue(current ? `@${current}` : '') }, [current])

  const save = useMutation(
    async () => { await api.patch(`/admin/users/${userId}/telegram`, { telegramUsername: value }) },
    {
      onSuccess: () => { setError(null); queryClient.invalidateQueries(['admin-user', userId]) },
      onError: (e: any) => setError(e?.response?.data?.detail ?? 'Не удалось сохранить ник'),
    },
  )
  const unchanged = value.trim().replace(/^@/, '') === (current ?? '')
  const via = providers.map((p) => PROVIDER_LABELS[p] ?? p).join(', ') || 'нет данных'

  return (
    <div className="mt-4">
      <p className="text-xs text-neutral-500">Ник в Telegram · вход через {via}</p>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate() }} className="mt-1 flex flex-wrap items-center gap-2">
        <input
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(null) }}
          placeholder="@nickname"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="h-9 w-56 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
        />
        <button type="submit" disabled={unchanged || save.isLoading}
                className="inline-flex items-center h-9 px-3 rounded-lg border border-neutral-200 bg-white text-neutral-900 text-sm font-medium hover:bg-neutral-50 transition disabled:opacity-50">
          {save.isLoading ? 'Сохраняю…' : 'Сохранить'}
        </button>
      </form>
      <p className={`mt-1 text-xs ${error ? 'text-red-600' : 'text-neutral-500'}`}>
        {error ?? 'Им подписываются видео участника в телеграм-канале. Пустое поле — без ника.'}
      </p>
    </div>
  )
}

export default function AdminUserDetailPage() {
  const { userId } = useParams<{ userId: string }>()
  const queryClient = useQueryClient()
  const [showBanModal, setShowBanModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [banReason, setBanReason] = useState('')
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const { data: user } = useQuery<AdminUserDetail>(['admin-user', userId], async () => {
    const res = await api.get(`/admin/users/${userId}`)
    return res.data
  })

  const { data: participations } = useQuery<PaginatedResponse<AdminUserParticipation>>(
    ['admin-user-participations', userId],
    async () => {
      const res = await api.get(`/admin/users/${userId}/participations`, { params: { limit: 100 } })
      return res.data
    },
    { enabled: !!user },
  )

  const { data: results } = useQuery<PaginatedResponse<AdminUserResult>>(
    ['admin-user-results', userId],
    async () => {
      const res = await api.get(`/admin/users/${userId}/results`, { params: { limit: 100 } })
      return res.data
    },
    { enabled: !!user },
  )

  const { data: achievements } = useQuery<PaginatedResponse<AdminUserAchievement>>(
    ['admin-user-achievements', userId],
    async () => {
      const res = await api.get(`/admin/users/${userId}/achievements`, { params: { limit: 100 } })
      return res.data
    },
    { enabled: !!user },
  )

  const banMut = useMutation(
    async () => { await api.post(`/admin/users/${userId}/ban`, { reason: banReason }) },
    { onSuccess: () => { queryClient.invalidateQueries(['admin-user', userId]); setShowBanModal(false); setBanReason('') } },
  )

  const unbanMut = useMutation(
    async () => { await api.post(`/admin/users/${userId}/unban`) },
    { onSuccess: () => queryClient.invalidateQueries(['admin-user', userId]) },
  )

  const changeRoleMut = useMutation(
    async (role: string) => { await api.patch(`/admin/users/${userId}/role`, { role }) },
    { onSuccess: () => queryClient.invalidateQueries(['admin-user', userId]) },
  )

  const deleteMut = useMutation(
    async () => { await api.post(`/admin/users/${userId}/soft-delete`) },
    { onSuccess: () => { queryClient.invalidateQueries(['admin-user', userId]); setShowDeleteModal(false) } },
  )

  const [pasteHint, setPasteHint] = useState<string | null>(null)
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false)

  const avatarMut = useMutation(
    async (file: Blob) => {
      const formData = new FormData()
      const name = file instanceof File ? file.name : `pasted-${Date.now()}.png`
      formData.append('avatar', file, name)
      await api.post(`/admin/users/${userId}/avatar`, formData)
    },
    {
      onSuccess: () => {
        setPasteHint(null)
        setAvatarMenuOpen(false)
        queryClient.invalidateQueries(['admin-user', userId])
      },
      onError: () => setPasteHint('Не удалось загрузить изображение'),
    },
  )

  // Вставка из буфера работает только когда меню аватара открыто. Глобальный слушатель
  // затирал бы аватарку от случайного Ctrl+V где угодно на странице.
  useEffect(() => {
    if (!avatarMenuOpen) return

    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))
      if (!item) {
        setPasteHint('В буфере нет картинки')
        return
      }
      const blob = item.getAsFile()
      if (!blob) return
      e.preventDefault()
      setPasteHint('Загружаю…')
      avatarMut.mutate(blob)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAvatarMenuOpen(false) }

    document.addEventListener('paste', onPaste)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('paste', onPaste)
      document.removeEventListener('keydown', onKey)
    }
  }, [avatarMenuOpen, userId])

  if (!user) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-6 w-6 rounded-full border-2 border-primary-600 border-t-transparent animate-spin" />
      </div>
    )
  }

  const st = statusMap[user.status] || { label: user.status, classes: 'bg-neutral-100 text-neutral-700' }
  const rl = roleMap[user.role] || { label: user.role, classes: 'bg-neutral-100 text-neutral-700' }

  const achievementCounts = { gold: 0, silver: 0, bronze: 0, teamCup: 0 }
  achievements?.items.forEach((a) => {
    if (a.type === 'GOLD') achievementCounts.gold++
    else if (a.type === 'SILVER') achievementCounts.silver++
    else if (a.type === 'BRONZE') achievementCounts.bronze++
    else if (a.type === 'TEAM_CUP') achievementCounts.teamCup++
  })

  return (
    <>
      <header className="h-16 border-b border-neutral-200 bg-white flex items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <Link to="/admin/users" className="h-8 w-8 rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100 transition">
            <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
          </Link>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Профиль пользователя</h1>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Profile card */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5">
          <div className="flex items-start gap-5">
            <div className="relative shrink-0 group">
              <button
                type="button"
                onClick={() => { setAvatarMenuOpen((v) => !v); setPasteHint(null) }}
                disabled={avatarMut.isLoading}
                title="Нажмите, чтобы выбрать файл, либо вставьте картинку из буфера (Ctrl+V)"
                className="relative h-24 w-24 rounded-full overflow-hidden bg-neutral-200 flex items-center justify-center text-2xl font-semibold text-neutral-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50"
              >
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.displayName ?? ''} className="h-full w-full object-cover" />
                ) : (
                  getInitials(user.displayName)
                )}
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition flex items-center justify-center">
                  <svg className="h-7 w-7 text-white opacity-0 group-hover:opacity-100 transition" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM18.75 10.5h.008v.008h-.008V10.5Z" />
                  </svg>
                </div>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) avatarMut.mutate(file)
                  e.target.value = ''
                }}
              />
              {avatarMenuOpen && (
                <div className="absolute left-0 top-full z-20 mt-2 w-56 rounded-xl border border-neutral-200 bg-white shadow-lg p-3">
                  <p className="text-xs font-medium text-neutral-900 mb-2">Новый аватар</p>
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={avatarMut.isLoading}
                    className="w-full inline-flex items-center justify-center h-9 px-3 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition disabled:opacity-50"
                  >
                    Выбрать файл
                  </button>
                  <div className="mt-2 rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-3 py-2.5 text-center">
                    <p className="text-xs text-neutral-600">
                      {avatarMut.isLoading
                        ? 'Загрузка…'
                        : pasteHint ?? <>Нажмите <kbd className="px-1 py-0.5 rounded bg-white border border-neutral-300 text-[10px]">Ctrl+V</kbd>, чтобы вставить картинку из буфера</>}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAvatarMenuOpen(false)}
                    className="mt-2 w-full text-xs text-neutral-500 hover:text-neutral-900 transition"
                  >
                    Отмена
                  </button>
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-semibold text-neutral-900">{user.displayName}</h2>
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${st.classes}`}>{st.label}</span>
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${rl.classes}`}>{rl.label}</span>
              </div>
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-neutral-500">Email</p>
                  <p className="text-sm text-neutral-900 mt-0.5">{user.email}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Дата регистрации</p>
                  <p className="text-sm text-neutral-900 mt-0.5">{formatDate(user.createdAt)}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">Рейтинг</p>
                  <p className="text-sm font-medium text-neutral-900 mt-0.5">{user.rating ?? '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-neutral-500">ID</p>
                  <p className="text-sm text-neutral-900 mt-0.5">#{user.id}</p>
                </div>
              </div>
              <TelegramNickField userId={userId!} current={user.telegramUsername} providers={user.providers} />
              {user.banReason && (
                <div className="mt-3 p-2 rounded-lg bg-red-50 border border-red-200">
                  <p className="text-xs text-red-600">Причина блокировки: {user.banReason}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5">
          <h3 className="text-base font-semibold text-neutral-900 mb-4">Действия</h3>
          <div className="flex flex-wrap gap-3">
            {user.status === 'active' ? (
              <button onClick={() => setShowBanModal(true)} className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-neutral-200 bg-white text-neutral-900 text-sm font-medium hover:bg-neutral-50 transition">
                <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 0 0 5.636 5.636m12.728 12.728A9 9 0 0 1 5.636 5.636m12.728 12.728L5.636 5.636" /></svg>
                Заблокировать
              </button>
            ) : user.status === 'banned' ? (
              <button onClick={() => unbanMut.mutate()} disabled={unbanMut.isLoading} className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-medium hover:bg-emerald-100 transition">
                Разблокировать
              </button>
            ) : null}
            {user.role === 'user' && (
              <>
                <button onClick={() => changeRoleMut.mutate('admin')} disabled={changeRoleMut.isLoading} className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-sm font-medium hover:bg-blue-100 transition">
                  <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" /></svg>
                  Сделать администратором
                </button>
                <button onClick={() => changeRoleMut.mutate('superuser')} disabled={changeRoleMut.isLoading} className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-purple-200 bg-purple-50 text-purple-700 text-sm font-medium hover:bg-purple-100 transition">
                  Сделать суперпользователем
                </button>
              </>
            )}
            {user.role === 'admin' && (
              <>
                <button onClick={() => changeRoleMut.mutate('superuser')} disabled={changeRoleMut.isLoading} className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-purple-200 bg-purple-50 text-purple-700 text-sm font-medium hover:bg-purple-100 transition">
                  Сделать суперпользователем
                </button>
                <button onClick={() => changeRoleMut.mutate('user')} disabled={changeRoleMut.isLoading} className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-neutral-200 bg-white text-neutral-700 text-sm font-medium hover:bg-neutral-50 transition">
                  Снять роль
                </button>
              </>
            )}
            {user.role === 'superuser' && (
              <>
                <button onClick={() => changeRoleMut.mutate('admin')} disabled={changeRoleMut.isLoading} className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-sm font-medium hover:bg-blue-100 transition">
                  Понизить до администратора
                </button>
                <button onClick={() => changeRoleMut.mutate('user')} disabled={changeRoleMut.isLoading} className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-neutral-200 bg-white text-neutral-700 text-sm font-medium hover:bg-neutral-50 transition">
                  Снять роль
                </button>
              </>
            )}
            <button onClick={() => setShowDeleteModal(true)} className="inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition">
              <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
              Удалить аккаунт
            </button>
          </div>
        </div>

        {/* Tournaments & results */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200">
            <h3 className="text-base font-semibold text-neutral-900">Турниры и результаты</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50">
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Турнир</th>
                  <th className="text-left px-4 py-3 font-medium text-neutral-700">Команда</th>
                  <th className="text-center px-4 py-3 font-medium text-neutral-700">Повторения</th>
                  <th className="text-center px-4 py-3 font-medium text-neutral-700">Итого</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {results?.items.map((r) => (
                  <tr key={r.id} className="hover:bg-neutral-50 transition">
                    <td className="px-4 py-3 font-medium text-neutral-900">{r.tournament.title}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-blue-100 text-blue-700">{r.team.name}</span>
                    </td>
                    <td className="px-4 py-3 text-center font-medium text-neutral-900">{r.repetitions}</td>
                    <td className="px-4 py-3 text-center font-medium text-neutral-900">{r.finalRepetitions}</td>
                  </tr>
                ))}
                {results && results.items.length === 0 && participations && participations.items.length > 0 && (
                  participations.items.map((p) => (
                    <tr key={p.id} className="hover:bg-neutral-50 transition">
                      <td className="px-4 py-3 font-medium text-neutral-900">{p.tournament.title}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-blue-100 text-blue-700">{p.team.name}</span>
                      </td>
                      <td className="px-4 py-3 text-center text-neutral-500">—</td>
                      <td className="px-4 py-3 text-center text-neutral-500">—</td>
                    </tr>
                  ))
                )}
                {(!results || results.items.length === 0) && (!participations || participations.items.length === 0) && (
                  <tr><td colSpan={4} className="px-4 py-6 text-center text-neutral-500">Нет данных</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Achievements */}
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5">
          <h3 className="text-base font-semibold text-neutral-900 mb-4">Достижения</h3>
          <div className="flex flex-wrap gap-6">
            <div className="flex flex-col items-center">
              <span className="text-2xl">{String.fromCodePoint(129351)}</span>
              <span className="text-sm font-semibold text-neutral-900 mt-1">{achievementCounts.gold}</span>
              <span className="text-xs text-neutral-500">Золото</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-2xl">{String.fromCodePoint(129352)}</span>
              <span className="text-sm font-semibold text-neutral-900 mt-1">{achievementCounts.silver}</span>
              <span className="text-xs text-neutral-500">Серебро</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-2xl">{String.fromCodePoint(129353)}</span>
              <span className="text-sm font-semibold text-neutral-900 mt-1">{achievementCounts.bronze}</span>
              <span className="text-xs text-neutral-500">Бронза</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-2xl">{String.fromCodePoint(127942)}</span>
              <span className="text-sm font-semibold text-neutral-900 mt-1">{achievementCounts.teamCup}</span>
              <span className="text-xs text-neutral-500">Командный кубок</span>
            </div>
          </div>
        </div>
      </div>

      {/* Ban modal */}
      {showBanModal && (
        <div className="fixed inset-0 bg-neutral-900/40 backdrop-blur-[1px] z-50 flex items-center justify-center" onClick={() => setShowBanModal(false)}>
          <div className="rounded-xl bg-white shadow-lg w-full max-w-lg p-5 sm:p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-neutral-900">Блокировка пользователя</h3>
            <p className="mt-2 text-sm text-neutral-600">Вы хотите заблокировать пользователя <strong>{user.displayName}</strong>?</p>
            <div className="mt-4 space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">Причина блокировки</label>
              <textarea value={banReason} onChange={(e) => setBanReason(e.target.value)} placeholder="Укажите причину..." className="min-h-[72px] w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500" />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setShowBanModal(false)} className="h-10 px-4 rounded-lg border border-neutral-200 bg-white text-neutral-900 text-sm font-medium hover:bg-neutral-50 transition">Отмена</button>
              <button onClick={() => banMut.mutate()} disabled={!banReason.trim() || banMut.isLoading} className="h-10 px-4 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition disabled:opacity-50">
                {banMut.isLoading ? 'Блокировка...' : 'Заблокировать'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-neutral-900/40 backdrop-blur-[1px] z-50 flex items-center justify-center" onClick={() => setShowDeleteModal(false)}>
          <div className="rounded-xl bg-white shadow-lg w-full max-w-lg p-5 sm:p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-neutral-900">Удаление аккаунта</h3>
            <p className="mt-2 text-sm text-neutral-600">Вы действительно хотите удалить аккаунт пользователя <strong>{user.displayName}</strong>?</p>
            <div className="mt-4 border-t border-neutral-200 pt-4">
              <p className="text-sm text-red-600">Это действие пометит аккаунт как удалённый.</p>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setShowDeleteModal(false)} className="h-10 px-4 rounded-lg border border-neutral-200 bg-white text-neutral-900 text-sm font-medium hover:bg-neutral-50 transition">Отмена</button>
              <button onClick={() => deleteMut.mutate()} disabled={deleteMut.isLoading} className="h-10 px-4 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition disabled:opacity-50">
                {deleteMut.isLoading ? 'Удаление...' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
