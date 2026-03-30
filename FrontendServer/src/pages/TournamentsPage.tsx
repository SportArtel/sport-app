import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { CheckIcon } from '@/components/ui/Icons'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { TournamentListItem, TournamentDetail, PaginatedResponse } from '@/types'

type Tab = 'upcoming' | 'active' | 'finished'

const STATUS_UPCOMING = ['upcoming']
const STATUS_ACTIVE = ['active']
const STATUS_FINISHED = ['finished']

function TeamBadge({ teamName, ordinal }: { teamName: string; ordinal: number }) {
  return ordinal === 0 ? (
    <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-blue-100 text-blue-700 mb-2">
      <CheckIcon className="mr-1 h-3 w-3" />
      Вы в команде {teamName}
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-red-100 text-red-700 mb-2">
      <CheckIcon className="mr-1 h-3 w-3" />
      Вы в команде {teamName}
    </span>
  )
}

function useAllTournaments() {
  return useQuery<PaginatedResponse<TournamentListItem>>(
    ['tournaments', 'all'],
    async () => {
      const res = await api.get('/tournaments', { params: { limit: 100 } })
      return res.data
    },
    { keepPreviousData: true },
  )
}


function UpcomingCard({ t }: { t: TournamentListItem }) {
  const { user } = useAuth()
  const qc = useQueryClient()

  // Fetch tournament detail for teams
  const { data: detail } = useQuery<TournamentDetail>(
    ['tournamentDetail', t.id],
    async () => {
      const res = await api.get(`/tournaments/${t.id}`)
      return res.data
    },
  )

  // Fetch my participation
  const { data: myParticipation } = useQuery<{ teamId: number; teamOrdinal: number; teamName: string } | null>(
    ['myParticipation', t.id],
    async () => {
      if (!user) return null
      try {
        const res = await api.get(`/tournaments/${t.id}/participations/me`)
        const teamId = res.data.teamId
        const team = detail?.teams.find((tm) => tm.id === teamId)
        return team ? { teamId, teamOrdinal: team.ordinal, teamName: team.name } : null
      } catch {
        return null
      }
    },
    { enabled: !!user && !!detail },
  )

  const joinMutation = useMutation(
    async (teamId: number) => {
      await api.post(`/tournaments/${t.id}/participations`, { teamId })
    },
    {
      onSuccess: () => {
        qc.invalidateQueries(['myParticipation', t.id])
        qc.invalidateQueries(['tournamentDetail', t.id])
      },
    },
  )

  const leaveMutation = useMutation(
    async () => {
      await api.delete(`/tournaments/${t.id}/participations/me`)
    },
    {
      onSuccess: () => {
        qc.invalidateQueries(['myParticipation', t.id])
        qc.invalidateQueries(['tournamentDetail', t.id])
      },
    },
  )

  const switchMutation = useMutation(
    async (teamId: number) => {
      await api.patch(`/tournaments/${t.id}/participations/me`, { teamId })
    },
    {
      onSuccess: () => {
        qc.invalidateQueries(['myParticipation', t.id])
      },
    },
  )

  const teams = detail?.teams ?? []
  const teamA = teams.find((tm) => tm.ordinal === 0)
  const teamB = teams.find((tm) => tm.ordinal === 1)
  const isRegistrationOpen = t.status === 'upcoming'

  const borderClass = myParticipation
    ? myParticipation.teamOrdinal === 0
      ? 'border-blue-300 bg-blue-100'
      : 'border-red-300 bg-red-100'
    : 'border-neutral-200 bg-white'

  return (
    <div className={`rounded-xl border shadow-sm p-4 sm:p-5 ${borderClass}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          {myParticipation && (
            <TeamBadge teamName={myParticipation.teamName} ordinal={myParticipation.teamOrdinal} />
          )}
          <Link
            to={`/tournaments/${t.id}/upcoming`}
            className="block text-base sm:text-lg font-semibold text-neutral-900 hover:text-primary-600 transition"
          >
            {t.title}
          </Link>
          <p className="mt-1 text-sm text-neutral-600">{t.description}</p>
          <p className="mt-2 text-xs text-neutral-500">
            Начало: {new Date(t.startAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
        <span className="flex-shrink-0 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-700">
          Скоро
        </span>
      </div>

      {isRegistrationOpen && user && (
        <div className="mt-4 flex flex-row gap-2">
          {!myParticipation ? (
            <>
              {teamA && (
                <button
                  type="button"
                  disabled={joinMutation.isLoading}
                  onClick={() => joinMutation.mutate(teamA.id)}
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 flex-1 disabled:opacity-50"
                >
                  Записаться в команду A
                </button>
              )}
              {teamB && (
                <button
                  type="button"
                  disabled={joinMutation.isLoading}
                  onClick={() => joinMutation.mutate(teamB.id)}
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 flex-1 disabled:opacity-50"
                >
                  Записаться в команду Б
                </button>
              )}
            </>
          ) : (
            <>
              {myParticipation.teamOrdinal === 0 && teamB ? (
                <button
                  type="button"
                  disabled={switchMutation.isLoading}
                  onClick={() => switchMutation.mutate(teamB.id)}
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition flex-1 disabled:opacity-50"
                >
                  Перейти в команду Б
                </button>
              ) : teamA ? (
                <button
                  type="button"
                  disabled={switchMutation.isLoading}
                  onClick={() => switchMutation.mutate(teamA.id)}
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition flex-1 disabled:opacity-50"
                >
                  Перейти в команду A
                </button>
              ) : null}
              <button
                type="button"
                disabled={leaveMutation.isLoading}
                onClick={() => leaveMutation.mutate()}
                className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-lg bg-transparent text-red-600 hover:bg-red-100 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 sm:flex-none disabled:opacity-50"
              >
                Покинуть турнир
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default function TournamentsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('upcoming')

  const { data: allData } = useAllTournaments()
  const allItems = allData?.items ?? []

  const upcomingItems = allItems.filter((t) => STATUS_UPCOMING.includes(t.status))
  const activeItems = allItems.filter((t) => STATUS_ACTIVE.includes(t.status))
  const finishedItems = allItems.filter((t) => STATUS_FINISHED.includes(t.status))

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'upcoming', label: 'Предстоящие' },
    { id: 'active', label: 'Активные', badge: activeItems.length || undefined },
    { id: 'finished', label: 'Завершённые' },
  ]

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-6">
        Турниры
      </h1>

      <div className="flex border-b border-neutral-200 mb-6 gap-0">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 sm:px-6 pb-3 pt-1 text-sm font-medium border-b-2 transition ${
              activeTab === tab.id
                ? 'border-primary-600 text-primary-600'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            {tab.label}
            {tab.badge ? (
              <span className="ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700">
                {tab.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* Предстоящие */}
      {activeTab === 'upcoming' && (
        <div className="space-y-3 sm:space-y-4">
          {upcomingItems.length === 0 && (
            <p className="text-sm text-neutral-500 text-center py-8">Нет предстоящих турниров</p>
          )}
          {upcomingItems.map((t) => (
            <UpcomingCard key={t.id} t={t} />
          ))}
        </div>
      )}

      {/* Активные */}
      {activeTab === 'active' && (
        <div className="space-y-3 sm:space-y-4">
          {activeItems.length === 0 && (
            <p className="text-sm text-neutral-500 text-center py-8">Нет активных турниров</p>
          )}
          {activeItems.map((t) => {
            const now = new Date()
            const end = new Date(t.endAt)
            const diffMs = end.getTime() - now.getTime()
            const diffH = Math.floor(diffMs / 3600000)
            const diffD = Math.floor(diffH / 24)
            const timeLeft = diffMs <= 0
              ? 'Завершается'
              : diffD > 0
              ? `${diffD} дн. ${diffH % 24} ч.`
              : `${diffH} ч. ${Math.floor((diffMs % 3600000) / 60000)} мин.`

            return (
              <div key={t.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-emerald-100 text-emerald-700">
                    <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
                    Идёт сейчас
                  </span>
                  <span className="text-xs text-neutral-500">До конца: {timeLeft}</span>
                </div>
                <Link
                  to={`/tournaments/${t.id}/active`}
                  className="text-base sm:text-lg font-semibold text-neutral-900 hover:text-primary-600 transition"
                >
                  {t.title}
                </Link>
                <p className="mt-1 text-sm text-neutral-600">{t.description}</p>
                <div className="mt-3">
                  <Link
                    to={`/tournaments/${t.id}/active`}
                    className="inline-flex items-center justify-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition"
                  >
                    Перейти к турниру
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Завершённые */}
      {activeTab === 'finished' && (
        <div className="space-y-3 sm:space-y-4">
          {finishedItems.length === 0 && (
            <p className="text-sm text-neutral-500 text-center py-8">Нет завершённых турниров</p>
          )}
          {finishedItems.map((t) => (
            <div key={t.id} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-neutral-100 text-neutral-700">
                  Завершён
                </span>
              </div>
              <Link
                to={`/tournaments/${t.id}/finished`}
                className="text-base sm:text-lg font-semibold text-neutral-900 hover:text-primary-600 transition"
              >
                {t.title}
              </Link>
              <p className="mt-1 text-sm text-neutral-600">{t.description}</p>
              <div className="mt-3">
                <Link
                  to={`/tournaments/${t.id}/finished`}
                  className="inline-flex items-center justify-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
                >
                  Посмотреть результаты
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </MainLayout>
  )
}
