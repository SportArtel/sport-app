import { TrophyIcon, ChartBarIcon, UserIcon, CameraIcon, ListIcon, QuestionIcon } from '@/components/ui/Icons'

/**
 * Состав навигации — один список на обе полосы.
 *
 * На ПК ссылки живут в верхней шапке, на телефоне — в нижней панели. Раньше состав был
 * записан дважды, и любое изменение приходилось вносить в двух местах.
 *
 * «Профиля» здесь нет намеренно: в шапке справа уже стоит аватарка с именем, и она ведёт
 * туда же. Дублировать её вкладкой значит занять место, которого не хватает «Помощи».
 */
export const NAV_LINKS = [
  { to: '/feed',    label: 'Лента',      icon: ListIcon },
  { to: '/log',     label: 'Записать',   icon: CameraIcon },
  { to: '/weekly',  label: 'Неделя',     icon: TrophyIcon },
  { to: '/clubs',   label: 'Клубы',      icon: UserIcon },
  { to: '/stats',   label: 'Статистика', icon: ChartBarIcon },
] as const

export const HELP_LINK = { to: '/help', label: 'Помощь', icon: QuestionIcon } as const

export const TELEGRAM_URL = 'https://t.me/fizkultura_vmeste_app'
