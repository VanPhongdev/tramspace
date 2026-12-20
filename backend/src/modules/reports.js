import { missing, memberScope, postScope, authorizePost } from '../policies/content.js'
import { recount } from './comments/comments.service.js'
import { readShare } from '../policies/share.js'
import AppError from '../utils/AppError.js'

export async function grant(tx, userId) {
  return !!(await tx.roleGrant.count({
    where: {
      userId,
      user: { status: 'ACTIVE' },
      role: 'REVIEWER',
      scope: 'CORE',
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
  }))
}
async function target(tx, u, type, id) {
  if (type === 'POST') return (await authorizePost(tx, u, id)).userId
  if (type === 'SHARE') return (await readShare(tx, u, id)).actor.id
  if (type === 'USER') return (await tx.user.findFirst({ where: { id, ...memberScope(u) } }))?.id
  return (
    await tx.comment.findFirst({ where: { id, user: memberScope(u), post: postScope(u), isDeleted: false } })
  )?.userId
}
const receipt = { id: true, state: true, createdAt: true }
const fields = { ...receipt, targetType: true, targetId: true, version: true, reason: true, assigneeId: true }
const invalid = () => new AppError('Trạng thái không còn phù hợp', 409)
export async function review(tx, n, { viewer: u, id, data: d, query: q }, list) {
  if (n === 67) {
    const ownerId = await target(tx, u, d.targetType, d.targetId)
    if (!ownerId || ownerId === u) throw missing()
    const scope = { targetType: d.targetType, targetId: d.targetId, reporterId: u }
    const prior = await tx.report.findFirst({
      where: { ...scope, state: { not: 'CLOSED' } },
      select: receipt,
    })
    if (prior) return prior
    return tx.report.create({ data: { ...d, ownerId, reporterId: u }, select: receipt })
  }
  if (n === 68) return tx.report.findMany(list({ reporterId: u }, receipt))
  if (!(await grant(tx, u))) throw new AppError('Không có quyền xử lý', 403)
  if (n === 69 || n === 70)
    await tx.$executeRaw`INSERT INTO "AccessRecord" ("actorId",route,"targetId") VALUES (${u}::uuid,${n},${id ?? null}::uuid)`
  const where = { reporterId: { not: u }, ownerId: { not: u }, OR: [{ assigneeId: null }, { assigneeId: u }] }
  if (n === 69) return tx.report.findMany(list({ ...where, state: q.status }, fields))
  const row = await tx.report.findFirst({ where: { ...where, id } })
  if (!row) throw missing()
  if (n === 70)
    return tx.report.findUnique({
      where: { id },
      select: {
        ...fields,
        note: true,
        actions: {
          orderBy: { version: 'asc' },
          select: { action: true, reason: true, createdAt: true, version: true },
        },
      },
    })
  if (row.version !== d.version || row.state === 'CLOSED') throw invalid()
  let state = 'CLOSED',
    assigneeId = u
  if (n === 71) {
    if (!['OPEN', 'ESCALATED'].includes(row.state)) throw invalid()
    state = 'CLAIMED'
  } else {
    if (row.assigneeId !== u || row.state !== 'CLAIMED') throw invalid()
    if (d.action === 'RESTRICT') {
      if (row.targetType === 'COMMENT') {
        const c = await tx.comment.findFirst({
          where: {
            id: row.targetId,
            userId: row.ownerId,
            isDeleted: false,
            post: postScope(u),
            user: memberScope(u),
          },
        })
        if (!c) throw missing()
        await tx.comment.update({
          where: { id: c.id },
          data: { moderated: true, isDeleted: true, deletedAt: new Date(), version: { increment: 1 } },
        })
        await recount(tx, c.postId, c.parentCommentId)
      } else {
        if (row.targetType !== 'POST') throw new AppError('Chỉ hạn chế bài viết', 422)
        if (!(await tx.post.count({ where: { id: row.targetId, ...postScope(u) } }))) throw missing()
        await tx.post.update({
          where: { id: row.targetId },
          data: { restricted: true, version: { increment: 1 } },
        })
      }
    }
    if (d.action === 'ESCALATE') {
      if (
        !d.assigneeId ||
        [u, row.reporterId, row.ownerId].includes(d.assigneeId) ||
        !(await grant(tx, d.assigneeId))
      )
        throw invalid()
      state = 'ESCALATED'
      assigneeId = d.assigneeId
    }
    if (d.action === 'DUPLICATE') {
      if (
        !d.duplicateId ||
        id === d.duplicateId ||
        !(await tx.report.count({
          where: { ...where, id: d.duplicateId, targetId: row.targetId, targetType: row.targetType },
        }))
      )
        throw invalid()
    }
  }
  const updated = await tx.report.update({
    where: { id },
    data: { state, assigneeId, version: { increment: 1 } },
    select: fields,
  })
  const decision = await tx.moderationAction.create({
    data: {
      reportId: id,
      reviewerId: u,
      action: d.action || 'CLAIM',
      reason:
        n === 71
          ? 'CLAIM'
          : [d.reason, d.action === 'DUPLICATE' ? d.duplicateId : d.action === 'ESCALATE' ? assigneeId : null]
              .filter(Boolean)
              .join(' · '),
      version: updated.version,
    },
  })
  return n === 71 ? updated : decision
}
