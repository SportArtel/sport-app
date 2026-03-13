import { Link, useLocation } from 'react-router-dom'
import { TrophyIcon, ChartBarIcon, UserIcon } from '@/components/ui/Icons'

export default function BottomNav() {
  const { pathname } = useLocation()

  const links = [
    { to: '/tournaments', label: 'Турниры', icon: TrophyIcon },
    { to: '/top', label: 'Топ', icon: ChartBarIcon },
    { to: '/profile', label: 'Профиль', icon: UserIcon },
  ]

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-neutral-200 lg:static lg:z-auto lg:mt-auto">
      {/* Mobile: vertical icon tabs */}
      <div className="flex lg:hidden">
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
        <span className="text-sm text-neutral-400">SportApp</span>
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
