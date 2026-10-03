import { Fragment, useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import ClubRequestForm from '@/components/ClubRequestForm'
import ClubWeek, { PartChip, partTone, plural } from '@/components/ClubWeek'
import { CheckIcon, ChevronDownIcon } from '@/components/ui/Icons'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { ClubListItem, ClubsResponse } from '@/types'

/**
 * Клубы. Клуб общий: вступаешь один раз и выступаешь за него во всех упражнениях.
 *
 * Свой клуб стоит наверху и раскрыт сразу: человек приходит сюда смотреть на свою компанию,
 * а не выбирать клуб заново. Остальные клубы ниже и свёрнуты — их состав по кнопке.
 *
 * Любой выбор вступает в силу с понедельника, и экран говорит это про каждое решение прямо:
 * что действует сейчас, что будет с понедельника и как передумать. Раньше после нажатия на
 * часть экран сообщал три разные вещи сразу — текст называл старую часть, подсвечена была
 * новая, а сверху стояло «перейдёте в другой клуб», — и понять, что произошло, было нельзя.
 *
 * Передумать можно до понедельника — это одно правило для всего: выбор того, что действует
 * сейчас, отменяет решение (см. `chooseClub` на сервере). Раньше «Выйти» было не отменить
 * вовсе, и случайное нажатие стоило недели без клуба.
 *
 * Части клубов называются как есть, в кавычках, и не склоняются: название — то, за что
 * болеют, и склонять его машиной значит рано или поздно исковеркать. Поэтому «в часть
 * «Атланты»», а не «в «Атлантов»».
 */

type My = ClubsResponse['my']
type Choice = { clubId: number | null; subclubId?: number | null }
type Act = (choice: Choice, note: string | null, clubId: number) => void

const PRIMARY = 'h-11 px-4 rounded-lg bg-primary-600 text-sm font-medium text-white hover:bg-primary-700 transition disabled:opacity-50'
const SECONDARY = 'h-11 px-4 rounded-lg border border-neutral-300 bg-white text-sm font-medium text-neutral-900 hover:bg-neutral-50 transition disabled:opacity-50'

export default function ClubsPage() {
  const qc = useQueryClient()
  const { user } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [help, setHelp] = useState(false)
  // Ответ на последнее действие — у той карточки, где его сделали.
  const [note, setNote] = useState<{ clubId: number; text: string } | null>(null)

  const { data } = useQuery<ClubsResponse>(
    ['clubs'],
    async () => (await api.get('/clubs')).data,
  )

  const choose = useMutation(
    async ({ choice }: { choice: Choice; note: { clubId: number; text: string } | null }) =>
      api.put('/me/club', choice),
    {
      onMutate: () => { setError(null); setNote(null) },
      onSuccess: (_res, vars) => {
        setNote(vars.note)
        qc.invalidateQueries(['clubs'])
        qc.invalidateQueries(['club-week'])
      },
      onError: (e: any) => setError(e.response?.data?.detail ?? 'Не удалось сохранить выбор'),
    },
  )

  // Подтверждение гаснет само: это ответ на нажатие, а не постоянная часть карточки.
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 8000)
    return () => clearTimeout(t)
  }, [note])

  const act: Act = (choice, text, clubId) =>
    choose.mutate({ choice, note: text ? { clubId, text } : null })

  const clubs = data?.items ?? []
  const my = data?.my
  // «Мой клуб» — тот, за который выступаете сейчас, а если клуба нет — тот, куда вступаете.
  const myClubId = my ? my.currentClubId ?? my.nextClubId : null
  const myClub = clubs.find((c) => c.id === myClubId)
  const others = clubs.filter((c) => c.id !== myClubId)

  const card = (c: ClubListItem) => my && (
    <ClubCard
      key={c.id} club={c} clubs={clubs} my={my} meId={user?.id}
      busy={choose.isLoading} act={act} note={note?.clubId === c.id ? note.text : null}
    />
  )

  return (
    <MainLayout>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 mb-5">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">Клубы</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Постоянная компания: вступаете один раз и выступаете за клуб во всех упражнениях.
          </p>
        </div>
        <button
          type="button" onClick={() => setHelp((v) => !v)} aria-expanded={help}
          className="h-11 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white text-sm font-medium text-neutral-700 hover:bg-neutral-50 transition"
        >
          {help ? 'Скрыть правила' : 'Как это работает'}
          <ChevronDownIcon className={`h-4 w-4 transition-transform ${help ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {help && (
        <div className="mb-5 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-neutral-700">
            <li>Клуб — постоянная компания: вступаете один раз и выступаете за него во всех упражнениях.</li>
            <li>
              Вступление, выход и смена части действуют с понедельника: начатая неделя заморожена,
              чтобы никто не перебегал к выигрывающим. Передумать можно до понедельника.
            </li>
            <li>
              Если клуб поделён на части, они соревнуются каждую неделю, в каждом упражнении отдельно
              и сразу в двух зачётах: «Абсолют» — сумма лучших подходов, кто сильнее; «Прогресс» —
              средний прирост к своему уровню, кто больше прибавил. Счёт — сколько упражнений выиграно.
            </li>
            <li>
              Между клубами — свой зачёт на странице недели, вкладка «Клубы»: место клуба по среднему
              приросту его участников.
            </li>
          </ul>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 mb-4 text-sm text-red-700">{error}</div>
      )}

      {data && clubs.length === 0 && (
        <p className="text-sm text-neutral-500 text-center py-10">
          Клубов пока нет — их создаёт администратор.
        </p>
      )}

      {myClub && (
        <>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Мой клуб</p>
          {card(myClub)}
        </>
      )}

      {data && clubs.length > 0 && (
        <>
          {myClub && <h2 className="mt-7 mb-1 text-base font-semibold text-neutral-900">Другие клубы</h2>}
          {myClub && others.length === 0 && (
            <p className="text-sm text-neutral-500">Других клубов пока нет.</p>
          )}
          {others.length > 0 && <div className={`space-y-3 ${myClub ? 'mt-2' : ''}`}>{others.map(card)}</div>}
        </>
      )}

      <div className="mt-5">
        <ClubRequestForm />
      </div>
    </MainLayout>
  )
}

function ClubCard({ club, clubs, my, meId, busy, act, note }: {
  club: ClubListItem
  clubs: ClubListItem[]
  my: My
  meId?: number
  busy: boolean
  act: Act
  note: string | null
}) {
  const [open, setOpen] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)

  const start = my.nextWeekStart
  const isMember = my.currentClubId === club.id
  const isJoining = !isMember && my.nextClubId === club.id
  const involved = isMember || isJoining
  const leaving = isMember && my.nextClubId !== club.id
  const switchTo = leaving && my.nextClubId !== null ? clubs.find((c) => c.id === my.nextClubId) : undefined
  const currentClub = clubs.find((c) => c.id === my.currentClubId)
  // Отмена любого решения — выбрать то, что действует сейчас.
  const keep: Choice = { clubId: my.currentClubId, subclubId: my.currentSubclubId }

  useEffect(() => {
    if (involved) setChoosing(false)
  }, [involved])

  const join = () => club.subclubs.length > 0
    ? setChoosing(true)
    : act({ clubId: club.id }, `Готово: с понедельника, ${start} вы в клубе «${club.name}».`, club.id)

  return (
    <section className={`rounded-xl border bg-white shadow-sm overflow-hidden ${involved ? 'border-primary-200' : 'border-neutral-200'}`}>
      {leaving && (
        <Banner
          tone="amber" busy={busy}
          text={switchTo
            ? `С понедельника, ${start} вы переходите в клуб «${switchTo.name}». До воскресенья ещё выступаете здесь.`
            : `С понедельника, ${start} вы без клуба. До воскресенья ещё выступаете за «${club.name}».`}
          action="Остаться в клубе"
          onAction={() => act(keep, 'Остаётесь в клубе.', club.id)}
        />
      )}
      {isJoining && (
        <Banner
          tone="sky" busy={busy}
          text={currentClub
            ? `Вы переходите сюда из клуба «${currentClub.name}» с понедельника, ${start}.`
            : `Вы вступаете с понедельника, ${start}: эта неделя уже идёт.`}
          action={currentClub ? 'Отменить переход' : 'Отменить вступление'}
          onAction={() => act(keep, currentClub ? 'Переход отменён.' : 'Вступление отменено.', club.id)}
        />
      )}

      <div className="p-4 sm:p-5">
        <ClubHeader club={club} start={start} />

        {note && (
          <p role="status" className="mt-3 flex items-start gap-1.5 text-sm text-emerald-700">
            <CheckIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
            {note}
          </p>
        )}

        {involved && !leaving && club.subclubs.length > 0 && (
          <PartPanel club={club} my={my} isJoining={isJoining} busy={busy} act={act} />
        )}

        {!involved && club.subclubs.length > 0 && !choosing && (
          <p className="mt-2 text-xs text-neutral-500">Части: {club.subclubs.map((s) => `«${s.name}»`).join(' и ')}</p>
        )}

        {!involved && club.isOpen && !choosing && (
          <div className="mt-4">
            <button type="button" onClick={join} disabled={busy} className={PRIMARY}>
              {currentClub ? 'Перейти в этот клуб' : 'Вступить'}
            </button>
            {currentClub && (
              <p className="mt-1.5 text-xs text-neutral-500">
                Перейдёте из клуба «{currentClub.name}» с понедельника, {start}.
              </p>
            )}
          </div>
        )}

        {!involved && choosing && (
          <JoinChooser club={club} start={start} fromClub={currentClub} busy={busy} act={act} onCancel={() => setChoosing(false)} />
        )}

        {involved && (
          <div className="mt-6">
            <ClubWeek clubId={club.id} meId={meId} />
          </div>
        )}

        {isMember && !leaving && (confirmLeave ? (
          <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3.5">
            <p className="text-sm font-semibold text-red-900">Выйти из клуба «{club.name}»?</p>
            <p className="mt-1 text-sm text-red-900">
              До воскресенья вы ещё выступаете за клуб, с понедельника, {start} — без клуба.
              Передумать можно до понедельника.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button" disabled={busy}
                onClick={() => { setConfirmLeave(false); act({ clubId: null }, null, club.id) }}
                className="h-11 px-4 rounded-lg bg-red-600 text-sm font-medium text-white hover:bg-red-700 transition disabled:opacity-50"
              >
                Выйти
              </button>
              <button type="button" onClick={() => setConfirmLeave(false)} className={SECONDARY}>Отмена</button>
            </div>
          </div>
        ) : (
          <div className="mt-6 border-t border-neutral-100 pt-2">
            <button
              type="button" onClick={() => setConfirmLeave(true)}
              className="h-11 px-1 text-sm font-medium text-red-600 hover:text-red-700 transition"
            >
              Выйти из клуба
            </button>
          </div>
        ))}
      </div>

      {/* Состав чужого клуба — по кнопке: на экране выбора клуба важнее список клубов, а
          развёрнутые составы всех сразу превратили бы его в простыню. */}
      {!involved && (
        <>
          <button
            type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
            className="w-full flex items-center justify-center gap-1.5 border-t border-neutral-100 px-4 py-3 text-sm font-medium text-primary-600 hover:bg-neutral-50 transition"
          >
            {open ? 'Скрыть состав' : 'Показать состав'}
            <ChevronDownIcon className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
            <div className="border-t border-neutral-100 px-4 sm:px-5 py-4">
              <ClubWeek clubId={club.id} meId={meId} />
            </div>
          )}
        </>
      )}
    </section>
  )
}

function ClubHeader({ club, start }: { club: ClubListItem; start: string }) {
  const people = (n: number) => `${n} ${plural(n, 'участник', 'участника', 'участников')}`
  const count = club.nextMembers !== club.members
    ? `${people(club.members)}, с ${start} — ${club.nextMembers}`
    : people(club.members)
  return (
    <>
      <div className="flex items-start gap-3">
        {club.logoUrl && (
          <img src={club.logoUrl} alt="" className="h-11 w-11 sm:h-12 sm:w-12 rounded-lg object-cover flex-shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="text-base sm:text-lg font-semibold text-neutral-900">{club.name}</h2>
            {!club.isOpen && (
              <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-neutral-100 text-neutral-600">
                закрыт
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs sm:text-sm text-neutral-500">
            {[club.city, count].filter(Boolean).join(' · ')}
            {club.links.map((l) => (
              <Fragment key={l.url}>
                {' · '}
                <a href={l.url} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline">{l.label} ↗</a>
              </Fragment>
            ))}
          </p>
        </div>
      </div>
      {club.description && <p className="mt-3 text-sm text-neutral-600">{club.description}</p>}
    </>
  )
}

/** Решение, которое ещё можно отменить: что изменится с понедельника и кнопка «передумал». */
function Banner({ tone, text, action, onAction, busy }: {
  tone: 'amber' | 'sky'
  text: string
  action: string
  onAction: () => void
  busy: boolean
}) {
  const tones = {
    amber: 'bg-amber-50 border-amber-200 text-amber-900',
    sky:   'bg-sky-50 border-sky-200 text-sky-900',
  }
  return (
    <div className={`border-b px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${tones[tone]}`}>
      <p className="min-w-0 flex-1 basis-64 text-sm">{text}</p>
      <button type="button" onClick={onAction} disabled={busy} className={SECONDARY}>{action}</button>
    </div>
  )
}

/**
 * Своя часть клуба. Статус назван словами — что сейчас и что с понедельника, — а не только
 * подсветкой кнопки: подсветка не говорит, действует выбор уже или только будет.
 */
function PartPanel({ club, my, isJoining, busy, act }: {
  club: ClubListItem
  my: My
  isJoining: boolean
  busy: boolean
  act: Act
}) {
  const start = my.nextWeekStart
  const now = isJoining ? null : my.currentSubclubId
  const next = my.nextSubclubId
  const index = (id: number | null) => club.subclubs.findIndex((s) => s.id === id)
  const name = (id: number | null) => club.subclubs.find((s) => s.id === id)?.name
  const chip = (id: number | null) => (index(id) < 0
    ? <span className="text-sm font-medium text-neutral-700">вне частей</span>
    : <PartChip name={name(id)!} index={index(id)} />)
  const pending = !isJoining && next !== now

  return (
    <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-3 sm:px-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Ваша часть</p>

      {pending ? (
        <>
          {/* Часть и её срок — одна группа: на телефоне они переносятся вместе, а не врозь. */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-2">
            <span className="inline-flex items-center gap-2">
              {chip(now)}
              <span className="text-sm text-neutral-600">до воскресенья</span>
            </span>
            <span aria-hidden="true" className="text-neutral-400">→</span>
            <span className="inline-flex items-center gap-2">
              {chip(next)}
              <span className="text-sm text-neutral-600">с понедельника, {start}</span>
            </span>
          </div>
          <button
            type="button" disabled={busy} className={`mt-3 ${SECONDARY}`}
            onClick={() => act(
              { clubId: club.id, subclubId: now },
              now ? `Переход отменён: остаётесь в части «${name(now)}».` : 'Переход отменён: остаётесь вне частей.',
              club.id,
            )}
          >
            {now ? `Остаться в части «${name(now)}»` : 'Остаться вне частей'}
          </button>
        </>
      ) : (
        <>
          <div className="mt-2.5">
            {index(next) >= 0
              ? chip(next)
              : (
                <p className="text-sm text-neutral-700">
                  {isJoining ? 'Часть пока не выбрана.' : 'Вы пока вне частей — ваши подходы не идут в счёт частей.'}
                </p>
              )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {club.subclubs.filter((s) => s.id !== next).map((s) => (
              <button
                key={s.id} type="button" disabled={busy}
                className={index(next) >= 0 ? SECONDARY : PRIMARY}
                onClick={() => act({ clubId: club.id, subclubId: s.id }, `Готово: с понедельника, ${start} вы в части «${s.name}».`, club.id)}
              >
                {index(next) >= 0 ? `Перейти в часть «${s.name}»` : `В часть «${s.name}»`}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-neutral-500">
            {isJoining
              ? `Часть начнёт действовать вместе с клубом — с понедельника, ${start}.`
              : `Переход — с понедельника, ${start}: эта неделя уже идёт.`}
          </p>
        </>
      )}
    </div>
  )
}

/**
 * Вступление в поделённый клуб: часть выбирается сразу. Раньше выбрать её можно было только
 * после того, как членство начнётся, и новичок вдобавок терял ещё неделю вне частей.
 */
function JoinChooser({ club, start, fromClub, busy, act, onCancel }: {
  club: ClubListItem
  start: string
  fromClub?: ClubListItem
  busy: boolean
  act: Act
  onCancel: () => void
}) {
  return (
    <div className="mt-4 border-t border-neutral-100 pt-4">
      <p className="text-base font-semibold text-neutral-900">За какую часть будете выступать?</p>
      <p className="mt-0.5 text-xs text-neutral-500">
        {fromClub
          ? `Перейдёте из клуба «${fromClub.name}» с понедельника, ${start}.`
          : `Начнёте с понедельника, ${start}: эта неделя уже идёт.`}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {club.subclubs.map((s, i) => {
          const t = partTone(i)
          return (
            <button
              key={s.id} type="button" disabled={busy}
              onClick={() => act({ clubId: club.id, subclubId: s.id }, `Готово: с понедельника, ${start} вы в клубе, часть — «${s.name}».`, club.id)}
              className={`min-h-[4rem] rounded-lg border px-3 py-2.5 text-left transition hover:brightness-95 disabled:opacity-50 ${t.bg} ${t.border}`}
            >
              <span className={`block text-sm font-semibold ${t.text}`}>{s.name}</span>
              <span className={`mt-0.5 block text-xs ${t.soft}`}>
                с {start} — {s.nextMembers} {plural(s.nextMembers, 'человек', 'человека', 'человек')}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-4">
        <button
          type="button" disabled={busy}
          onClick={() => act({ clubId: club.id, subclubId: null }, `Готово: с понедельника, ${start} вы в клубе. Часть можно выбрать в любой момент.`, club.id)}
          className="h-11 px-1 text-sm font-medium text-primary-700 hover:underline disabled:opacity-50"
        >
          Пока без части
        </button>
        <button type="button" onClick={onCancel} className="h-11 px-1 text-sm font-medium text-neutral-600 hover:text-neutral-900">
          Отмена
        </button>
      </div>
    </div>
  )
}
