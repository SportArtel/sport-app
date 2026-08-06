import { Link, useLocation } from 'react-router-dom'
import { ChatBubbleIcon } from '@/components/ui/Icons'
import { NAV_LINKS, HELP_LINK, TELEGRAM_URL } from './navLinks'

/**
 * Нижняя панель — только для телефона.
 *
 * На большом экране навигация переехала в закреплённую шапку: там она видна всегда,
 * а подвал на длинных страницах уезжал под контент и до него приходилось долистывать.
 *
 * Порядок слева направо повторяет частоту использования: лента, запись, зачёт — каждый
 * день; помощь и связь — редко, поэтому с краю.
 */
export default function BottomNav() {
  const { pathname } = useLocation()

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-neutral-200 lg:hidden">
      <div className="flex">
        {[...NAV_LINKS, HELP_LINK].map(({ to, label, icon: Icon }) => {
          const active = pathname.startsWith(to)
          return (
            <Link
              key={to}
              to={to}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center py-2 gap-0.5 transition ${
                active ? 'text-primary-600' : 'text-neutral-400 hover:text-neutral-700'
              }`}
            >
              <Icon className="h-5 w-5 flex-shrink-0" />
              <span className="text-[10px] font-medium leading-tight truncate max-w-full px-0.5">{label}</span>
            </Link>
          )
        })}
        <a
          href={TELEGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 min-w-0 flex flex-col items-center justify-center py-2 gap-0.5 text-neutral-400 hover:text-neutral-700 transition"
        >
          <ChatBubbleIcon className="h-5 w-5 flex-shrink-0" />
          <span className="text-[10px] font-medium leading-tight truncate max-w-full px-0.5">Связь</span>
        </a>
      </div>
    </nav>
  )
}
