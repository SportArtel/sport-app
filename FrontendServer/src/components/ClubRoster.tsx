import { useEffect, useState } from 'react'
import { useQuery } from 'react-query'
import { api } from '@/lib/api'
import type { ClubMembersResponse, Exercise } from '@/types'
import { unitLabel } from '@/types'

/**
 * Состав клуба и счёт между его частями.
 *
 * Раньше клуб был числом: «участников: 4». Число говорит, что компания есть, но не отвечает
 * на вопрос, ради которого в клуб и вступают, — кто именно рядом и кто из них занимается.
 *
 * Состав показывается по неделям, и это не украшение. Решение о клубе и части вступает в
 * силу со следующей недели, поэтому сразу после деления клуба текущая неделя пуста: в частях
 * ещё никого. Без переключателя человек, только что выбравший половину, видел бы пустой
 * экран и решил, что ничего не сработало.
 *
 * Счёт между частями считается по одному упражнению, а не «вообще»: подтягивания и минуты
 * зарядки несравнимы, и сумма из них — число, которое ничего не значит. У следующей недели
 * счёта нет вовсе — она ещё не началась.
 */

function Avatar({ name, url, dim }: { name: string; url: string | null; dim?: boolean }) {
  return (
    <img
      src={url ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=e7e5e4&color=57534e&size=32`}
      alt=""
      className={`h-8 w-8 rounded-full object-cover flex-shrink-0 ${dim ? 'opacity-50' : ''}`}
    />
  )
}

function Tag({ tone, children }: { tone: 'neutral' | 'amber' | 'green'; children: React.ReactNode }) {
  const tones = {
    neutral: 'bg-neutral-100 text-neutral-600',
    amber:   'bg-amber-100 text-amber-800',
    green:   'bg-emerald-100 text-emerald-800',
  }
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs ${tones[tone]}`}>
      {children}
    </span>
  )
}

export default function ClubRoster({ clubId, exercise, meId }: {
  clubId: number
  /** Упражнение, по которому считается счёт частей. Без него показывается только состав. */
  exercise?: Exercise
  meId?: number
}) {
  const [week, setWeek] = useState<'current' | 'next'>('current')

  const { data, isLoading } = useQuery<ClubMembersResponse>(
    ['club-members', clubId, exercise?.id],
    async () => (await api.get(`/clubs/${clubId}/members`, {
      params: exercise ? { exerciseId: exercise.id } : {},
    })).data,
  )

  // Клуб только что поделили — открываем сразу на следующей неделе, иначе человек попадёт
  // на пустой список частей и решит, что деление не сработало.
  useEffect(() => {
    if (data?.preferNextWeek) setWeek('next')
  }, [data?.preferNextWeek])

  if (isLoading) return <p className="mt-3 text-xs text-neutral-500">Загрузка состава…</p>
  if (!data) return null

  const unit = exercise ? unitLabel(exercise.measurement) : ''
  const divided = data.subclubs.length > 0
  const showingNext = week === 'next'

  return (
    <div className="mt-4 border-t border-neutral-100 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="inline-flex rounded-lg border border-neutral-200 p-0.5">
          {([
            ['current', `Эта неделя · ${data.week.label}`],
            ['next', `Со следующей · ${data.nextWeek.label}`],
          ] as const).map(([value, label]) => (
            <button
              key={value} type="button" onClick={() => setWeek(value)}
              className={`h-7 px-2.5 text-xs font-medium rounded-md transition ${
                week === value ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {showingNext ? (
        <>
          <p className="text-xs text-neutral-500 mb-3">
            Кто и за какую часть будет выступать со следующей недели. Счёта здесь нет —
            неделя ещё не началась.
          </p>

          {divided && (
            <div className="grid grid-cols-2 gap-2 mb-3">
              {data.nextSubclubs.map((s) => (
                <div key={s.id} className="rounded-lg border border-neutral-200 bg-white px-3 py-2">
                  <span className="text-sm font-medium text-neutral-900">{s.name}</span>
                  <p className="text-xs text-neutral-500">участников: {s.members}</p>
                </div>
              ))}
            </div>
          )}

          <ul className="space-y-1.5">
            {data.nextMembers.map((m) => (
              <li key={m.userId} className="flex items-center gap-2.5">
                <Avatar name={m.displayName} url={m.avatarUrl} />
                <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2">
                  <span className="text-sm text-neutral-900">
                    {m.displayName}
                    {m.userId === meId && <span className="text-neutral-400"> — вы</span>}
                  </span>
                  {m.subclub && <Tag tone="neutral">{m.subclub.name}</Tag>}
                  {!m.subclub && divided && <Tag tone="neutral">вне частей</Tag>}
                  {m.joining && <Tag tone="green">вступает</Tag>}
                </div>
              </li>
            ))}
          </ul>

          {data.nextMembers.length === 0 && (
            <p className="text-xs text-neutral-500">Со следующей недели в клубе никого не будет.</p>
          )}
        </>
      ) : (
        <>
          {divided && (
            <div className="mb-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <h3 className="text-sm font-medium text-neutral-900">
                  Счёт частей{exercise ? ` — ${exercise.name}` : ''}
                </h3>
              </div>

              {!exercise && (
                <p className="text-xs text-neutral-500 mb-1.5">
                  Выберите упражнение, чтобы увидеть счёт: складывать разные упражнения в одно
                  число нельзя.
                </p>
              )}

              <div className="grid grid-cols-2 gap-2">
                {data.subclubs.map((s) => {
                  const leads = data.leaderSubclubId === s.id
                  return (
                    <div key={s.id}
                         className={`rounded-lg border px-3 py-2 ${
                           leads ? 'border-emerald-300 bg-emerald-50' : 'border-neutral-200 bg-white'}`}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-medium text-neutral-900 truncate">{s.name}</span>
                        {leads && <span className="text-xs font-medium text-emerald-700">ведёт</span>}
                      </div>
                      {exercise ? (
                        <>
                          <p className="text-lg font-semibold tabular-nums text-neutral-900">
                            {s.total} <span className="text-xs font-normal text-neutral-500">{unit}</span>
                          </p>
                          <p className="text-xs text-neutral-500">
                            {/* Сколько человек вышло — важнее суммы: часть из троих, где
                                занимался один, выигрывать не должна незаметно. */}
                            занимались {s.trained} из {s.members}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-neutral-500">участников: {s.members}</p>
                      )}
                    </div>
                  )
                })}
              </div>

              {data.subclubs.every((s) => s.members === 0) && (
                <p className="mt-1.5 text-xs text-amber-700">
                  На этой неделе в частях ещё никого: выбор вступает в силу со следующей.
                  Смотрите вкладку «Со следующей».
                </p>
              )}

              {exercise && data.leaderSubclubId === null && data.subclubs.some((s) => s.trained > 0) && (
                <p className="mt-1.5 text-xs text-neutral-500">
                  Пока ничья — или во второй части на этой неделе ещё никто не выходил.
                </p>
              )}
            </div>
          )}

          <h3 className="text-sm font-medium text-neutral-900 mb-1.5">
            Состав <span className="text-neutral-400 font-normal">· {data.members.length}</span>
          </h3>

          {data.members.length === 0 && (
            <p className="text-xs text-neutral-500">В клубе пока никого нет.</p>
          )}

          <ul className="space-y-1.5">
            {data.members.map((m) => (
              <li key={m.userId} className="flex items-center gap-2.5">
                <Avatar name={m.displayName} url={m.avatarUrl} dim={m.weekBest === null} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="text-sm text-neutral-900">
                      {m.displayName}
                      {m.userId === meId && <span className="text-neutral-400"> — вы</span>}
                    </span>
                    {m.subclub && <Tag tone="neutral">{m.subclub.name}</Tag>}
                    {/* Решённое, но ещё не действующее — на виду: иначе человек, сменивший
                        часть, не понимает, записался ли его выбор вообще. */}
                    {m.leavingNextWeek && <Tag tone="amber">уходит со следующей недели</Tag>}
                    {m.movingToSubclub !== undefined && !m.leavingNextWeek && (
                      <Tag tone="amber">
                        {m.movingToSubclub
                          ? `со следующей недели — ${m.movingToSubclub.name}`
                          : 'со следующей недели вне частей'}
                      </Tag>
                    )}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  {exercise && m.weekBest !== null ? (
                    <span className="text-sm font-medium tabular-nums text-neutral-900">
                      {m.weekBest} <span className="text-xs font-normal text-neutral-500">{unit}</span>
                    </span>
                  ) : (
                    // Пустая неделя названа словами, а не нулём: ноль читается как результат.
                    <span className="text-xs text-neutral-400">
                      {exercise ? 'на этой неделе не выходил' : ''}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {divided && data.unassigned > 0 && (
            <p className="mt-2 text-xs text-neutral-500">
              Вне частей: {data.unassigned}. Часть выбирается выше и вступает в силу
              со следующей недели.
            </p>
          )}
        </>
      )}
    </div>
  )
}
