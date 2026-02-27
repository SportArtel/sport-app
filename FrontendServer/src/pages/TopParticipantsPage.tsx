import { useState } from 'react'
import MainLayout from '@/components/layout/MainLayout'

type LeaderTab = 'weekly' | 'monthly' | 'alltime'

const MOCK_LEADERS = [
  { name: 'Иван Иванов', gold: 5, silver: 3, bronze: 2, trophies: 4, avatarBg: '0284c7' },
  { name: 'Михаил Волков', gold: 4, silver: 5, bronze: 1, trophies: 3, avatarBg: 'dc2626' },
  { name: 'Алексей Смирнов', gold: 3, silver: 2, bronze: 4, trophies: 2, avatarBg: '2563eb' },
  { name: 'Сергей Петров', gold: 2, silver: 4, bronze: 3, trophies: 1, avatarBg: '6b7280' },
  { name: 'Дмитрий Козлов', gold: 2, silver: 2, bronze: 2, trophies: 3, avatarBg: '6b7280' },
  { name: 'Роман Новиков', gold: 1, silver: 3, bronze: 1, trophies: 2, avatarBg: '6b7280' },
  { name: 'Андрей Захаров', gold: 1, silver: 1, bronze: 3, trophies: 1, avatarBg: '6b7280' },
]

const MEDALS_ICONS = ['🥇', '🥈', '🥉']

export default function TopParticipantsPage() {
  const [activeTab, setActiveTab] = useState<LeaderTab>('weekly')

  const tabs: { id: LeaderTab; label: string }[] = [
    { id: 'weekly', label: 'Лидеры недели' },
    { id: 'monthly', label: 'Лидеры месяца' },
    { id: 'alltime', label: 'Топ за всё время' },
  ]

  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-6">
        Топ участников
      </h1>

      {/* Таб-навигация */}
      <div className="flex border-b border-neutral-200 mb-6">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 sm:px-6 pb-3 pt-1 text-sm font-medium border-b-2 transition ${
              activeTab === tab.id
                ? 'border-primary-600 text-primary-600'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Список */}
      <div className="space-y-3 sm:space-y-4">
        {MOCK_LEADERS.map((p, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
            <div className="flex items-center gap-4">
              <div className="flex-shrink-0 w-8 text-center">
                {i < 3 ? (
                  <span className="text-2xl">{MEDALS_ICONS[i]}</span>
                ) : (
                  <span className="text-sm font-semibold text-neutral-500">{i + 1}</span>
                )}
              </div>
              <img
                src={`https://ui-avatars.com/api/?name=${encodeURIComponent(p.name)}&background=${p.avatarBg}&color=fff&size=40`}
                alt={p.name}
                className="h-10 w-10 rounded-full object-cover flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="text-base font-semibold text-neutral-900 truncate">{p.name}</div>
                <div className="flex items-center gap-3 mt-1 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-sm text-neutral-700">
                    🥇 <span className="font-semibold">{p.gold}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm text-neutral-700">
                    🥈 <span className="font-semibold">{p.silver}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm text-neutral-700">
                    🥉 <span className="font-semibold">{p.bronze}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-sm text-neutral-700">
                    🏆 <span className="font-semibold">{p.trophies}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        ))}

        <div className="pt-2">
          <button
            type="button"
            className="inline-flex items-center justify-center gap-2 w-full h-10 px-4 text-sm font-medium rounded-lg bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
          >
            Показать топ 100
            <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </button>
        </div>
      </div>
    </MainLayout>
  )
}
