import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { TrophyIcon } from '@/components/ui/Icons'
import { api } from '@/lib/api'
import { formatSize } from '@/lib/videoCompressCore'

/** Что сейчас выложено. Поля читает и само приложение — их не переименовывать (docs/android.md). */
export type AndroidRelease = {
  versionCode: number
  versionName: string
  minVersionCode: number
  apkUrl: string
  sizeBytes: number
}

/** null — APK на сервер ещё не выкладывали. */
export function useAndroidRelease(enabled = true) {
  return useQuery<AndroidRelease | null>(
    ['android-release'],
    async () => {
      try {
        return (await api.get<AndroidRelease>('/app/android')).data
      } catch (e: any) {
        if (e?.response?.status === 404) return null
        throw e
      }
    },
    { enabled, staleTime: 10 * 60_000, retry: false },
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="flex-shrink-0 h-7 w-7 rounded-full bg-primary-600 text-white text-sm font-semibold flex items-center justify-center">
        {n}
      </div>
      <div className="min-w-0 pb-1">
        <div className="text-sm font-medium text-neutral-900">{title}</div>
        <div className="mt-1 text-sm text-neutral-600 space-y-1.5">{children}</div>
      </div>
    </div>
  )
}

/**
 * Приложение для Android: скачать и поставить.
 *
 * Страница открыта без входа — ссылку на неё пересылают в чат, и человек ставит приложение
 * раньше, чем входит куда-либо. APK раздаётся отсюда, а не из магазина: в Google Play у части
 * участников доступа нет (Huawei без сервисов Google), поэтому и инструкция здесь — про
 * установку файла, со всеми вопросами, которые телефон при этом задаёт.
 */
export default function AppPage() {
  const { data: release, isLoading, isError } = useAndroidRelease()
  const size = release?.sizeBytes ? ` · ${formatSize(release.sizeBytes)}` : ''

  return (
    <div className="min-h-screen bg-neutral-50 px-4 py-10">
      <div className="w-full max-w-lg mx-auto">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-16 w-16 rounded-2xl bg-primary-600 mb-4">
            <TrophyIcon className="h-9 w-9 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900">SportApp для Android</h1>
          <p className="mt-2 text-sm sm:text-base text-neutral-500">
            Видео подхода сжимается телефоном за секунды и отправляется в фоне — даже если свернуть
            приложение или погасить экран.
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-5 sm:p-6">
          {isLoading && <p className="text-sm text-neutral-500 text-center">Загрузка…</p>}
          {isError && (
            <p className="text-sm text-red-600 text-center">Не удалось узнать, какая версия выложена. Обновите страницу.</p>
          )}
          {!isLoading && !isError && !release && (
            <p className="text-sm text-neutral-600 text-center">Приложение ещё не выложено — загляните сюда чуть позже.</p>
          )}
          {release && (
            <>
              <a
                href="/api/v1/app/android/apk"
                className="inline-flex items-center justify-center gap-2 w-full h-12 px-5 text-base font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition"
              >
                Скачать приложение
              </a>
              <p className="mt-2 text-xs text-neutral-500 text-center">Версия {release.versionName}{size} · Android 7.0 и новее</p>
            </>
          )}

          <div className="mt-6 border-t border-neutral-200 pt-5 space-y-4">
            <Step n={1} title="Скачайте файл">
              <p>
                Нажмите «Скачать приложение» на телефоне. Браузер может предупредить, что файл способен
                навредить устройству, — так он говорит про любое приложение не из магазина. Выберите
                «Всё равно скачать».
              </p>
            </Step>
            <Step n={2} title="Установите">
              <p>
                Откройте скачанный файл — из уведомления о загрузке или из «Загрузок». Если телефон
                скажет, что установка из этого источника запрещена, нажмите «Настройки», включите
                «Разрешить из этого источника» и вернитесь назад. Потом — «Установить».
              </p>
              <p>
                Если после разрешения вас вернуло в «Загрузки», нажмите на файл ещё раз.
              </p>
            </Step>
            <Step n={3} title="Войдите">
              <p>
                Тем же способом, что на сайте: через Telegram или Google. Вход откроется в браузере
                и сам вернёт вас в приложение. Подходы, лента и зачёт — общие с сайтом.
              </p>
            </Step>
            <Step n={4} title="Разрешите работу в фоне — если у вас Huawei, Honor или Xiaomi">
              <p>
                Эти телефоны строже всех останавливают свёрнутые приложения. Чтобы отправка не
                обрывалась, разрешите SportApp работать в фоне.
              </p>
              <p>
                <span className="font-medium text-neutral-800">Huawei и Honor:</span> Настройки → Батарея →
                Запуск приложений → SportApp → «Вручную», и включите все три переключателя.
              </p>
              <p>
                <span className="font-medium text-neutral-800">Xiaomi:</span> Настройки → Приложения → SportApp →
                Контроль активности → «Нет ограничений».
              </p>
            </Step>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-neutral-200 bg-white shadow-sm p-5 sm:p-6 space-y-3 text-sm text-neutral-600">
          <p>
            <span className="font-medium text-neutral-900">Что в приложении.</span> Запись подходов с видео,
            ваш дневник, лента с реакциями и комментариями и таблица недели. Клубы, статистика и разбор
            недели — здесь, на сайте.
          </p>
          <p>
            <span className="font-medium text-neutral-900">Обновления.</span> Когда выйдет новая версия,
            приложение само скажет об этом и даст ссылку. Новая ставится поверх старой — подходы и вход
            сохранятся.
          </p>
          <p>
            <span className="font-medium text-neutral-900">iPhone.</span> Для него приложения нет —
            записывайте подходы на сайте.
          </p>
        </div>

        <p className="mt-6 text-center text-sm">
          <Link to="/log" className="text-primary-600 hover:underline">← На сайт</Link>
        </p>
      </div>
    </div>
  )
}
