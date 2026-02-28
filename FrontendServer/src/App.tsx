import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import AuthPage from '@/pages/AuthPage'
import OnboardingPage from '@/pages/OnboardingPage'
import TournamentsPage from '@/pages/TournamentsPage'
import TournamentUpcomingPage from '@/pages/TournamentUpcomingPage'
import TournamentActivePage from '@/pages/TournamentActivePage'
import TournamentFinishedPage from '@/pages/TournamentFinishedPage'
import TournamentParticipationPage from '@/pages/TournamentParticipationPage'
import TopParticipantsPage from '@/pages/TopParticipantsPage'
import ProofViewPage from '@/pages/ProofViewPage'
import ProfilePage from '@/pages/ProfilePage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/tournaments" element={<TournamentsPage />} />
        <Route path="/tournaments/:id/upcoming" element={<TournamentUpcomingPage />} />
        <Route path="/tournaments/:id/active" element={<TournamentActivePage />} />
        <Route path="/tournaments/:id/finished" element={<TournamentFinishedPage />} />
        <Route path="/tournaments/:id/participate" element={<TournamentParticipationPage />} />
        <Route path="/top" element={<TopParticipantsPage />} />
        <Route path="/results/:resultId/proof" element={<ProofViewPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/" element={<Navigate to="/tournaments" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
