import { Link } from 'react-router-dom'
import MainLayout from '@/components/layout/MainLayout'
import AwardCeremony from '@/components/AwardCeremony'
import FeedList from '@/components/FeedList'

/**
 * Лента подходов — главная страница.
 *
 * Год группа выкладывала видео в телеграм-канал, и держало людей именно это: видно, что
 * остальные занимаются. Таблица недели показывает итог, но не показывает, что происходит
 * прямо сейчас, — поэтому на входе лента, а не зачёт.
 *
 * Запись подхода при этом остаётся первым действием на экране: ради неё сюда и заходят.
 */
export default function FeedPage() {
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

      <FeedList
        withRecaps
        empty={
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
        }
      />
    </MainLayout>
  )
}
