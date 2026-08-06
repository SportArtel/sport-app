import { Link, useLocation } from 'react-router-dom'
import { TrophyIcon, ChatBubbleIcon } from '@/components/ui/Icons'
import { useAuth } from '@/context/AuthContext'
import { NAV_LINKS, HELP_LINK, TELEGRAM_URL } from './navLinks'

interface NavbarProps {
  userName?: string
  userAvatar?: string
}

/**
 * Шапка. На ПК она же и навигация.
 *
 * Раньше на большом экране было две полосы: шапка сверху и меню в подвале. Подвал —
 * обычный элемент потока, поэтому на длинных страницах он уезжал под контент, и до
 * навигации приходилось долистывать. Шапка закреплена (sticky), поэтому ссылки в ней
 * доступны всегда.
 *
 * На телефоне ссылки остаются в нижней панели: там до них ближе большим пальцем.
 */
export default function Navbar({ userName, userAvatar }: NavbarProps) {
  const { user } = useAuth()
  const { pathname } = useLocation()

  const displayName = userName ?? user?.displayName ?? 'Пользователь'
  const avatarSrc =
    userAvatar ??
    user?.avatarUrl ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0284c7&color=fff&size=32`

  const isAdmin = user?.role === 'admin' || user?.role === 'superuser'
  const linkClass = (to: string) =>
    `flex items-center gap-1.5 text-sm font-medium whitespace-nowrap transition ${
      pathname.startsWith(to) ? 'text-primary-600' : 'text-neutral-500 hover:text-neutral-900'
    }`

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-neutral-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center gap-4">
        <Link to="/feed" className="flex items-center gap-2.5 flex-shrink-0">
          <div className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-primary-600 flex-shrink-0">
            <TrophyIcon className="h-4 w-4 text-white" />
          </div>
          <span className="font-semibold text-neutral-900 hidden sm:inline lg:hidden xl:inline">SportApp</span>
        </Link>

        {/* Навигация только на большом экране: на телефоне она внизу. */}
        <nav className="hidden lg:flex items-center gap-5 ml-2">
          {NAV_LINKS.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} className={linkClass(to)}>
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3 ml-auto flex-shrink-0">
          <Link to={HELP_LINK.to} className={`hidden lg:flex ${linkClass(HELP_LINK.to)}`}>
            <HELP_LINK.icon className="h-4 w-4" />
            {HELP_LINK.label}
          </Link>

          {/* Подпись прячется на средних экранах — иконки хватает, а место нужнее ссылкам. */}
          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Написать разработчикам"
            className="hidden lg:flex items-center gap-1.5 text-sm font-medium text-neutral-500 hover:text-neutral-900 transition whitespace-nowrap"
          >
            <ChatBubbleIcon className="h-4 w-4" />
            <span className="hidden xl:inline">Связь</span>
          </a>

          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-primary-600 text-white text-xs font-medium hover:bg-primary-700 transition flex-shrink-0"
            >
              <svg className="h-3.5 w-3.5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
              </svg>
              Админ
            </Link>
          )}

          {/* Профиль живёт здесь, а не во вкладках: отдельная вкладка заняла бы место,
              нужное «Помощи», и повторяла бы то же самое действие. */}
          <Link
            to="/profile"
            className={`flex items-center gap-2 transition ${
              pathname.startsWith('/profile') ? 'text-primary-600' : 'text-neutral-700 hover:text-neutral-900'
            }`}
          >
            <img
              src={avatarSrc}
              alt={displayName}
              className={`h-8 w-8 rounded-full object-cover ${
                pathname.startsWith('/profile') ? 'ring-2 ring-primary-500' : ''
              }`}
            />
            <span className="text-sm font-medium hidden sm:inline lg:hidden xl:inline max-w-[8rem] truncate">
              {displayName}
            </span>
          </Link>
        </div>
      </div>
    </header>
  )
}
