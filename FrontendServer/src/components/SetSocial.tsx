import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import MoveSetForm, { moveNotice } from '@/components/MoveSetForm'
import type { FeedItem, ReactionType, SetComment } from '@/types'
import { freeResultLabel } from '@/types'

/**
 * Реакции, комментарии, перенос и удаление своего подхода, жалоба на чужой.
 *
 * Реакция и жалоба разведены намеренно. «Слабовато» — оценка усилия внутри своей компании,
 * жалоба — обращение к администратору о том, что подход нельзя засчитать. Одна кнопка на два
 * смысла превратила бы любой спор о технике в донос, а настоящий донос потеряла бы среди
 * обычных оценок. Поэтому жалоба спрятана в неприметную ссылку: ей пользуются редко.
 *
 * Удаление своего подхода стоит в том же углу карточки, что и жалоба на чужой: у каждого
 * подхода ровно одно действие «что-то здесь не так», и оно на месте. Раньше удаление жило
 * только внутри табличного вида графика в дневнике — человек, выложивший дубль, искал его
 * там, где видел лишнее видео, то есть в ленте, и не находил.
 *
 * Рядом с ним — перенос в другое упражнение, и стоит он левее удаления намеренно. Ошибка
 * разделом видна как раз в ленте («подтягивания в отжиманиях»), и до сих пор она чинилась
 * единственной кнопкой, которая здесь была: удалить и залить видео заново. Кто увидел одну,
 * должен увидеть и вторую — иначе исправление опечатки стоит целого подхода.
 */

const REASONS: { code: string; label: string }[] = [
  { code: 'not_full_range', label: 'Не полная амплитуда' },
  { code: 'technique',      label: 'Нарушена техника' },
  { code: 'wrong_person',   label: 'На видео не тот человек' },
  { code: 'edited_video',   label: 'Видео смонтировано' },
  { code: 'other',          label: 'Другое' },
]

type ModerationResult = {
  week: string
  /** null — неделя ещё идёт, медалей за неё не выдавали. */
  awards: { granted: number; revoked: number; weeks: number } | null
}

/**
 * Что сказать администратору после снятия.
 *
 * Медали закрытых недель пересчитываются автоматически, но молчать об этом нельзя: одно
 * снятие может переставить чужие награды, в том числе за недели после той, из которой убрали
 * подход, — уровень человека считается по прошлым неделям.
 */
function moderationNotice({ week, awards }: ModerationResult): string {
  if (!awards) return 'Подход снят. Неделя ещё идёт — медали за неё пока не выдавались.'
  if (awards.weeks === 0) return `Подход снят. Медали за неделю ${week} не изменились.`

  const parts = []
  if (awards.revoked > 0) parts.push(`отобрано ${awards.revoked}`)
  if (awards.granted > 0) parts.push(`начислено ${awards.granted}`)
  return `Подход снят. Медали пересчитаны за ${plural(awards.weeks, 'неделю', 'недели', 'недель')}: ${parts.join(', ')}.`
}

/** «1 неделю», «2 недели», «5 недель» — иначе счётчик режет глаз в самом важном сообщении. */
function plural(n: number, one: string, few: string, many: string): string {
  const mod100 = n % 100
  const mod10 = n % 10
  if (mod100 >= 11 && mod100 <= 14) return `${n} ${many}`
  if (mod10 === 1) return `${n} ${one}`
  if (mod10 >= 2 && mod10 <= 4) return `${n} ${few}`
  return `${n} ${many}`
}

function timeAgo(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'только что'
  if (min < 60) return `${min} мин.`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} ч.`
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

export default function SetSocial({ item, meId, onRemoved, onModerated }: {
  item: FeedItem; meId?: number
  /** Подход удалён — карточку надо убрать с экрана, не дожидаясь перезагрузки ленты. */
  onRemoved?: (setId: number) => void
  /** Подход снят администратором: на месте карточки остаётся объяснение, а не пустота. */
  onModerated?: (setId: number, notice: string) => void
}) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [reporting, setReporting] = useState(false)
  const [reported, setReported] = useState(false)
  const [reason, setReason] = useState(REASONS[0].code)
  const [reportNote, setReportNote] = useState('')
  const [removing, setRemoving] = useState(false)
  const [moving, setMoving] = useState(false)
  // Перенос не убирает карточку: она остаётся на месте и после обновления ленты показывает
  // уже новое упражнение. Строчка под ней говорит, что именно произошло, — без неё
  // изменившееся название читается как сбой.
  const [moved, setMoved] = useState<string | null>(null)
  const [moderating, setModerating] = useState(false)
  const [moderationReason, setModerationReason] = useState('')

  const isAdmin = user?.role === 'admin' || user?.role === 'superuser'

  // Считаем локально от того, что пришло с лентой: перезапрашивать всю ленту ради одного
  // нажатия — это перерисовка экрана под пальцем у человека, который просто ставит лайк.
  const [mine, setMine] = useState<ReactionType | null>(item.myReaction)
  const [likes, setLikes] = useState(item.likes)
  const [weak, setWeak] = useState(item.weak)

  const react = useMutation(
    async (type: ReactionType | null) => (await api.put(`/sets/${item.id}/reaction`, { type })).data,
    {
      onSuccess: (d) => { setLikes(d.likes); setWeak(d.weak); setMine(d.myReaction) },
    },
  )

  const { data: comments } = useQuery<{ items: SetComment[] }>(
    ['set-comments', item.id],
    async () => (await api.get(`/sets/${item.id}/comments`)).data,
    { enabled: open },
  )

  const addComment = useMutation(
    async () => (await api.post(`/sets/${item.id}/comments`, { text: text.trim() })).data,
    { onSuccess: () => { setText(''); qc.invalidateQueries(['set-comments', item.id]) } },
  )

  const removeComment = useMutation(
    async (id: number) => api.delete(`/comments/${id}`),
    { onSuccess: () => qc.invalidateQueries(['set-comments', item.id]) },
  )

  const report = useMutation(
    async () => api.post(`/sets/${item.id}/report`, { reasonCode: reason, comment: reportNote.trim() || undefined }),
    { onSuccess: () => { setReporting(false); setReported(true); setReportNote('') } },
  )

  const remove = useMutation(
    async () => api.delete(`/me/workouts/${item.id}`),
    {
      onSuccess: () => {
        setRemoving(false)
        onRemoved?.(item.id)
        // Удаление подхода двигает не только свою карточку: зачётным за неделю становится
        // другой подход, меняются прирост и таблица. Перезапрашиваем то, что от него зависит.
        qc.invalidateQueries(['feed'])
        qc.invalidateQueries(['workouts'])
        qc.invalidateQueries(['weekly'])
      },
    },
  )

  const moderate = useMutation(
    async () => (await api.delete(`/admin/sets/${item.id}`, { data: { reason: moderationReason.trim() } })).data,
    {
      onSuccess: (d: ModerationResult) => {
        setModerating(false)
        onModerated?.(item.id, moderationNotice(d))
        qc.invalidateQueries(['workouts'])
        qc.invalidateQueries(['weekly'])
      },
    },
  )

  const toggle = (type: ReactionType) => react.mutate(mine === type ? null : type)
  const btn = (active: boolean) =>
    `inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-lg border transition ${
      active ? 'bg-primary-50 border-primary-200 text-primary-700' : 'bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-50'
    }`

  const count = comments?.items.length ?? item.comments

  return (
    <div className="mt-3 pt-3 border-t border-neutral-100">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => toggle('LIKE')} disabled={react.isLoading}
                className={btn(mine === 'LIKE')} title="Хорошо">
          👍 {likes > 0 && <span className="tabular-nums">{likes}</span>}
        </button>
        <button type="button" onClick={() => toggle('WEAK')} disabled={react.isLoading}
                className={btn(mine === 'WEAK')} title="Слабовато">
          👎 {weak > 0 && <span className="tabular-nums">{weak}</span>}
        </button>
        <button type="button" onClick={() => setOpen((v) => !v)} className={btn(open)}>
          💬 {count > 0 ? <span className="tabular-nums">{count}</span> : 'Комментировать'}
        </button>

        <div className="ml-auto flex items-center gap-3">
          {/* Свой подход закрытой недели заморожен — менять его нечем, и кнопок нет. Подход из
              «Разного» перенести некуда: зачётным упражнениям нужно число, а у него слова. */}
          {item.isMine && item.editable && item.exercise.measurement !== 'FREE' && (
            <button type="button" onClick={() => { setMoving((v) => !v); setRemoving(false) }}
                    className="text-xs text-neutral-400 hover:text-primary-600 transition">
              Не то упражнение
            </button>
          )}
          {item.isMine && item.editable && (
            <button type="button" onClick={() => { setRemoving((v) => !v); setMoving(false) }}
                    className="text-xs text-neutral-400 hover:text-red-600 transition">
              Удалить
            </button>
          )}
          {!item.isMine && !reported && (
            <button type="button" onClick={() => setReporting((v) => !v)}
                    className="text-xs text-neutral-400 hover:text-red-600 transition">
              Пожаловаться
            </button>
          )}
          {reported && <span className="text-xs text-neutral-400">жалоба отправлена</span>}
          {/* Администратор снимает чужой подход из той же карточки, где его видит: отдельный
              экран модерации заставлял бы искать подход по номеру после того, как он уже
              найден глазами. */}
          {isAdmin && !item.isMine && (
            <button type="button" onClick={() => setModerating((v) => !v)}
                    className="text-xs text-amber-600 hover:text-amber-800 transition">
              Снять
            </button>
          )}
        </div>
      </div>

      {moderating && (
        <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
          <p className="text-xs text-amber-900">
            Снять чужой подход. Он перестанет считаться в зачёте и пропадёт из ленты, видео
            будет стёрто с сервера. Запись останется — автор увидит её вместе с причиной,
            а действие попадёт в журнал администратора. Медали закрытых недель пересчитаются
            сами, включая недели после этой: уровень считается по прошлым результатам.
          </p>
          <input value={moderationReason} onChange={(e) => setModerationReason(e.target.value)} maxLength={500}
                 placeholder="Причина — её увидит автор"
                 className="h-9 w-full rounded-lg border border-amber-300 px-2 text-sm" />
          {moderate.isError && (
            <p className="text-xs text-red-700">Не удалось снять подход. Попробуйте ещё раз.</p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => moderate.mutate()}
                    disabled={!moderationReason.trim() || moderate.isLoading}
                    className="h-9 px-3 text-xs font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition disabled:opacity-40">
              {moderate.isLoading ? 'Снимаем…' : 'Снять подход'}
            </button>
            <button type="button" onClick={() => setModerating(false)}
                    className="h-9 px-3 text-xs font-medium rounded-lg bg-white border border-neutral-200 hover:bg-neutral-50 transition">
              Отмена
            </button>
          </div>
        </div>
      )}

      {moving && (
        <div className="mt-3">
          <MoveSetForm
            setId={item.id}
            exerciseId={item.exercise.id}
            repetitions={item.repetitions}
            measurement={item.exercise.measurement}
            weekBest={item.weekBest}
            onCancel={() => setMoving(false)}
            onMoved={(target, result) => { setMoving(false); setMoved(moveNotice(target, result)) }}
          />
        </div>
      )}

      {moved && (
        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          {moved}
        </p>
      )}

      {/* Видео стирается с сервера безвозвратно, поэтому спрашиваем прямо в карточке и
          называем последствие для зачёта: удалить лишний дубль и удалить свой лучший подход
          недели — разные по цене поступки, и человек должен различать их до нажатия. */}
      {removing && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
          <p className="text-xs text-red-900">
            {/* У «Разного» числа нет — называем подход его же словами. */}
            Удалить подход <b>{item.exercise.measurement === 'FREE' ? freeResultLabel(item) : item.repetitions}</b> вместе
            с {item.mediaKind === 'photo' ? 'фото' : 'видео'}? Файл сотрётся с сервера, вернуть его будет нельзя.
          </p>
          {item.weekBest && (
            <p className="text-xs text-red-900">
              Это ваш лучший подход недели — сейчас в зачёт идёт именно он. После удаления
              зачётным станет следующий по величине.
            </p>
          )}
          {remove.isError && (
            <p className="text-xs text-red-700">Не удалось удалить. Попробуйте ещё раз.</p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => remove.mutate()} disabled={remove.isLoading}
                    className="h-9 px-3 text-xs font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 transition disabled:opacity-50">
              {remove.isLoading ? 'Удаляем…' : 'Удалить'}
            </button>
            <button type="button" onClick={() => setRemoving(false)}
                    className="h-9 px-3 text-xs font-medium rounded-lg bg-white border border-neutral-200 hover:bg-neutral-50 transition">
              Отмена
            </button>
          </div>
        </div>
      )}

      {reporting && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
          <p className="text-xs text-red-900">
            Жалоба уйдёт администратору. Это не то же самое, что «слабовато» — сюда пишут,
            когда подход нельзя засчитать.
          </p>
          <select value={reason} onChange={(e) => setReason(e.target.value)}
                  className="h-9 w-full rounded-lg border border-red-200 px-2 text-sm bg-white">
            {REASONS.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
          </select>
          <input value={reportNote} onChange={(e) => setReportNote(e.target.value)} maxLength={1000}
                 placeholder="Что именно не так (необязательно)"
                 className="h-9 w-full rounded-lg border border-red-200 px-2 text-sm" />
          <div className="flex gap-2">
            <button type="button" onClick={() => report.mutate()} disabled={report.isLoading}
                    className="h-9 px-3 text-xs font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 transition disabled:opacity-50">
              Отправить
            </button>
            <button type="button" onClick={() => setReporting(false)}
                    className="h-9 px-3 text-xs font-medium rounded-lg bg-white border border-neutral-200 hover:bg-neutral-50 transition">
              Отмена
            </button>
          </div>
        </div>
      )}

      {open && (
        <div className="mt-3 space-y-2">
          {comments?.items.map((c) => (
            <div key={c.id} className="flex items-start gap-2">
              <img src={c.user.avatarUrl ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(c.user.displayName)}&background=e7e5e4&color=57534e&size=28`}
                   alt="" className="h-7 w-7 rounded-full object-cover flex-shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-medium text-neutral-900">{c.user.displayName}</span>
                  <span className="text-xs text-neutral-400">{timeAgo(c.createdAt)}</span>
                  {c.user.id === meId && (
                    <button type="button" onClick={() => removeComment.mutate(c.id)}
                            className="ml-auto text-xs text-neutral-400 hover:text-red-600 transition">
                      удалить
                    </button>
                  )}
                </div>
                <p className="text-sm text-neutral-700 whitespace-pre-wrap break-words">{c.text}</p>
              </div>
            </div>
          ))}
          {comments && comments.items.length === 0 && (
            <p className="text-xs text-neutral-400">Комментариев пока нет.</p>
          )}

          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) addComment.mutate() }}
                className="flex gap-2 pt-1">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
                   placeholder="Написать комментарий"
                   className="h-9 flex-1 min-w-0 rounded-lg border border-neutral-200 px-3 text-sm" />
            <button type="submit" disabled={!text.trim() || addComment.isLoading}
                    className="h-9 px-3 text-xs font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition disabled:opacity-40">
              Отправить
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
