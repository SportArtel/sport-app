/**
 * Момент закрытия соревновательной недели в местном времени участника.
 *
 * Неделя считается по Гринвичу, потому что участники из разных стран и привязка к чьему-то
 * поясу сделала бы правила неравными. Но человеку нельзя показывать UTC: в Москве неделя
 * закрывается в понедельник 02:59, в Нью-Йорке — в воскресенье 19:59, и без перевода
 * граница превращается в ловушку.
 *
 * Компонент вынесен отдельно намеренно: везде, где появится срок недели, подсказка должна
 * приехать вместе с ним, а не добавляться каждый раз вручную.
 */
export default function WeekDeadline({ endsAt, className }: { endsAt: string; className?: string }) {
  const local = new Date(endsAt).toLocaleString('ru-RU', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  })

  return (
    <p className={className ?? 'text-xs text-neutral-500'}>
      Неделя закроется <span className="font-medium text-neutral-700">{local}</span> по вашему времени
      <span className="text-neutral-400"> (воскресенье 23:59 по Гринвичу — у всех участников одинаково)</span>.
    </p>
  )
}

/** Короткая подпись «через N дн. / N ч.» — для плиток, где нет места на полную фразу. */
export function weekTimeLeft(endsAt: string): string {
  const ms = new Date(endsAt).getTime() - Date.now()
  if (ms <= 0) return 'неделя закрыта'
  const hours = Math.floor(ms / 3_600_000)
  const days = Math.floor(hours / 24)
  if (days > 0) return `осталось ${days} дн. ${hours % 24} ч.`
  return `осталось ${hours} ч.`
}
