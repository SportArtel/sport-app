import { useState, useRef } from 'react'
import MainLayout from '@/components/layout/MainLayout'
import { PencilIcon } from '@/components/ui/Icons'

// Моковые данные — заменить на API /api/v1/users/me
const MOCK_USER = {
  name: 'Иван Иванов',
  city: 'Москва',
  age: 28,
  registeredAt: '15 января 2026',
  avatarBg: '0284c7',
  stats: {
    totalTournaments: 12,
    teamWins: 7,
    totalMedals: 10,
    bestResult: 148,
    globalRank: 3,
  },
  awards: {
    gold: 5,
    silver: 3,
    bronze: 2,
    trophies: 4,
  },
}

interface EditModalProps {
  user: typeof MOCK_USER
  onSave: (data: { name: string; city: string; age: string }) => void
  onClose: () => void
  onDeleteRequest: () => void
}

function EditModal({ user, onSave, onClose, onDeleteRequest }: EditModalProps) {
  const [name, setName] = useState(user.name)
  const [city, setCity] = useState(user.city ?? '')
  const [age, setAge] = useState(user.age ? String(user.age) : '')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    onSave({ name: name.trim(), city: city.trim(), age })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-neutral-900/40 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-xl bg-white shadow-lg p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 mb-5">
          <h2 className="text-lg font-semibold text-neutral-900">Редактировать профиль</h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 transition flex-shrink-0"
          >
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
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-neutral-900">Город</label>
                <span className="text-xs text-neutral-500">(необязательно)</span>
              </div>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Например, Москва"
                className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-neutral-900">Возраст</label>
                <span className="text-xs text-neutral-500">(необязательно)</span>
              </div>
              <input
                type="number"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="Например, 25"
                min={10}
                max={100}
                className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition"
              />
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
            >
              Сохранить
            </button>
          </div>
        </form>

        <div className="mt-5 pt-4 border-t border-neutral-100 text-center">
          <button
            type="button"
            onClick={onDeleteRequest}
            className="text-xs text-neutral-400 hover:text-red-500 transition underline underline-offset-2"
          >
            Удалить аккаунт
          </button>
        </div>
      </div>
    </div>
  )
}

interface DeleteModalProps {
  onConfirm: () => void
  onClose: () => void
}

function DeleteModal({ onConfirm, onClose }: DeleteModalProps) {
  const [confirmText, setConfirmText] = useState('')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-neutral-900/40 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-xl bg-white shadow-lg p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 mb-4">
          <h2 className="text-lg font-semibold text-neutral-900">Удалить аккаунт</h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 transition flex-shrink-0"
          >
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
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmText !== 'УДАЛИТЬ'}
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            Подтвердить удаление
          </button>
        </div>
      </div>
    </div>
  )
}

// Модалка смены аватара
interface AvatarModalProps {
  currentSrc: string
  onSave: (url: string) => void
  onClose: () => void
}

function AvatarModal({ currentSrc, onSave, onClose }: AvatarModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) setPreview(URL.createObjectURL(file))
  }

  const handleSave = () => {
    if (preview) onSave(preview)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-neutral-900/40 backdrop-blur-[1px]">
      <div className="w-full max-w-sm rounded-xl bg-white shadow-lg p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 mb-5">
          <h2 className="text-lg font-semibold text-neutral-900">Изменить аватар</h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-neutral-400 hover:text-neutral-600 hover:bg-neutral-100 transition flex-shrink-0"
          >
            <svg className="h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex flex-col items-center gap-4">
          <img
            src={preview ?? currentSrc}
            alt="Предпросмотр"
            className="h-28 w-28 rounded-full object-cover border-2 border-neutral-200"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
          >
            Выбрать фото
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!preview}
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            Сохранить
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ProfilePage() {
  const [user, setUser] = useState(MOCK_USER)
  const [avatarUrl, setAvatarUrl] = useState(
    `https://ui-avatars.com/api/?name=${encodeURIComponent(MOCK_USER.name)}&background=${MOCK_USER.avatarBg}&color=fff&size=112`,
  )

  const [showEditModal, setShowEditModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [showAvatarModal, setShowAvatarModal] = useState(false)

  const hasAwards =
    user.awards.gold > 0 || user.awards.silver > 0 || user.awards.bronze > 0 || user.awards.trophies > 0

  const handleSaveProfile = (data: { name: string; city: string; age: string }) => {
    setUser((prev) => ({
      ...prev,
      name: data.name,
      city: data.city,
      age: data.age ? Number(data.age) : prev.age,
    }))
    setShowEditModal(false)
  }

  const handleDeleteAccount = () => {
    // TODO: вызов API DELETE /api/v1/users/me
    window.location.href = '/auth'
  }

  const handleSaveAvatar = (url: string) => {
    setAvatarUrl(url)
    setShowAvatarModal(false)
  }

  const stats = [
    { label: 'Всего турниров', value: user.stats.totalTournaments },
    { label: 'Побед командой', value: user.stats.teamWins },
    { label: 'Медалей', value: user.stats.totalMedals },
    { label: 'Лучший результат', value: `${user.stats.bestResult} повт.` },
    { label: 'Место в рейтинге', value: `#${user.stats.globalRank}` },
  ]

  return (
    <MainLayout userName={user.name} userAvatar={avatarUrl}>

      {/* 8.1 Блок профиля */}
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5 sm:p-6 mb-6">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">

          {/* Аватар */}
          <div className="relative flex-shrink-0">
            <img
              src={avatarUrl}
              alt={user.name}
              className="h-24 w-24 sm:h-28 sm:w-28 rounded-full object-cover"
            />
            <button
              type="button"
              onClick={() => setShowAvatarModal(true)}
              className="absolute bottom-0 right-0 inline-flex items-center justify-center h-8 w-8 rounded-full bg-white border border-neutral-200 shadow-sm text-neutral-700 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
              aria-label="Изменить аватар"
            >
              <PencilIcon className="h-4 w-4" />
            </button>
          </div>

          {/* Данные */}
          <div className="flex-1 min-w-0 text-center sm:text-left">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">
              {user.name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-sm text-neutral-500">
              {user.city && <span>{user.city}</span>}
              {user.age && <span>{user.age} лет</span>}
              <span>С нами с {user.registeredAt}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowEditModal(true)}
              className="mt-4 inline-flex items-center justify-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
            >
              <PencilIcon className="h-4 w-4" />
              Редактировать профиль
            </button>
          </div>

        </div>
      </div>

      {/* 8.2 Статистика */}
      <div className="mb-6">
        <h2 className="text-lg sm:text-xl font-semibold text-neutral-900 mb-3">Статистика</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 text-center">
              <div className="text-2xl font-bold text-neutral-900 tabular-nums">{s.value}</div>
              <div className="mt-1 text-xs text-neutral-500">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 8.3 Достижения и награды */}
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5 sm:p-6 mb-6">
        <h2 className="text-lg sm:text-xl font-semibold text-neutral-900 mb-4">Достижения</h2>

        {hasAwards ? (
          <div className="grid grid-cols-4 gap-3 sm:gap-4">
            {[
              { icon: '🥇', count: user.awards.gold, label: 'Золото' },
              { icon: '🥈', count: user.awards.silver, label: 'Серебро' },
              { icon: '🥉', count: user.awards.bronze, label: 'Бронза' },
              { icon: '🏆', count: user.awards.trophies, label: 'Кубки' },
            ].map((a) => (
              <div key={a.label} className="flex flex-col items-center gap-1 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="text-3xl sm:text-4xl">{a.icon}</span>
                <span className="text-lg font-bold text-neutral-900 tabular-nums">{a.count}</span>
                <span className="text-xs text-neutral-500">{a.label}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-neutral-500 text-center py-6">
            Вы ещё не получили ни одной награды. Участвуйте в турнирах!
          </p>
        )}
      </div>

      {/* Модалки */}
      {showAvatarModal && (
        <AvatarModal
          currentSrc={avatarUrl}
          onSave={handleSaveAvatar}
          onClose={() => setShowAvatarModal(false)}
        />
      )}

      {showEditModal && (
        <EditModal
          user={user}
          onSave={handleSaveProfile}
          onClose={() => setShowEditModal(false)}
          onDeleteRequest={() => { setShowEditModal(false); setShowDeleteModal(true) }}
        />
      )}

      {showDeleteModal && (
        <DeleteModal
          onConfirm={handleDeleteAccount}
          onClose={() => setShowDeleteModal(false)}
        />
      )}

    </MainLayout>
  )
}
