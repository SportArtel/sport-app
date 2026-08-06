import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useInfiniteQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { FeedItem, FeedResponse } from '@/types'
import { unitLabel } from '@/types'

/**
 * Лента подходов — главная страница.
 *
 * Год группа выкладывала видео в телеграм-канал, и держало людей именно это: видно, что
 * остальные занимаются. Таблица недели показывает итог, но не показывает, что происходит
 * прямо сейчас, — поэтому на входе лента, а не зачёт.
 *
 * Запись подхода при этом остаётся первым действием на экране: ради неё сюда и заходят.
 */

function timeAgo(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'только что'
  if (min < 60) return `${min} мин. назад`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} ч. назад`
  const d = Math.floor(h / 24)
  if (d === 1) return 'вчера'
  if (d < 7) return `${d} дн. назад`
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00:00Z`)
  const today = new Date()
  const isSame = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  const yesterday = new Date(today.getTime() - 86400000)
  if (isSame(d, today)) return 'сегодня'
  if (isSame(d, yesterday)) return 'вчера'
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}

function Badge({ tone, children }: { tone: 'amber' | 'green' | 'neutral'; children: React.ReactNode }) {
  const tones = {
    amber:   'bg-amber-100 text-amber-800',
    green:   'bg-emerald-100 text-emerald-800',
    neutral: 'bg-neutral-100 text-neutral-600',
  }
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  )
}

/** Просмотр видео поверх ленты: уводить со страницы ради одного ролика незачем. */
function VideoModal({ item, onClose }: { item: FeedItem; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    // Фон не должен прокручиваться под открытым видео.
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="min-w-0 text-white">
            <div className="text-sm font-medium truncate">{item.user.displayName}</div>
            <div className="text-xs text-white/70">
              {item.exercise.name} · {item.repetitions} {unitLabel(item.exercise.measurement)} · {dayLabel(item.performedOn)}
            </div>
          </div>
          <button
            type="button" onClick={onClose}
            className="h-9 px-3 text-sm font-medium rounded-lg bg-white/10 text-white hover:bg-white/20 transition flex-shrink-0"
          >
            Закрыть
          </button>
        </div>
        {item.videoUrl && (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video src={item.videoUrl} controls autoPlay playsInline className="w-full rounded-xl bg-black max-h-[75vh]" />
        )}
      </div>
    </div>
  )
}

function Card({ item, meId, onPlay }: { item: FeedItem; meId?: number; onPlay: (i: FeedItem) => void }) {
  const unit = unitLabel(item.exercise.measurement)
  const isMe = item.user.id === meId

  return (
    <article className={`rounded-xl border bg-white shadow-sm p-4 ${isMe ? 'border-primary-200' : 'border-neutral-200'}`}>
      <div className="flex items-start gap-3">
        <img
          src={item.user.avatarUrl ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(item.user.displayName)}&background=e7e5e4&color=57534e&size=40`}
          alt="" className="h-10 w-10 rounded-full object-cover flex-shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-sm font-medium text-neutral-900">
              {item.user.displayName}{isMe && <span className="text-neutral-400"> — вы</span>}
            </span>
            <span className="text-xs text-neutral-500">{timeAgo(item.createdAt)}</span>
          </div>

          <p className="mt-0.5 text-sm text-neutral-600">
            {item.exercise.name} — <b className="text-neutral-900">{item.repetitions}</b> {unit}
            {item.performedOn !== new Date().toISOString().slice(0, 10) && (
              <span className="text-neutral-400"> · {dayLabel(item.performedOn)}</span>
            )}
          </p>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {item.weekBest && <Badge tone="amber">лучший за неделю</Badge>}
            {item.personalRecord && <Badge tone="green">личный рекорд</Badge>}
            {item.gain !== null && (
              <Badge tone="neutral">
                {item.gain > 0 ? `+${item.gain}` : item.gain} к уровню {item.level}
              </Badge>
            )}
            {item.setsThatDay > 1 && <Badge tone="neutral">подходов в этот день: {item.setsThatDay}</Badge>}
          </div>

          {item.note && <p className="mt-2 text-sm text-neutral-500 italic">«{item.note}»</p>}

          <div className="mt-3">
            {item.videoUrl ? (
              <button
                type="button" onClick={() => onPlay(item)}
                className="inline-flex items-center gap-2 h-9 px-3.5 text-sm font-medium rounded-lg bg-neutral-900 text-white hover:bg-neutral-700 transition"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                Смотреть видео
                {item.videoDurationSec && (
                  <span className="text-white/60 font-normal">
                    {Math.floor(item.videoDurationSec / 60)}:{String(item.videoDurationSec % 60).padStart(2, '0')}
                  </span>
                )}
              </button>
            ) : (
              <span className="text-xs text-neutral-400">
                {item.videoExpired ? 'видео удалено по сроку хранения' : 'видео недоступно'}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

export default function FeedPage() {
  const { user } = useAuth()
  const [playing, setPlaying] = useState<FeedItem | null>(null)

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery<FeedResponse>(
    ['feed'],
    async ({ pageParam }) => (await api.get('/feed', { params: { cursor: pageParam, limit: 20 } })).data,
    { getNextPageParam: (last) => last.page.nextCursor ?? undefined },
  )

  const items = data?.pages.flatMap((p) => p.items) ?? []

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-1">Лента</h1>
      <p className="text-sm text-neutral-600 mb-4">
        Кто чем занимался. В зачёт недели идёт лучший подход — он помечен.
      </p>

      <div className="flex flex-wrap gap-2 mb-5">
        <Link
          to="/log"
          className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition"
        >
          Записать подход
        </Link>
        <Link
          to="/weekly"
          className="inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition"
        >
          Соревнование недели
        </Link>
      </div>

      {isLoading && <p className="text-sm text-neutral-500 py-10 text-center">Загрузка…</p>}

      {!isLoading && items.length === 0 && (
        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-6 text-center">
          <p className="text-sm text-neutral-600">
            Пока пусто. Запишите первый подход — он появится здесь, и его увидят остальные.
          </p>
          <Link
            to="/log"
            className="mt-3 inline-flex items-center justify-center h-10 px-4 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition"
          >
            Записать подход
          </Link>
        </div>
      )}

      <div className="space-y-3">
        {items.map((item) => (
          <Card key={item.id} item={item} meId={user?.id} onPlay={setPlaying} />
        ))}
      </div>

      {hasNextPage && (
        <button
          type="button" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}
          className="mt-4 w-full h-10 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition disabled:opacity-50"
        >
          {isFetchingNextPage ? 'Загрузка…' : 'Показать ещё'}
        </button>
      )}

      {playing && <VideoModal item={playing} onClose={() => setPlaying(null)} />}
    </MainLayout>
  )
}
