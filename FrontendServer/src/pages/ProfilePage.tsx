import { useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { PencilIcon, CameraIcon } from '@/components/ui/Icons'
import { api, setAccessToken } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { Achievement, UserProfile } from '@/types'

// ─── EditModal ────────────────────────────────────────────────────────────────

interface EditModalProps {
  user: UserProfile
  onSave: (data: { displayName: string; city?: string; age?: number }) => void
  onClose: () => void
  onDeleteRequest: () => void
  saving: boolean
}

function EditModal({ user, onSave, onClose, onDeleteRequest, saving }: EditModalProps) {
  const [name, setName] = useState(user.displayName ?? '')
  const [city, setCity] = useState(user.city ?? '')
  const [age, setAge] = useState(user.age ? String(user.age) : '')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const data: { displayName: string; city?: string; age?: number } = { displayName: name.trim() }
    data.city = city.trim() || undefined
    if (age && Number(age) > 0) data.age = Number(age)
    onSave(data)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-neutral-900/40 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-xl bg-white shadow-lg p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 mb-5">
          <h2 className="text-lg font-semibold text-neutral-900">Редактировать профиль</h2>
          <button type="button" onClick={onClose} className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 transition flex-shrink-0">
            <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">
                Имя <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">
                Город
                <span className="ml-1.5 text-xs font-normal text-neutral-400">необязательно</span>
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Например: Москва"
                className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-neutral-900">
                Возраст
                <span className="ml-1.5 text-xs font-normal text-neutral-400">необязательно</span>
              </label>
              <input
                type="number"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="Например: 25"
                min={5}
                max={120}
                className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
              />
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition">
              Отмена
            </button>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-50 disabled:pointer-events-none"
            >
              {saving ? 'Сохранение...' : 'Сохранить'}
            </button>
          </div>
        </form>

        <div className="mt-5 pt-4 border-t border-neutral-100 text-center">
          <button type="button" onClick={onDeleteRequest} className="text-xs text-neutral-400 hover:text-red-500 transition underline underline-offset-2">
            Удалить аккаунт
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── DeleteModal ──────────────────────────────────────────────────────────────

function DeleteModal({ onConfirm, onClose }: { onConfirm: () => void; onClose: () => void }) {
  const [confirmText, setConfirmText] = useState('')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-neutral-900/40 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-xl bg-white shadow-lg p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 mb-4">
          <h2 className="text-lg font-semibold text-neutral-900">Удалить аккаунт</h2>
          <button type="button" onClick={onClose} className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 transition flex-shrink-0">
            <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <p className="text-sm text-neutral-600 mb-5">
          Удаление аккаунта необратимо. Все ваши результаты и достижения будут удалены.
        </p>

        <div className="space-y-1.5 mb-5">
          <label className="text-sm font-medium text-neutral-900">
            Введите <span className="font-mono font-bold">УДАЛИТЬ</span> для подтверждения
          </label>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="УДАЛИТЬ"
            className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500 transition"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition">
            Отмена
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmText !== 'УДАЛИТЬ'}
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 transition disabled:opacity-50 disabled:pointer-events-none"
          >
            Подтвердить удаление
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── ProfilePage ──────────────────────────────────────────────────────────────

export default function ProfilePage() {
  const { user, refetch: refetchAuth } = useAuth()

  const [showEditModal, setShowEditModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const avatarMutation = useMutation(
    async (file: File) => {
      const formData = new FormData()
      formData.append('avatar', file)
      await api.post('/me/avatar', formData)
    },
    { onSuccess: () => refetchAuth() },
  )

  const { data: achievements } = useQuery<{ items: Achievement[] }>(
    ['myAchievements'],
    async () => {
      const res = await api.get('/me/achievements', { params: { limit: 100 } })
      return res.data
    },
    { enabled: !!user },
  )

  const patchMutation = useMutation(
    async (data: { displayName: string; city?: string; age?: number }) => {
      await api.patch('/me', data)
    },
    {
      onSuccess: async () => {
        await refetchAuth()
        setShowEditModal(false)
      },
    },
  )

  const deleteMutation = useMutation(
    async () => {
      await api.delete('/me')
    },
    {
      onSuccess: () => {
        setAccessToken(null)
        window.location.href = '/auth'
      },
    },
  )

  const logoutMutation = useMutation(
    async () => {
      await api.post('/auth/logout')
    },
    {
      onSuccess: () => {
        setAccessToken(null)
        window.location.href = '/auth'
      },
    },
  )

  if (!user) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <p className="text-sm text-neutral-500">Загрузка профиля...</p>
      </div>
    )
  }

  const displayName = user.displayName ?? 'Пользователь'
  const avatarSrc =
    user.avatarUrl ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0284c7&color=fff&size=112`

  const achievementList = achievements?.items ?? []
  // Медали считаем по лигам: золото за силу и золото за прогресс — разные достижения,
  // и человек должен видеть, за что именно он их получил.
  const count = (type: string, category?: string) =>
    achievementList.filter((a) => a.type === type && (!category || (a.category ?? 'ABSOLUTE') === category)).length
  const absolute = { gold: count('GOLD', 'ABSOLUTE'), silver: count('SILVER', 'ABSOLUTE'), bronze: count('BRONZE', 'ABSOLUTE') }
  const progress = { gold: count('GOLD', 'PROGRESS'), silver: count('SILVER', 'PROGRESS'), bronze: count('BRONZE', 'PROGRESS') }
  // Кубков два: за «Абсолют» и за «Прогресс». Складывать их в одно число значит потерять
  // разницу между «наша команда подтянулась больше всех» и «наша команда больше всех прибавила».
  const teamCup = count('TEAM_CUP', 'TEAM')
  const teamCupProgress = count('TEAM_CUP', 'TEAM_PROGRESS')
  const clubCup = count('CLUB_CUP', 'CLUB')
  const hasAwards = achievementList.length > 0

  return (
    <MainLayout userName={displayName} userAvatar={avatarSrc}>

      {/* Блок профиля */}
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5 sm:p-6 mb-6">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">

          {/* Аватар */}
          <div className="relative flex-shrink-0 group">
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={avatarMutation.isLoading}
              className="relative rounded-full overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50"
            >
              <img
                src={avatarSrc}
                alt={displayName}
                className="h-24 w-24 sm:h-28 sm:w-28 rounded-full object-cover"
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition flex items-center justify-center">
                <CameraIcon className="h-7 w-7 text-white opacity-0 group-hover:opacity-100 transition" />
              </div>
            </button>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) avatarMutation.mutate(file)
                e.target.value = ''
              }}
            />
          </div>

          {/* Данные */}
          <div className="flex-1 min-w-0 text-center sm:text-left">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">
              {displayName}
            </h1>
            <div className="mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-sm text-neutral-500">
              {user.city && <span>📍 {user.city}</span>}
              {user.age && <span>{user.age} лет</span>}
              {/* Подпись явная: «Рейтинг: 12» сам по себе не говорит, откуда взялось число
                  и как на него повлиять. */}
              <span title="Золото — 5 очков, серебро — 4, бронза — 3, кубок — 1. Отдельно за силу и за прогресс.">
                Рейтинг: <b className="text-neutral-900">{user.rating ?? 0}</b>
                <span className="text-neutral-400"> — очки за награды</span>
              </span>
            </div>
            <div className="mt-4 flex gap-2 justify-center sm:justify-start flex-wrap">
              <button
                type="button"
                onClick={() => setShowEditModal(true)}
                className="inline-flex items-center justify-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
              >
                <PencilIcon className="h-4 w-4" />
                Редактировать профиль
              </button>
              <button
                type="button"
                onClick={() => logoutMutation.mutate()}
                disabled={logoutMutation.isLoading}
                className="inline-flex items-center justify-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-white text-neutral-700 border border-neutral-200 hover:bg-neutral-50 transition disabled:opacity-50"
              >
                Выйти
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Достижения и награды */}
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5 sm:p-6 mb-6">
        <h2 className="text-lg sm:text-xl font-semibold text-neutral-900 mb-4">Достижения</h2>

        {hasAwards ? (
          <div className="space-y-4">
            {([
              ['Сила', 'топ-3 недели по лучшему результату', absolute],
              ['Прогресс', 'топ-3 недели по приросту к своему уровню', progress],
            ] as const).map(([title, hint, m]) => (
              <div key={title}>
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-sm font-medium text-neutral-900">{title}</span>
                  <span className="text-xs text-neutral-500">{hint}</span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {[['🥇', m.gold, 'Золото'], ['🥈', m.silver, 'Серебро'], ['🥉', m.bronze, 'Бронза']].map(
                    ([icon, c, label]) => (
                      <div key={String(label)} className="flex flex-col items-center gap-1 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
                        <span className="text-2xl sm:text-3xl">{icon}</span>
                        <span className="text-lg font-bold text-neutral-900 tabular-nums">{c}</span>
                        <span className="text-xs text-neutral-500">{label}</span>
                      </div>
                    ))}
                </div>
              </div>
            ))}

            <div>
              <div className="text-sm font-medium text-neutral-900 mb-2">Кубки</div>
              <div className="grid grid-cols-3 gap-3">
                <div className="flex flex-col items-center gap-1 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
                  <span className="text-2xl sm:text-3xl">🏆</span>
                  <span className="text-lg font-bold text-neutral-900 tabular-nums">{teamCup}</span>
                  <span className="text-xs text-neutral-500 text-center">Команда · абсолют</span>
                </div>
                <div className="flex flex-col items-center gap-1 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
                  <span className="text-2xl sm:text-3xl">🥇</span>
                  <span className="text-lg font-bold text-neutral-900 tabular-nums">{teamCupProgress}</span>
                  <span className="text-xs text-neutral-500 text-center">Команда · прогресс</span>
                </div>
                <div className="flex flex-col items-center gap-1 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
                  <span className="text-2xl sm:text-3xl">🎖</span>
                  <span className="text-lg font-bold text-neutral-900 tabular-nums">{clubCup}</span>
                  <span className="text-xs text-neutral-500 text-center">Клуб</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-neutral-500 text-center py-6">
            Наград пока нет. Записывайте подходы — медали начисляются автоматически
            в конце недели, отдельно за силу и за прогресс.
          </p>
        )}

        {/* Вход в общий зачёт наград: из нижнего меню «Топ» убран, чтобы на телефоне
            вкладки не толпились, а смотреть чужие медали логично отсюда же. */}
        <Link
          to="/top"
          className="mt-4 w-full inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
        >
          Топ участников по наградам →
        </Link>
      </div>

      {/* Модалки */}
      {showEditModal && (
        <EditModal
          user={user}
          onSave={(data) => patchMutation.mutate(data)}
          onClose={() => setShowEditModal(false)}
          onDeleteRequest={() => { setShowEditModal(false); setShowDeleteModal(true) }}
          saving={patchMutation.isLoading}
        />
      )}

      {showDeleteModal && (
        <DeleteModal
          onConfirm={() => deleteMutation.mutate()}
          onClose={() => setShowDeleteModal(false)}
        />
      )}

    </MainLayout>
  )
}
