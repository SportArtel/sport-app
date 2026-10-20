import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import AuthPage from '@/pages/AuthPage'
import AuthCallbackPage from '@/pages/AuthCallbackPage'
import OnboardingPage from '@/pages/OnboardingPage'
import TournamentsPage from '@/pages/TournamentsPage'
import TournamentFinishedPage from '@/pages/TournamentFinishedPage'
import TopParticipantsPage from '@/pages/TopParticipantsPage'
import StatsPage from '@/pages/StatsPage'
import LogPage from '@/pages/LogPage'
import FeedPage from '@/pages/FeedPage'
import HelpPage from '@/pages/HelpPage'
import WeeklyPage from '@/pages/WeeklyPage'
import RecapPage from '@/pages/RecapPage'
import ClubsPage from '@/pages/ClubsPage'
import ProofViewPage from '@/pages/ProofViewPage'
import ProfilePage from '@/pages/ProfilePage'
import UserPage from '@/pages/UserPage'
import AppPage from '@/pages/AppPage'
import AdminLayout from '@/pages/admin/AdminLayout'
import AdminDashboardPage from '@/pages/admin/AdminDashboardPage'
import AdminUsersPage from '@/pages/admin/AdminUsersPage'
import AdminUserDetailPage from '@/pages/admin/AdminUserDetailPage'
import AdminExercisesPage from '@/pages/admin/AdminExercisesPage'
import AdminClubsPage from '@/pages/admin/AdminClubsPage'
import AdminClubRequestsPage from '@/pages/admin/AdminClubRequestsPage'
import AdminModerationPage from '@/pages/admin/AdminModerationPage'

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="h-6 w-6 rounded-full border-2 border-primary-600 border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/auth" replace />
  }

  // If user has no display name yet, send to onboarding (except if already there)
  return <>{children}</>
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="h-6 w-6 rounded-full border-2 border-primary-600 border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!user) return <Navigate to="/auth" replace />
  if (user.role !== 'admin' && user.role !== 'superuser') return <Navigate to="/tournaments" replace />

  return <>{children}</>
}

function RequireOnboarded({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="h-6 w-6 rounded-full border-2 border-primary-600 border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!user) return <Navigate to="/auth" replace />
  if (!user.displayName) return <Navigate to="/onboarding" replace />

  return <>{children}</>
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public */}
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        {/* Скачать приложение для Android — без входа: ссылку пересылают в чат. */}
        <Route path="/app" element={<AppPage />} />

        {/* Auth required but onboarding not required */}
        <Route path="/onboarding" element={
          <RequireAuth><OnboardingPage /></RequireAuth>
        } />

        {/* Auth + onboarding required */}
        <Route path="/tournaments" element={
          <RequireOnboarded><TournamentsPage /></RequireOnboarded>
        } />
        <Route path="/tournaments/:id/upcoming" element={<Navigate to="/weekly" replace />} />
        <Route path="/tournaments/:id/active" element={<Navigate to="/weekly" replace />} />
        <Route path="/tournaments/:id/participate" element={<Navigate to="/log" replace />} />
        <Route path="/tournaments/:id/finished" element={
          <RequireOnboarded><TournamentFinishedPage /></RequireOnboarded>
        } />
        <Route path="/top" element={
          <RequireOnboarded><TopParticipantsPage /></RequireOnboarded>
        } />
        <Route path="/stats" element={
          <RequireOnboarded><StatsPage /></RequireOnboarded>
        } />
        <Route path="/log" element={
          <RequireOnboarded><LogPage /></RequireOnboarded>
        } />
        <Route path="/feed" element={
          <RequireOnboarded><FeedPage /></RequireOnboarded>
        } />
        <Route path="/help" element={
          <RequireOnboarded><HelpPage /></RequireOnboarded>
        } />
        <Route path="/weekly" element={
          <RequireOnboarded><WeeklyPage /></RequireOnboarded>
        } />
        {/* Разбор недели — документ с постоянным адресом: на него ссылается лента,
            и к нему возвращаются через месяцы. Поэтому ключ недели в пути, а не смещение. */}
        <Route path="/recap/:week" element={
          <RequireOnboarded><RecapPage /></RequireOnboarded>
        } />
        <Route path="/clubs" element={
          <RequireOnboarded><ClubsPage /></RequireOnboarded>
        } />
        <Route path="/results/:resultId/proof" element={
          <RequireOnboarded><ProofViewPage /></RequireOnboarded>
        } />
        <Route path="/profile" element={
          <RequireOnboarded><ProfilePage /></RequireOnboarded>
        } />
        {/* Страница участника: на неё ведут имя в ленте, в «Топе» и под видео в телеграм-группе. */}
        <Route path="/users/:userId" element={
          <RequireOnboarded><UserPage /></RequireOnboarded>
        } />

        {/* Admin panel */}
        <Route path="/admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
          <Route index element={<AdminDashboardPage />} />
          {/* Управления турнирами больше нет: архив открыт всем по /tournaments. */}
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="users/:userId" element={<AdminUserDetailPage />} />
          <Route path="exercises" element={<AdminExercisesPage />} />
          <Route path="clubs" element={<AdminClubsPage />} />
          <Route path="club-requests" element={<AdminClubRequestsPage />} />
          <Route path="moderation" element={<AdminModerationPage />} />
        </Route>

        {/* Лента — точка входа: она показывает, что происходит сейчас, и с неё
            один шаг до записи подхода. */}
        <Route path="/" element={<Navigate to="/feed" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
