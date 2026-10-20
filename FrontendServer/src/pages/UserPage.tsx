import { Link, useParams } from 'react-router-dom'
import { useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import AwardsSummary from '@/components/AwardsSummary'
import FeedList from '@/components/FeedList'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { UserPageProfile } from '@/types'

/**
 * Страница участника: кто это, его награды и все его подходы.
 *
 * Сюда ведёт имя человека в ленте, в «Топе» и под его видео в телеграм-группе. Группа видит
 * сам подход, а за остальным — аватаркой, медалями, прошлыми подходами — приходят сюда.
 */
export default function UserPage() {
  const { userId } = useParams<{ userId: string }>()
  const id = Number(userId)
  const { user: me } = useAuth()

  const { data: person, isLoading } = useQuery<UserPageProfile>(
    ['user', id],
    async () => (await api.get(`/users/${id}`)).data,
    { enabled: Number.isInteger(id) && id > 0, retry: false },
  )

  if (isLoading) {
    return (
      <MainLayout>
        <p className="text-sm text-neutral-500 py-10 text-center">Загрузка…</p>
      </MainLayout>
    )
  }

  if (!person) {
    return (
      <MainLayout>
        <p className="text-sm text-neutral-500 py-10 text-center">Такого участника нет.</p>
      </MainLayout>
    )
  }

  const avatarSrc = person.avatarUrl ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(person.displayName)}&background=0284c7&color=fff&size=112`

  return (
    <MainLayout>
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5 sm:p-6 mb-6">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
          <img src={avatarSrc} alt={person.displayName}
               className="h-24 w-24 sm:h-28 sm:w-28 rounded-full object-cover flex-shrink-0" />
          <div className="flex-1 min-w-0 text-center sm:text-left">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">
              {person.displayName}
            </h1>
            <div className="mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-sm text-neutral-500">
              {/* Ник ведёт в Telegram: написать человеку проще там, где он и так бывает. */}
              {person.telegramUsername && (
                <a href={`https://t.me/${person.telegramUsername}`} target="_blank" rel="noreferrer"
                   className="font-medium text-primary-600 hover:text-primary-700 hover:underline underline-offset-2">
                  @{person.telegramUsername}
                </a>
              )}
              {person.rating !== null && (
                <span title="Золото — 5 очков, серебро — 4, бронза — 3, кубок — 1. Отдельно за силу и за прогресс.">
                  Рейтинг: <b className="text-neutral-900">{person.rating}</b>
                  <span className="text-neutral-400"> — очки за награды</span>
                </span>
              )}
            </div>
            {me?.id === person.id && (
              <Link
                to="/profile"
                className="mt-4 inline-flex items-center justify-center h-9 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
              >
                Это вы — открыть свой профиль
              </Link>
            )}
          </div>
        </div>
      </div>

      {person.awards && (
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5 sm:p-6 mb-6">
          <h2 className="text-lg sm:text-xl font-semibold text-neutral-900 mb-4">Награды</h2>
          <AwardsSummary counts={person.awards} empty="Наград пока нет." />
        </div>
      )}

      <h2 className="text-lg sm:text-xl font-semibold text-neutral-900 mb-3">Подходы</h2>
      <FeedList
        userId={person.id}
        empty={<p className="text-sm text-neutral-500 py-6 text-center">Подходов пока нет.</p>}
      />
    </MainLayout>
  )
}
