import { Link } from 'react-router-dom'
import { TrophyIcon } from '@/components/ui/Icons'
import { useAuth } from '@/context/AuthContext'

interface NavbarProps {
  userName?: string
  userAvatar?: string
}

export default function Navbar({ userName, userAvatar }: NavbarProps) {
  const { user } = useAuth()

  const displayName = userName ?? user?.displayName ?? 'Пользователь'
  const avatarSrc =
    userAvatar ??
    user?.avatarUrl ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=0284c7&color=fff&size=32`

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-neutral-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
        <Link to="/tournaments" className="flex items-center gap-2.5">
          <div className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-primary-600 flex-shrink-0">
            <TrophyIcon className="h-4 w-4 text-white" />
          </div>
          <span className="font-semibold text-neutral-900 hidden sm:inline">SportApp</span>
        </Link>

        <div className="flex items-center gap-3">
          {(user?.role === 'admin' || user?.role === 'superuser') && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-primary-600 text-white text-xs font-medium hover:bg-primary-700 transition"
            >
              <svg className="h-3.5 w-3.5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
              </svg>
              Админ
            </Link>
          )}
        <Link
          to="/profile"
          className="flex items-center gap-2 text-neutral-700 hover:text-neutral-900 transition"
        >
          <img
            src={avatarSrc}
            alt={displayName}
            className="h-8 w-8 rounded-full object-cover"
          />
          <span className="text-sm font-medium hidden sm:inline">{displayName}</span>
        </Link>
        </div>
      </div>
    </header>
  )
}
