import type { FastifyRequest } from 'fastify'
import type { PrismaClient, Prisma } from '@prisma/client'

/**
 * Запись в журнал административных действий.
 *
 * Таблица `audit_logs` существовала с самого начала и её умели читать (`/admin/audit-logs`),
 * но не писал в неё никто. Пока админ мог только банить и править результаты, это сходило
 * с рук: и то и другое видно самому человеку. Снятие чужого подхода не видно никому, кроме
 * автора, — а значит без журнала его нельзя ни разобрать, ни оспорить.
 *
 * Журнал пишется отдельно от самой операции и не должен её ронять: если запись в него не
 * удалась, подход всё равно снят, а ошибка уходит в лог приложения.
 */
export async function writeAudit(
  prisma: PrismaClient,
  request: FastifyRequest,
  entry: {
    action: string
    resourceType: string
    resourceId: string | number
    beforeJson?: Prisma.InputJsonValue
    afterJson?: Prisma.InputJsonValue
  },
): Promise<void> {
  const actor = request.user as { sub?: number } | undefined
  try {
    await prisma.auditLog.create({
      data: {
        actorUserId:  actor?.sub ?? null,
        action:       entry.action,
        resourceType: entry.resourceType,
        resourceId:   String(entry.resourceId),
        beforeJson:   entry.beforeJson,
        afterJson:    entry.afterJson,
        ip:           request.ip?.slice(0, 45) ?? null,
        userAgent:    request.headers['user-agent'] ?? null,
      },
    })
  } catch (err) {
    request.log.error({ err, ...entry }, 'Audit log write failed')
  }
}
