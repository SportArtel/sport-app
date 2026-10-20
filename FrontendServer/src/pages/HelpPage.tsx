import { Link } from 'react-router-dom'
import MainLayout from '@/components/layout/MainLayout'

/**
 * Помощь и сценарии для пробы.
 *
 * Написана как список конкретных действий, а не как описание возможностей: человеку,
 * который зашёл потыкать, нужно понимать что нажать, а не что «система поддерживает».
 */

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

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5">
      <h2 className="text-base font-semibold text-neutral-900">{title}</h2>
      {hint && <p className="mt-1 text-sm text-neutral-600">{hint}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  )
}

export default function HelpPage() {
  return (
    <MainLayout>
      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 mb-1">
        Как это работает
      </h1>
      <p className="text-sm text-neutral-600 mb-5">
        Коротко: записываете подходы с видео, соревнование считается само каждую неделю.
        Ничего создавать и никуда записываться не нужно.
      </p>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 mb-5">
        <p className="text-sm text-amber-900 font-medium">Что изменилось по сравнению с турнирами</p>
        <ul className="mt-2 text-sm text-amber-900 space-y-1 list-disc list-inside">
          <li>Не нужно записываться в команду заранее — этого шага больше нет.</li>
          <li>Не нужно ждать турнира: записывайте подходы когда занимаетесь.</li>
          <li>В зачёт недели идёт ваш <b>лучший</b> подход, слабые не портят статистику.</li>
          <li>Медалей теперь две лиги: за силу и за прогресс.</li>
        </ul>
      </div>

      <div className="space-y-4">
        <Card title="Сценарий 1. Записать подход" hint="Основное действие, ради которого всё и сделано.">
          <Step n={1} title="Откройте «Записать»">
            <p>
              Вторая вкладка внизу. Сайт открывается на «Ленте», и кнопка «Записать подход»
              есть прямо на ней, вверху.
            </p>
          </Step>
          <Step n={2} title="Выберите упражнение">
            <p>Выбор запоминается — в следующий раз откроется то же самое.</p>
          </Step>
          <Step n={3} title="Введите число и приложите видео">
            <p>Видео обязательно к каждому подходу: без него результат нельзя ни зачесть, ни оспорить.</p>
          </Step>
          <Step n={4} title="Повторите столько раз, сколько было подходов">
            <p>Сделали 18, потом 16, потом 15 — это три отдельные записи. В зачёт недели уйдёт 18.</p>
          </Step>
          <Step n={5} title="Записывайте в ту же неделю">
            <p>
              Неделя закрывается в воскресенье в 23:59 по Гринвичу. Подход за неё можно дописать ещё
              сутки — до конца понедельника, потом неделя заморожена: её результаты, медали и счёт
              частей клубов больше не меняются. Удалить или перенести подход можно в те же сроки.
            </p>
          </Step>
        </Card>

        <Card title="Сценарий 2. Посмотреть, кто чем занимался" hint="Лента — то, с чего сайт открывается.">
          <Step n={1} title="Листайте ленту">
            <p>
              Каждый подход всех участников: время, результат и видео. Пометка «лучший
              за неделю» значит, что именно этот подход идёт в зачёт.
            </p>
          </Step>
          <Step n={2} title="Нажмите «Смотреть видео»">
            <p>Ролик откроется поверх ленты — уходить со страницы не нужно.</p>
          </Step>
        </Card>

        <Card title="Сценарий 3. Посмотреть, как идёт неделя" hint="Три зачёта считаются одновременно.">
          <Step n={1} title="Откройте «Неделя»">
            <p>Или нажмите «Как идёт соревнование недели» прямо с экрана записи.</p>
          </Step>
          <Step n={2} title="Вкладка «Абсолют»">
            <p>
              Кто сделал больше всех. Здесь выигрывает самый сильный, и команд тут нет:
              это личный зачёт.
            </p>
          </Step>
          <Step n={3} title="Вкладка «Прогресс»">
            <p>
              Кто сильнее превзошёл <b>свой обычный уровень</b> — среднее лучших результатов
              за прошлые недели. Здесь у новичка те же шансы, что у ветерана.
            </p>
          </Step>
          <Step n={4} title="Команды в «Прогрессе»">
            <p>
              Участники поделены на две команды автоматически — по уровням, посчитанным до
              начала недели. Счёт команды — средний прирост её участников, поэтому ни сила
              состава, ни его численность преимущества не дают. Если зачётных участников
              меньше четырёх, команд на неделе нет: вдвоём это уже не команды.
            </p>
          </Step>
        </Card>

        <Card title="Сценарий 4. Вступить в клуб" hint="Клуб — постоянная компания, а не секция по упражнению.">
          <Step n={1} title="Откройте «Клубы» и нажмите «Вступить»">
            <p>
              Вступаете один раз и выступаете за клуб во всех упражнениях сразу. Если клуб поделён
              на части, там же выберите свою: части соревнуются каждую неделю в «Абсолюте» и
              «Прогрессе».
            </p>
          </Step>
          <Step n={2} title="Выбор действует со следующей недели">
            <p>
              Как только неделя началась, составы заморожены — иначе можно было бы перебежать
              к тем, кто выигрывает. Передумать можно до понедельника: кнопка отмены стоит рядом
              с решением.
            </p>
          </Step>
          <Step n={3} title="Смотрите вкладку «Клубы» на странице недели">
            <p>Место клуба — по среднему приросту участников, чтобы большой клуб не выигрывал численностью.</p>
          </Step>
        </Card>

        <Card title="Сценарий 5. Посмотреть свой прогресс">
          <Step n={1} title="Откройте «Статистика»">
            <p>График своих результатов, уровни всех участников, история по неделям.</p>
          </Step>
          <Step n={2} title="Нажмите на любого человека на общем графике">
            <p>Откроется его личный график — можно сравнить себя с кем угодно.</p>
          </Step>
        </Card>
      </div>

      <section className="rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5 mt-4">
        <h2 className="text-base font-semibold text-neutral-900">Частые вопросы</h2>
        <dl className="mt-3 space-y-3 text-sm">
          <div>
            <dt className="font-medium text-neutral-900">Записал слабый подход — испортил статистику?</dt>
            <dd className="text-neutral-600">
              Нет. В зачёт идёт только лучший подход недели, слабые на него не влияют.
              Записывайте всё подряд.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-neutral-900">Что такое «уровень»?</dt>
            <dd className="text-neutral-600">
              Среднее ваших лучших результатов за последние недели. От него считается прирост,
              и по нему же вас делят на команды. В свою первую неделю уровня ещё нет —
              сравнивать не с чем.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-neutral-900">Почему меня нет в «Прогрессе»?</dt>
            <dd className="text-neutral-600">
              Это ваша первая неделя по этому упражнению: прирост считается от уровня, а он
              собирается из прошлых недель, и сравнивать пока не с чем. В «Абсолюте» вы
              участвуете полностью — там ваш результат такой же, как у всех. В «Прогрессе»
              и в командах появитесь со следующей недели.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-neutral-900">Когда заканчивается неделя?</dt>
            <dd className="text-neutral-600">
              В воскресенье 23:59 по Гринвичу. Точное время в вашем часовом поясе показано
              на экране записи — участники у нас из разных стран.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-neutral-900">Можно выбрать команду?</dt>
            <dd className="text-neutral-600">
              Нет, и повлиять на состав нельзя ничем: делят по уровням, а они собраны из
              прошлых недель и уже не изменятся. Поэтому живую таблицу можно показывать всем
              без риска — перебежать к тем, кто выигрывает, всё равно не получится.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-neutral-900">Есть приложение для телефона?</dt>
            <dd className="text-neutral-600">
              Для Android — да: <Link to="/app" className="text-primary-600 hover:underline">скачать
              и как установить</Link>. В нём видео сжимается телефоном и отправляется в фоне, даже
              со свёрнутым приложением. Для iPhone приложения нет — подходы записываются здесь.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-neutral-900">Где старые турниры?</dt>
            <dd className="text-neutral-600">
              В <Link to="/tournaments" className="text-primary-600 hover:underline">архиве</Link> —
              результаты и награды сохранены.
            </dd>
          </div>
        </dl>
      </section>

      <div className="mt-5 flex flex-wrap gap-2">
        <Link to="/log" className="h-10 px-4 inline-flex items-center rounded-lg bg-primary-600 text-white text-sm font-medium hover:bg-primary-700 transition">
          Записать подход
        </Link>
        <Link to="/weekly" className="h-10 px-4 inline-flex items-center rounded-lg bg-white text-neutral-900 border border-neutral-200 text-sm font-medium hover:bg-neutral-50 transition">
          Соревнование недели
        </Link>
      </div>
    </MainLayout>
  )
}
