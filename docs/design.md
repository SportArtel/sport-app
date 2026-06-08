# Design System

## Purpose

This document defines the minimal product design system for the sports tournament application. It applies to the Next.js frontend.

The UI should feel like a practical sports competition tool: clear, responsive, fast to scan, and optimized for repeated use.

## Layout

Page container:

```text
max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8
```

Wide data-heavy pages may use:

```text
max-w-7xl mx-auto px-4 sm:px-6 lg:px-8
```

Spacing:

- Page sections: `space-y-6 sm:space-y-8`
- Cards and grids: `gap-4 sm:gap-6`
- Lists: `space-y-3 sm:space-y-4`
- Auth and onboarding forms: `max-w-md mx-auto`
- Modal content: `max-w-lg`

## Typography

Headings:

- Page H1: `text-2xl sm:text-3xl font-semibold tracking-tight`
- Section H2: `text-xl sm:text-2xl font-semibold tracking-tight`
- Card H3: `text-base sm:text-lg font-semibold`

Text:

- Body: `text-sm sm:text-base text-neutral-700`
- Secondary: `text-xs sm:text-sm text-neutral-500`
- Link: `text-primary-600 hover:text-primary-700 underline underline-offset-4`

Metrics:

- Large number: `text-2xl font-semibold text-neutral-900`
- Metric label: `text-xs text-neutral-500`

Do not scale font sizes with viewport width. Use responsive Tailwind breakpoints instead.

## Color

Use a neutral base with clear team colors.

Semantic palette:

- Background: `bg-neutral-50`
- Surface: `bg-white`
- Primary text: `text-neutral-900`
- Secondary text: `text-neutral-600`
- Muted text: `text-neutral-500`
- Border: `border-neutral-200`
- Primary action: `sky-600` or the configured `primary-600`
- Team A: blue
- Team B: red
- Success: emerald
- Warning: amber
- Danger: red

Team patterns:

- Team A card: `bg-blue-50 border-blue-200 text-blue-700`
- Team B card: `bg-red-50 border-red-200 text-red-700`
- Active score Team A panel: `bg-blue-600 text-white`
- Active score Team B panel: `bg-red-600 text-white`

Avoid making the whole application a single-hue theme. Team colors should be functional, not decorative noise.

## Radius, Borders, Shadows

Cards and modals:

```text
rounded-xl border border-neutral-200 bg-white shadow-sm
```

Inputs and buttons:

```text
rounded-lg
```

Avatars and badges:

```text
rounded-full
```

Modals may use `shadow-lg`. Keep page sections unframed unless they are actual cards, repeated items, or dialogs.

## Buttons

Base:

```text
inline-flex items-center justify-center gap-2 font-medium rounded-lg transition
focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2
disabled:opacity-50 disabled:pointer-events-none
```

Sizes:

- Small: `h-9 px-3 text-sm`
- Default: `h-10 px-4 text-sm`
- Large: `h-12 px-5 text-base`

Variants:

- Primary: `bg-primary-600 text-white hover:bg-primary-700`
- Secondary: `bg-white text-neutral-900 border border-neutral-200 hover:bg-neutral-50`
- Ghost: `bg-transparent text-neutral-700 hover:bg-neutral-100`
- Destructive: `bg-red-600 text-white hover:bg-red-700`
- Team A: `bg-blue-600 text-white hover:bg-blue-700`
- Team B: `bg-red-600 text-white hover:bg-red-700`

Use icon buttons where a common icon is clearer than text. Add tooltips for unfamiliar icon-only actions.

## Forms

Field group:

```text
space-y-1.5
```

Label:

```text
text-sm font-medium text-neutral-900
```

Hint:

```text
text-xs text-neutral-500
```

Input/select:

```text
h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400
hover:border-neutral-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500
disabled:bg-neutral-100 disabled:text-neutral-500 disabled:cursor-not-allowed
```

Textarea:

```text
min-h-[96px] w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm
```

Error state:

- Field: `border-red-300 focus:ring-red-500 focus:border-red-500`
- Text: `text-xs text-red-600`

Locked result fields:

```text
bg-neutral-100 text-neutral-700 cursor-not-allowed
```

## Cards And Lists

Universal card:

```text
rounded-xl border border-neutral-200 bg-white shadow-sm p-4 sm:p-5
```

Card title:

```text
text-base font-semibold text-neutral-900
```

Card description:

```text
mt-1 text-sm text-neutral-600
```

Badge base:

```text
inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium
```

Badge variants:

- Neutral: `bg-neutral-100 text-neutral-700`
- Team A: `bg-blue-100 text-blue-700`
- Team B: `bg-red-100 text-red-700`
- Warning: `bg-amber-100 text-amber-700`
- Danger: `bg-red-100 text-red-700`
- Success: `bg-emerald-100 text-emerald-700`

## Avatars

Default avatar:

```text
h-10 w-10 rounded-full object-cover
```

Profile avatar:

```text
h-24 w-24 sm:h-28 sm:w-28 rounded-full object-cover
```

Team rings:

- Team A: `ring-2 ring-blue-500`
- Team B: `ring-2 ring-red-500`

## Modals

Overlay:

```text
fixed inset-0 bg-neutral-900/40 backdrop-blur-[1px]
```

Dialog:

```text
w-full max-w-lg rounded-xl bg-white shadow-lg p-5 sm:p-6
```

Footer actions:

```text
flex justify-end gap-2
```

Destructive confirmations should use a visual divider and red warning text.

## Empty And Error States

Empty state:

```text
rounded-xl border border-dashed border-neutral-300 bg-white p-6 text-center
```

Use a concise title, one explanatory sentence, and one clear action when action is possible.

Error states should reuse the same layout with a danger accent and a retry action when useful.

## Screen-Specific Notes

- Auth: centered form, two provider actions, no marketing-heavy landing page.
- Onboarding: name is required, optional city, age, avatar.
- Tournament lists: tabs for upcoming, active, and finished; team state visible on cards.
- Active tournament: team score panels are prominent and balanced.
- Participation: result input and video upload are direct, with clear locked/edited states.
- Proof view: video and repetitions are primary; vote/report controls are secondary.
- Profile: stats grid, achievements, profile editing, and destructive account deletion separated clearly.
- Admin: dense tables and forms are preferred over decorative layouts.
