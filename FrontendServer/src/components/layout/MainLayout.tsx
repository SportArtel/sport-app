import { ReactNode } from 'react'
import Navbar from './Navbar'
import BottomNav from './BottomNav'

interface MainLayoutProps {
  children: ReactNode
  userName?: string
  userAvatar?: string
}

export default function MainLayout({ children, userName, userAvatar }: MainLayoutProps) {
  return (
    <div className="min-h-screen bg-neutral-50">
      <Navbar userName={userName} userAvatar={userAvatar} />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 sm:pb-10">
        {children}
      </main>
      <BottomNav />
    </div>
  )
}
