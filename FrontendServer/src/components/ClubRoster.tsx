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
 * Счёт между частями считается по одному упражнению, а не «вообще»: подтягивания и минуты
 * зарядки несравнимы, и сумма из них — число, которое ничего не значит.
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

export default function ClubRoster({ clubId, exercise, meId }: {
  clubId: number
  /** Упражнение, по которому считается счёт частей. Без него показывается только состав. */
  exercise?: Exercise
  meId?: number
}) {
  const { data, isLoading } = useQuery<ClubMembersResponse>(
    ['club-members', clubId, exercise?.id],
    async () => (await api.get(`/clubs/${clubId}/members`, {
      params: exercise ? { exerciseId: exercise.id } : {},
    })).data,
  )

  if (isLoading) return <p className="mt-3 text-xs text-neutral-500">Загрузка состава…</p>
  if (!data) return null

  const unit = exercise ? unitLabel(exercise.measurement) : ''
  const divided = data.subclubs.length > 0

  return (
    <div className="mt-4 border-t border-neutral-100 pt-4">
      {divided && (
        <div className="mb-3">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <h3 className="text-sm font-medium text-neutral-900">
              Счёт частей{exercise ? ` — ${exercise.name}` : ''}
            </h3>
            <span className="text-xs text-neutral-500">{data.week.label}</span>
          </div>

          {!exercise && (
            <p className="text-xs text-neutral-500">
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
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm text-neutral-900">
                  {m.displayName}
                  {m.userId === meId && <span className="text-neutral-400"> — вы</span>}
                </span>
                {m.subclub && (
                  <span className="inline-flex items-center rounded px-1.5 py-0.5 text-xs bg-neutral-100 text-neutral-600">
                    {m.subclub.name}
                  </span>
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
          Вне частей: {data.unassigned}. Часть выбирается на странице клуба и вступает в силу
          со следующей недели.
        </p>
      )}
    </div>
  )
}
