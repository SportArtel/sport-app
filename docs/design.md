Минимальная дизайн‑система (Tailwind) — спортивное веб‑приложение

Цель: быстро и единообразно сверстать все страницы (авторизация, онбординг, турниры, участие, доказательства, топ, кабинет) с повторяемыми паттернами. Следующий шаг — библиотека компонентов.

1) Layout, сетка и контейнер
Контейнер страницы

Основной контейнер контента: max-w-6xl mx-auto px-4 sm:px-6 lg:px-8

Для более «воздушных» страниц (кабинет/топ): допускается max-w-7xl.

Вертикальные отступы секций

Страница: py-6 sm:py-8

Между крупными блоками: space-y-6 sm:space-y-8

Сетка

Базовая сетка блоков: grid gap-4 sm:gap-6

Карточки статистики (кабинет): grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6

Листы (карточки турниров/участников): space-y-3 sm:space-y-4

Ширины форм

Узкие формы (логин/онбординг): контейнер формы max-w-md mx-auto

Модальные формы (редактирование профиля/дизлайк причины): max-w-lg

2) Типографика

(Опираемся на Tailwind дефолтные размеры, но фиксируем правила.)

Заголовки

H1 (страницы): text-2xl sm:text-3xl font-semibold tracking-tight

H2 (блок/секция): text-xl sm:text-2xl font-semibold tracking-tight

H3 (карточка/подзаголовок): text-base sm:text-lg font-semibold

Основной текст

Текст по умолчанию: text-sm sm:text-base text-neutral-700

Вторичный/пояснение: text-xs sm:text-sm text-neutral-500

Ссылки: text-primary-600 hover:text-primary-700 underline underline-offset-4

Числа/метрики

Крупная цифра (статистика): text-2xl font-semibold text-neutral-900

Подпись под цифрой: text-xs text-neutral-500

3) Радиусы, тени, границы
Радиусы

Карточки/модалки: rounded-xl

Инпуты/кнопки: rounded-lg

Аватар/бейджи: rounded-full

Тени

Карточки: shadow-sm

Модалки/дроверы: shadow-lg

Границы

Карточки/таблицы: border border-neutral-200

Разделители: border-t border-neutral-200

4) Цвета и семантика

Можно использовать Tailwind‑палитру (рекомендуется для скорости), либо CSS variables (для гибкой темы). Для MVP достаточно Tailwind.

Семантические роли

Neutral: фон/текст/границы (нейтральные)

Primary: основной акцент (кнопки действий: «Продолжить», «Участвовать», «Отправить результат»)

Team A (Blue): команда A

Team B (Red): команда B

Success/Warning/Danger: статусы, подтверждения, удаление аккаунта

Рекомендуемые оттенки (Tailwind)

Neutral: neutral-50/100/200/500/700/900

Primary: sky-600 (или indigo-600) как основной акцент

Team A: blue-600 (текст/бордер), фон: blue-50

Team B: red-600, фон: red-50

Danger: red-600

Success: emerald-600

Warning: amber-600

Фоны страниц

Базовый фон: bg-neutral-50

Поверхности (карточки): bg-white

Текст

Основной: text-neutral-900

Вторичный: text-neutral-600

Пояснения: text-neutral-500

Цветовые паттерны по продукту

Турнирная карточка (когда пользователь в команде):

Team A: bg-blue-50 border-blue-200 + акцентный текст text-blue-700

Team B: bg-red-50 border-red-200 + text-red-700

Счёт команд на странице активного турнира:

Левая панель Team A: bg-blue-600 text-white

Правая панель Team B: bg-red-600 text-white

5) Кнопки (4 варианта)

Все кнопки:

База: inline-flex items-center justify-center gap-2 font-medium rounded-lg transition

Высота:

sm: h-9 px-3 text-sm

md (default): h-10 px-4 text-sm

lg: h-12 px-5 text-base

Disabled: disabled:opacity-50 disabled:pointer-events-none

Focus: focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2

Primary

Для главных действий (Продолжить, Участвовать, Отправить).

Классы: bg-primary-600 text-white hover:bg-primary-700

Secondary

Для вторичных действий (Сохранить, Перейти, Сменить команду).

Классы: bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50

Ghost

Для менее заметных действий (иконки, «Отмена», дополнительные).

Классы: bg-transparent text-neutral-700 hover:bg-neutral-100

Destructive

Опасные действия (Удалить аккаунт, подтвердить удаление).

Классы: bg-red-600 text-white hover:bg-red-700

Специальные кнопки команд

Team A: bg-blue-600 text-white hover:bg-blue-700

Team B: bg-red-600 text-white hover:bg-red-700

6) Формы (input/select/textarea) + состояния
Общие правила

Лейбл: text-sm font-medium text-neutral-900

Хинт/подсказка: text-xs text-neutral-500

Группа: space-y-1.5

Input / Select

База: h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400

Hover: hover:border-neutral-300

Focus: focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500

Disabled: disabled:bg-neutral-100 disabled:text-neutral-500 disabled:cursor-not-allowed

Textarea

База: min-h-[96px] w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm + те же focus/disabled

Состояния

Error (валидация, например имя обязательно):

Поле: border-red-300 focus:ring-red-500 focus:border-red-500

Текст ошибки: text-xs text-red-600

Success (опционально, например «Видео загружено»):

text-xs text-emerald-600

Read-only/locked (количество повторений нельзя менять):

bg-neutral-100 text-neutral-700 + cursor-not-allowed

7) Карточки и списки (паттерны)
Карточка (универсальная)

Контейнер: rounded-xl border border-neutral-200 bg-white shadow-sm

Внутренние отступы: p-4 sm:p-5

Заголовок: text-base font-semibold text-neutral-900

Описание: mt-1 text-sm text-neutral-600

Список карточек

Вертикальный: space-y-3 sm:space-y-4

Бейджи/статусы

База: inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium

Neutral: bg-neutral-100 text-neutral-700

Team A: bg-blue-100 text-blue-700

Team B: bg-red-100 text-red-700

8) Аватарки

Аватар: h-10 w-10 rounded-full object-cover

Крупная (профиль): h-24 w-24 sm:h-28 sm:w-28

Рамка по команде:

Team A: ring-2 ring-blue-500

Team B: ring-2 ring-red-500

9) Модальные окна (редактирование профиля, дизлайк‑причины, удаление)

Оверлей: fixed inset-0 bg-neutral-900/40 backdrop-blur-[1px]

Контейнер: rounded-xl bg-white shadow-lg w-full max-w-lg p-5 sm:p-6

Заголовок: text-lg font-semibold

Кнопки: справа justify-end gap-2

Опасное подтверждение (удаление): отдельный блок с border-t, предупреждение text-sm text-red-600

10) Иконки/награды

Иконка награды: text-2xl

Число под иконкой: text-sm font-semibold text-neutral-900

Подпись: text-xs text-neutral-500

11) Пустые/ошибочные состояния
Empty state

Блок: rounded-xl border border-dashed border-neutral-300 bg-white p-6 text-center

Заголовок: text-base font-semibold

Текст: mt-1 text-sm text-neutral-600

CTA: mt-4

Error state

Аналогично, но акцент text-red-600 и кнопка Secondary/Primary для повтора.

12) Мини‑словарь классов (чтобы писать быстрее)

Page container: max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8

Section spacing: space-y-6 sm:space-y-8

Card: rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5

Input: h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm

Primary button: h-10 px-4 rounded-lg bg-primary-600 text-white hover:bg-primary-700

Secondary button: h-10 px-4 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50

13) Примечания под конкретные экраны

Авторизация: центрированный max-w-md + две крупные кнопки провайдеров (Primary/Secondary).

Онбординг: обязательное поле имени → сразу используем error‑state для input.

Турниры: карточки с двумя CTA (Team A/Team B); при вступлении — окраска карточки по команде.

Турнир активный: счёт — две цветные панели; список участников — текст/бордер аватара по команде.

Участие: поле повторений locked после ввода; загрузка видео + метка «Видео изменено» (Warning).

Доказательство: Like/Dislike; Dislike открывает модалку с формой.

Личный кабинет: статистика сеткой 2–3 в ряд; удаление аккаунта — отдельный опасный блок.