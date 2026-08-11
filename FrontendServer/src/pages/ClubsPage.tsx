import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import ClubRequestForm from '@/components/ClubRequestForm'
import ClubRoster from '@/components/ClubRoster'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { ClubsResponse, Exercise, PaginatedResponse } from '@/types'

/**
 * Клубы. Клуб общий: вступаешь один раз и выступаешь за него во всех упражнениях.
 *
 * Выбор вступает в силу со следующей недели — это правило написано на экране прямо,
 * иначе человек вступит в воскресенье и не поймёт, почему не попал в клубный зачёт.
 */
export default function ClubsPage() {
  const qc = useQueryClient()
  const { user } = useAuth()
  const [error, setError] = useState<string | null>(null)
  // Состав раскрывается по требованию: на экране выбора клуба важнее список клубов, а
  // развёрнутые составы всех сразу превратили бы его в простыню.
  const [openRoster, setOpenRoster] = useState<number | null>(null)

  const { data } = useQuery<ClubsResponse>(
    ['clubs'],
    async () => (await api.get('/clubs')).data,
  )

  // Счёт частей считается по одному упражнению. Берём то же, что человек смотрел последним
  // в соревновании, — иначе пришлось бы спрашивать ещё раз то, что уже выбрано.
  const { data: exercises } = useQuery<PaginatedResponse<Exercise>>(
    ['exercises', 'active'],
    async () => (await api.get('/exercises', { params: { limit: 100 } })).data,
  )
  const active = (exercises?.items ?? []).filter((e) => e.isActive)
  const saved = Number(localStorage.getItem('lastExerciseId'))
  const exercise = active.find((e) => e.id === saved) ?? active[0]

  const choose = useMutation(
    async (body: { clubId: number | null; subclubId?: number | null }) => api.put('/me/club', body),
    {
      onSuccess: () => {
        setError(null)
        qc.invalidateQueries(['clubs'])
        qc.invalidateQueries(['club-members'])
      },
      onError: (e: any) => setError(e.response?.data?.detail ?? 'Не удалось сохранить выбор'),
    },
  )

  const clubs = data?.items ?? []
  const my = data?.my

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-1">Клубы</h1>
      <p className="text-sm text-neutral-600 mb-5">
        Клуб — постоянная компания, а не секция по упражнению: вступаете один раз и выступаете
        за него во всех упражнениях сразу.
      </p>

      {my && (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 mb-5">
          <p className="text-sm text-neutral-700">
            На этой неделе вы выступаете{' '}
            <span className="font-medium">
              {my.currentClubName ? `за «${my.currentClubName}»` : 'без клуба'}
            </span>.
          </p>
          {my.hasPending && (
            <p className="mt-1 text-sm text-primary-700">
              {my.pendingClubId
                ? `С ${my.nextWeekLabel} перейдёте в другой клуб.`
                : `С ${my.nextWeekLabel} останетесь без клуба.`}
            </p>
          )}
          <p className="mt-1.5 text-xs text-neutral-500">
            Выбор вступает в силу со следующей недели: как только неделя началась, состав
            заморожен — иначе можно было бы перебежать к тем, кто выигрывает.
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 mb-4 text-sm text-red-700">{error}</div>
      )}

      {clubs.length === 0 && (
        <p className="text-sm text-neutral-500 text-center py-10">
          Клубов пока нет — их создаёт администратор.
        </p>
      )}

      <div className="space-y-3">
        {clubs.map((c) => {
          const isCurrent = my?.currentClubId === c.id
          const isPending = my?.pendingClubId === c.id
          return (
            <div key={c.id} className={`rounded-xl border bg-white shadow-sm p-4 sm:p-5 ${
              isCurrent ? 'border-primary-300' : 'border-neutral-200'
            }`}>
              <div className="flex items-start gap-4">
                {c.logoUrl && (
                  <img src={c.logoUrl} alt="" className="h-12 w-12 rounded-lg object-cover flex-shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-neutral-900">{c.name}</h2>
                    {isCurrent && (
                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-primary-100 text-primary-700">
                        вы здесь
                      </span>
                    )}
                    {isPending && !isCurrent && (
                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-amber-100 text-amber-700">
                        со следующей недели
                      </span>
                    )}
                    {!c.isOpen && (
                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-neutral-100 text-neutral-600">
                        закрыт
                      </span>
                    )}
                  </div>
                  {c.city && <p className="mt-0.5 text-xs text-neutral-500">{c.city}</p>}
                  {c.description && <p className="mt-1.5 text-sm text-neutral-600">{c.description}</p>}

                  {c.links.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-3">
                      {c.links.map((l) => (
                        <a key={l.url} href={l.url} target="_blank" rel="noreferrer"
                           className="text-sm text-primary-600 hover:underline">
                          {l.label} ↗
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <span className="text-xs text-neutral-500">участников: {c.members}</span>
                    {c.subclubs.length > 0 && (
                      <span className="text-xs text-neutral-500">
                        части: {c.subclubs.map((s) => s.name).join(' · ')}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpenRoster((v) => (v === c.id ? null : c.id))}
                      className="text-xs text-primary-600 hover:underline"
                    >
                      {openRoster === c.id ? 'Скрыть состав' : 'Показать состав'}
                    </button>
                  </div>

                  {/* Выбор части — только своему клубу: за чужую половину состава выступать
                      нельзя, и предлагать это на экране незачем. */}
                  {isCurrent && c.subclubs.length > 0 && my && (
                    <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5">
                      <p className="text-xs text-neutral-700">
                        Ваша часть клуба
                        {my.currentSubclubId
                          ? `: ${c.subclubs.find((s) => s.id === my.currentSubclubId)?.name ?? '—'}`
                          : ' не выбрана'}.
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {c.subclubs.map((s) => {
                          const chosen = (my.hasPending ? my.pendingSubclubId : my.currentSubclubId) === s.id
                          return (
                            <button
                              key={s.id} type="button"
                              onClick={() => choose.mutate({ clubId: c.id, subclubId: s.id })}
                              disabled={choose.isLoading}
                              className={`h-8 px-3 text-xs font-medium rounded-lg border transition disabled:opacity-50 ${
                                chosen
                                  ? 'bg-primary-600 text-white border-primary-600'
                                  : 'bg-white text-neutral-900 border-neutral-200 hover:bg-neutral-50'}`}
                            >
                              {s.name}
                            </button>
                          )
                        })}
                      </div>
                      <p className="mt-1.5 text-xs text-neutral-500">
                        Часть вступает в силу с {my.nextWeekLabel} — по тому же правилу, что и
                        сам клуб: состав недели заморожен.
                      </p>
                    </div>
                  )}

                  {openRoster === c.id && (
                    <ClubRoster clubId={c.id} exercise={exercise} meId={user?.id} />
                  )}
                </div>

                <div className="flex-shrink-0">
                  {isCurrent || isPending ? (
                    <button
                      type="button"
                      onClick={() => choose.mutate({ clubId: null })}
                      disabled={choose.isLoading}
                      className="h-9 px-3.5 text-sm font-medium rounded-lg text-red-600 border border-red-200 hover:bg-red-50 transition disabled:opacity-50"
                    >
                      Выйти
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => choose.mutate({ clubId: c.id })}
                      disabled={choose.isLoading || !c.isOpen}
                      className="h-9 px-3.5 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-50"
                    >
                      Вступить
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-5">
        <ClubRequestForm />
      </div>
    </MainLayout>
  )
}
