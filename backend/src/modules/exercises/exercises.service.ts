import type { Exercise } from '@prisma/client'

export function toExerciseDto(e: Exercise) {
  return {
    id:          e.id,
    name:        e.name,
    description: e.description,
    rules:       e.rules,
    isActive:    e.isActive,
    // Без единицы измерения экран записи подписывает минуты повторениями: у «Утренней
    // зарядки» результат меряется временем, а не разами.
    measurement: e.measurement,
    createdAt:   e.createdAt.toISOString(),
  }
}

export function buildPage(items: Exercise[], limit: number) {
  const hasMore = items.length > limit
  const page    = hasMore ? items.slice(0, limit) : items
  return {
    items:       page.map(toExerciseDto),
    page: {
      limit,
      nextCursor: hasMore ? String(page[page.length - 1].id) : null,
    },
  }
}
