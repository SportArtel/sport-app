import { Link } from 'react-router-dom'
import { TrophyIcon } from '@/components/ui/Icons'

interface NavbarProps {
  userName?: string
  userAvatar?: string
}

export default function Navbar({ userName = 'Иван Иванов', userAvatar }: NavbarProps) {
  const avatarSrc =
    userAvatar ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(userName)}&background=0284c7&color=fff&size=32`

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-neutral-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
        <Link to="/tournaments" className="flex items-center gap-2.5">
          <div className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-primary-600 flex-shrink-0">
            <TrophyIcon className="h-4 w-4 text-white" />
          </div>
          <span className="font-semibold text-neutral-900 hidden sm:inline">SportApp</span>
        </Link>

        <Link
          to="/profile"
          className="flex items-center gap-2 text-neutral-700 hover:text-neutral-900 transition"
        >
          <img
            src={avatarSrc}
            alt={userName}
            className="h-8 w-8 rounded-full object-cover"
          />
          <span className="text-sm font-medium hidden sm:inline">{userName}</span>
        </Link>
      </div>
    </header>
  )
}
