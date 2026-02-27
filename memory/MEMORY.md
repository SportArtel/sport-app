# Sport Project Memory

## Project Structure
- `/backend/` — NestJS/Fastify backend (modular monolith)
- `/FrontendServer/` — Vite + React + TypeScript + TailwindCSS frontend
- `/my_files/layout/` — HTML-шаблоны (источник дизайна)
- `/my_files/description/` — Архитектурная документация

## FrontendServer (создан)
- **Stack:** Vite, React 18, TypeScript, TailwindCSS, React Router v6, React Query, Axios
- **Port:** 3000 (proxy /api → localhost:4000)
- **Primary colors:** primary-500: #0ea5e9, primary-600: #0284c7, primary-700: #0369a1

### Pages (src/pages/)
- AuthPage — OAuth вход (Telegram, Google)
- OnboardingPage — заполнение профиля
- TournamentsPage — список с табами (upcoming/active/finished)
- TournamentUpcomingPage — детали предстоящего турнира + таймер
- TournamentActivePage — детали активного + счёт в реальном времени
- TournamentFinishedPage — итоги + полная таблица рейтинга
- TournamentParticipationPage — форма отправки результата + видео
- TopParticipantsPage — лидерборд с табами (weekly/monthly/alltime)
- ProofViewPage — просмотр доказательства + лайк/дизлайк + модалки жалоб

### Components
- `layout/Navbar` — sticky header с логотипом и аватаром
- `layout/BottomNav` — мобильная нижняя навигация (sm:hidden)
- `layout/MainLayout` — обёртка с Navbar + BottomNav
- `ui/Icons` — все SVG иконки как React компоненты

### Key Conventions
- Команда A = синяя (blue-600), Команда Б = красная (red-600)
- Статус активного турнира — зелёный (emerald) с animate-pulse
- Карточки: rounded-xl border border-neutral-200 bg-white shadow-sm
- Mobile-first: pb-24 sm:pb-10 для отступа от BottomNav
- Моковые данные прямо в компонентах — заменять на API вызовы

## Architecture (from architecture.md)
- Backend API: Node.js + Fastify + PostgreSQL + Prisma + JWT
- Frontend Server: React build (Vite) — рендерит страницы + прокси к API
- Разделение: Frontend Server не содержит бизнес-логики, только UI
