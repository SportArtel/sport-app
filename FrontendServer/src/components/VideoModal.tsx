import { useEffect } from 'react'

/**
 * Просмотр видео поверх страницы.
 *
 * Общий для ленты и таблиц зачёта: результат должен быть проверяемым там, где он показан,
 * иначе «18 повторений» остаётся словом, а не доказательством.
 */
export default function VideoModal({
  url, title, subtitle, onClose,
}: {
  url: string
  title: string
  subtitle?: string
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    // Фон не должен прокручиваться под открытым видео.
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="min-w-0 text-white">
            <div className="text-sm font-medium truncate">{title}</div>
            {subtitle && <div className="text-xs text-white/70 truncate">{subtitle}</div>}
          </div>
          <button
            type="button" onClick={onClose}
            className="h-9 px-3 text-sm font-medium rounded-lg bg-white/10 text-white hover:bg-white/20 transition flex-shrink-0"
          >
            Закрыть
          </button>
        </div>
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video src={url} controls autoPlay playsInline className="w-full rounded-xl bg-black max-h-[75vh]" />
      </div>
    </div>
  )
}
