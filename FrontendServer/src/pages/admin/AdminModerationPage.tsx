import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import type { PaginatedResponse } from '@/types'

interface ReportItem {
  id: number
  status: string
  reasonCode: string
  comment: string | null
  reporter: { id: number; displayName: string } | null
  result: { id: number; userId: number; tournamentId: number }
  createdAt: string
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' })
}

export default function AdminModerationPage() {
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery<PaginatedResponse<ReportItem>>(['admin-reports'], async () => {
    const res = await api.get('/admin/reports', { params: { limit: 100 } })
    return res.data
  })

  const pendingCount = data?.items.filter((r) => r.status === 'pending').length ?? 0

  return (
    <>
      <header className="h-16 border-b border-neutral-200 bg-white flex items-center justify-between px-6">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900">Модерация</h1>
        {pendingCount > 0 && (
          <span className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium bg-red-100 text-red-700">{pendingCount} жалоб на рассмотрении</span>
        )}
      </header>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-4">
        {isLoading && <div className="text-center text-neutral-500 py-8">Загрузка...</div>}
        {data?.items.length === 0 && <div className="text-center text-neutral-500 py-8">Жалоб нет</div>}
        {data?.items.map((report) => (
          <ReportCard key={report.id} report={report} queryClient={queryClient} />
        ))}
      </div>
    </>
  )
}

function ReportCard({ report, queryClient }: { report: ReportItem; queryClient: ReturnType<typeof useQueryClient> }) {
  const [adjustValue, setAdjustValue] = useState<string>('')
  const isResolved = report.status !== 'pending'

  const reviewMut = useMutation(
    async (payload: { decision: string; resolution?: string; actions?: unknown[] }) => {
      await api.post(`/admin/reports/${report.id}/review`, payload)
    },
    { onSuccess: () => queryClient.invalidateQueries(['admin-reports']) },
  )

  const banMut = useMutation(
    async () => {
      await api.post(`/admin/users/${report.result.userId}/ban`, { reason: `Жалоба #${report.id}: ${report.reasonCode}` })
    },
    { onSuccess: () => queryClient.invalidateQueries(['admin-reports']) },
  )

  const handleAdjust = () => {
    const val = parseInt(adjustValue, 10)
    if (isNaN(val) || val < 0) return
    reviewMut.mutate({
      decision: 'adjust',
      resolution: `Повторения скорректированы до ${val}`,
      actions: [{ type: 'ADJUST_RESULT', resultId: report.result.id, finalRepetitions: val, reason: report.reasonCode }],
    })
  }

  const handleReject = () => {
    reviewMut.mutate({ decision: 'reject', resolution: 'Жалоба отклонена' })
  }

  return (
    <div className={`rounded-xl border border-neutral-200 bg-white shadow-sm p-5 ${isResolved ? 'opacity-75' : ''}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
              report.status === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
            }`}>
              {report.status === 'pending' ? 'На рассмотрении' : 'Решена'}
            </span>
            <span className="text-xs text-neutral-500">Жалоба #{report.id} &middot; {formatDate(report.createdAt)}</span>
          </div>

          <div className="flex items-center gap-3 mb-3">
            <p className="text-sm text-neutral-700">
              <span className="font-medium text-neutral-900">{report.reporter?.displayName ?? 'Аноним'}</span> пожаловался на результат
              {' '}<Link to={`/admin/users/${report.result.userId}`} className="font-medium text-primary-600 hover:text-primary-700 underline underline-offset-4">пользователя #{report.result.userId}</Link>
            </p>
          </div>

          <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-3 mb-3">
            <p className="text-xs text-neutral-500 mb-1">Причина</p>
            <p className="text-sm text-neutral-900">{report.reasonCode}</p>
            {report.comment && (
              <>
                <p className="text-xs text-neutral-500 mt-2 mb-1">Комментарий</p>
                <p className="text-sm text-neutral-700">{report.comment}</p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Actions - only for pending reports */}
      {!isResolved && (
        <div className="mt-4 pt-4 border-t border-neutral-200">
          <h4 className="text-sm font-medium text-neutral-900 mb-3">Решение</h4>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-neutral-500">Скорректировать повторения</label>
              <input
                type="number"
                value={adjustValue}
                onChange={(e) => setAdjustValue(e.target.value)}
                className="h-9 w-28 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              />
            </div>
            <button
              onClick={handleAdjust}
              disabled={!adjustValue || reviewMut.isLoading}
              className="inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition disabled:opacity-50"
            >
              Снизить повторения
            </button>
            <button
              onClick={() => banMut.mutate()}
              disabled={banMut.isLoading}
              className="inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition disabled:opacity-50"
            >
              <svg className="h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 0 0 5.636 5.636m12.728 12.728A9 9 0 0 1 5.636 5.636m12.728 12.728L5.636 5.636" /></svg>
              Забанить участника
            </button>
            <button
              onClick={handleReject}
              disabled={reviewMut.isLoading}
              className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-neutral-200 bg-white text-neutral-700 text-sm font-medium hover:bg-neutral-50 transition disabled:opacity-50"
            >
              Отклонить жалобу
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
