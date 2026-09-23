import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useInfiniteQuery, useQuery } from 'react-query'
import MainLayout from '@/components/layout/MainLayout'
import VideoModal from '@/components/VideoModal'
import SetSocial from '@/components/SetSocial'
import AwardCeremony from '@/components/AwardCeremony'
import WeekRecapBlock from '@/components/WeekRecapBlock'
import { api } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { FeedItem, FeedResponse, LatestRecap } from '@/types'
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

function Badge({ tone, children }: { tone: 'amber' | 'green' | 'mint' | 'neutral'; children: React.ReactNode }) {
  const tones = {
    amber:   'bg-amber-100 text-amber-800',
    green:   'bg-emerald-100 text-emerald-800',
    mint:    'bg-emerald-50 text-emerald-700',
    neutral: 'bg-neutral-100 text-neutral-600',
  }
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  )
}

function Card({ item, meId, onPlay, onRemoved, onModerated }: {
  item: FeedItem; meId?: number
  onPlay: (i: FeedItem) => void
  onRemoved: (setId: number) => void
  onModerated: (setId: number, notice: string) => void
}) {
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
            {item.record === 'new' && <Badge tone="green">новый личный рекорд</Badge>}
            {item.record === 'repeat' && <Badge tone="mint">повтор личного рекорда</Badge>}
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

          <SetSocial item={item} meId={meId} onRemoved={onRemoved} onModerated={onModerated} />
        </div>
      </div>
    </article>
  )
}

export default function FeedPage() {
  const { user } = useAuth()
  const [playing, setPlaying] = useState<FeedItem | null>(null)
  // Удалённые прячем сразу, не дожидаясь ответа перезагруженной ленты: иначе карточка
  // ещё несколько секунд стоит на экране, и человек жмёт «Удалить» второй раз.
  const [removed, setRemoved] = useState<number[]>([])
  // Снятое администратором не прячем, а заменяем объяснением: у снятия бывает последствие
  // (медали недели уже розданы), и оно должно остаться на экране, а не мигнуть и исчезнуть.
  const [moderated, setModerated] = useState<Record<number, string>>({})

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery<FeedResponse>(
    ['feed'],
    async ({ pageParam }) => (await api.get('/feed', { params: { cursor: pageParam, limit: 20 } })).data,
    { getNextPageParam: (last) => last.page.nextCursor ?? undefined },
  )

  const items = (data?.pages.flatMap((p) => p.items) ?? []).filter((i) => !removed.includes(i.id))

  /**
   * Последняя закрытая неделя — по ней лента понимает, где проходит граница.
   *
   * Спрашиваем сервер, а не считаем номер недели в браузере: правило подсчёта живёт в
   * `week.service`, границы идут по Гринвичу, и вторая реализация того же правила на клиенте
   * разъехалась бы с первой ровно в новогоднюю неделю.
   */
  const { data: latest } = useQuery<LatestRecap>(
    ['recap', 'latest'],
    async () => (await api.get('/recap/latest')).data,
    { staleTime: 5 * 60_000 },
  )
  const lastClosed = latest?.week?.key ?? null

  /**
   * Где в ленте стоят итоги недели.
   *
   * Блок ставится перед первым подходом своей недели — то есть ровно на стыке двух недель.
   * Отдельный случай — самый верх: если свежайший подход относится уже к закрытой неделе,
   * значит на этой неделе ещё никто не занимался, стык проходит выше всех карточек, и итоги
   * оказываются там, где им и место в понедельник утром.
   *
   * Ключи недель вида `2026-W32` сравниваются как строки: год впереди, номер дополнен нулём.
   */
  const recapBefore = new Map<number, string>()
  items.forEach((item, i) => {
    const week = item.week.key
    if (lastClosed === null || week > lastClosed) return
    if (i === 0 || items[i - 1].week.key !== week) recapBefore.set(i, week)
  })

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

      {/* Вручение — над лентой и только тому, кого наградили. Остальные не видят ничего:
          пустая полоса на месте чужой награды была бы сообщением «ты проиграл». */}
      <AwardCeremony />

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
        {items.map((item, i) => (
          <div key={item.id} className="space-y-3">
            {recapBefore.has(i) && <WeekRecapBlock weekKey={recapBefore.get(i)!} />}
            {moderated[item.id] ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <span className="font-medium">
                  {item.user.displayName} · {item.exercise.name} · {item.repetitions}
                </span>
                <span className="block mt-0.5">{moderated[item.id]}</span>
              </div>
            ) : (
              <Card
                item={item} meId={user?.id} onPlay={setPlaying}
                onRemoved={(id) => setRemoved((prev) => [...prev, id])}
                onModerated={(id, notice) => setModerated((prev) => ({ ...prev, [id]: notice }))}
              />
            )}
          </div>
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

      {playing && (
        <VideoModal
          url={playing.videoUrl!}
          title={playing.user.displayName}
          subtitle={`${playing.exercise.name} · ${playing.repetitions} ${unitLabel(playing.exercise.measurement)} · ${dayLabel(playing.performedOn)}`}
          onClose={() => setPlaying(null)}
        />
      )}
    </MainLayout>
  )
}
