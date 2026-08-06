import { Link, useLocation } from 'react-router-dom'
import { TrophyIcon, ChartBarIcon, UserIcon, ChatBubbleIcon, CameraIcon, ListIcon } from '@/components/ui/Icons'

export default function BottomNav() {
  const { pathname } = useLocation()

  // «Топ» из меню убран и переехал в профиль: на телефоне вкладок и так впритык,
  // а медали логичнее смотреть там же, где свои.
  const links = [
    { to: '/feed', label: 'Лента', icon: ListIcon },
    { to: '/log', label: 'Записать', icon: CameraIcon },
    { to: '/weekly', label: 'Неделя', icon: TrophyIcon },
    { to: '/clubs', label: 'Клубы', icon: UserIcon },
    { to: '/stats', label: 'Статистика', icon: ChartBarIcon },
    { to: '/profile', label: 'Профиль', icon: UserIcon },
  ]

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-neutral-200 lg:static lg:z-auto lg:mt-auto">
      {/* Mobile: vertical icon tabs */}
      <div className="flex lg:hidden">
        <a
          href="https://t.me/fizkultura_vmeste_app"
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 flex flex-col items-center justify-center py-2 gap-0.5 text-neutral-400 hover:text-neutral-700 transition"
        >
          <ChatBubbleIcon className="h-5 w-5" />
          <span className="text-xs font-medium">Связь</span>
        </a>
        {links.map(({ to, label, icon: Icon }) => {
          const active = pathname.startsWith(to)
          return (
            <Link
              key={to}
              to={to}
              className={`flex-1 flex flex-col items-center justify-center py-2 gap-0.5 transition ${
                active ? 'text-primary-600' : 'text-neutral-400 hover:text-neutral-700'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-xs font-medium">{label}</span>
            </Link>
          )
        })}
      </div>

      {/* Desktop: horizontal footer */}
      <div className="hidden lg:flex max-w-6xl mx-auto px-8 py-4 items-center justify-between">
        <a
          href="https://t.me/fizkultura_vmeste_app"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-sm font-medium text-neutral-400 hover:text-neutral-700 transition"
        >
          <ChatBubbleIcon className="h-4 w-4" />
          Написать разработчикам
        </a>
        <div className="flex items-center gap-6">
          {links.map(({ to, label, icon: Icon }) => {
            const active = pathname.startsWith(to)
            return (
              <Link
                key={to}
                to={to}
                className={`flex items-center gap-1.5 text-sm font-medium transition ${
                  active ? 'text-primary-600' : 'text-neutral-400 hover:text-neutral-700'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            )
          })}
        </div>
      </div>
    </nav>
  )
}
