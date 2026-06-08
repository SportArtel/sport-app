'use client'

import { RequireAdmin } from '@/components/auth/RouteGuards'
import AdminLayout from '@/views/admin/AdminLayout'

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAdmin>
      <AdminLayout>{children}</AdminLayout>
    </RequireAdmin>
  )
}
