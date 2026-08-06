import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from 'react-query'
import { api } from '@/lib/api'
import type { FeedItem, ReactionType, SetComment } from '@/types'

/**
 * Реакции, комментарии и жалоба под подходом.
 *
 * Реакция и жалоба разведены намеренно. «Слабовато» — оценка усилия внутри своей компании,
 * жалоба — обращение к администратору о том, что подход нельзя засчитать. Одна кнопка на два
 * смысла превратила бы любой спор о технике в донос, а настоящий донос потеряла бы среди
 * обычных оценок. Поэтому жалоба спрятана в неприметную ссылку: ей пользуются редко.
 */

const REASONS: { code: string; label: string }[] = [
  { code: 'not_full_range', label: 'Не полная амплитуда' },
  { code: 'technique',      label: 'Нарушена техника' },
  { code: 'wrong_person',   label: 'На видео не тот человек' },
  { code: 'edited_video',   label: 'Видео смонтировано' },
  { code: 'other',          label: 'Другое' },
]

function timeAgo(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'только что'
  if (min < 60) return `${min} мин.`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} ч.`
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

export default function SetSocial({ item, meId }: { item: FeedItem; meId?: number }) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [reporting, setReporting] = useState(false)
  const [reported, setReported] = useState(false)
  const [reason, setReason] = useState(REASONS[0].code)
  const [reportNote, setReportNote] = useState('')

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

        {!item.isMine && !reported && (
          <button type="button" onClick={() => setReporting((v) => !v)}
                  className="ml-auto text-xs text-neutral-400 hover:text-red-600 transition">
            Пожаловаться
          </button>
        )}
        {reported && <span className="ml-auto text-xs text-neutral-400">жалоба отправлена</span>}
      </div>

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
