import type { Metadata } from 'next'
import Providers from './providers'
import '@/styles/index.css'

export const metadata: Metadata = {
  title: 'SportApp',
  description: 'Team sports tournaments with video proof',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
