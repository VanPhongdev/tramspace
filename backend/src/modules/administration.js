import bcrypt from 'bcryptjs'
import { windowed } from '../pagination.js'
import { memberScope, postScope, missing } from '../policies/content.js'
import AppError from '../utils/AppError.js'
import { recount } from './comments/comments.service.js'

const select = { id: true, status: true, version: true, displayName: true, username: true, createdAt: true }
const conflict = () => new AppError('Trạng thái đã thay đổi', 409)
const deny = () => new AppError('Không đủ quyền', 403)
export async function roles(tx, userId) {
  const grants = await tx.roleGrant.findMany({
    where: {
      userId,
      user: { status: 'ACTIVE' },
      scope: 'SYSTEM',
      role: { in: ['USER_ADMIN', 'MODERATOR', 'ANALYST', 'GRANT_ADMIN'] },
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: { role: true },
  })
  return grants.map((g) => g.role)
}
export async function administration(tx, { viewer: u, n, id, data: d, query: q, take }) {
  const role = n >= 135 ? 'GRANT_ADMIN' : n === 122 ? 'ANALYST' : n >= 119 ? 'MODERATOR' : 'USER_ADMIN'
  if (!(await roles(tx, u)).includes(role)) throw deny()
  if ([115, 116, 118, 119, 121, 122, 135].includes(n))
    await tx.$executeRaw`INSERT INTO "AccessRecord" ("actorId",route,"targetId") VALUES (${u}::uuid,${n},${id ?? null}::uuid)`
  const page = (where, extra = {}) =>
    windowed({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take, ...extra })
  if (n === 135) return tx.grantEvent.findMany(page({}))
  if (n === 122) {
    const result = {}
    for (const [key, model, where] of [
      ['active', 'user', { status: 'ACTIVE' }],
      [
        'posts',
        'post',
        {
          visibility: 'PUBLIC',
          groupId: null,
          isDeleted: false,
          restricted: false,
          user: { status: 'ACTIVE' },
        },
      ],
      ['reports', 'report', { state: 'OPEN' }],
    ]) {
      const count = await tx[model].count({
        where: { ...where, ...(q.from || q.to ? { createdAt: { gte: q.from, lt: q.to } } : {}) },
      })
      if (count >= 5) result[key] = count
    }
    return result
  }
  if (n === 115) {
    const term = { contains: q.q, mode: 'insensitive' }
    return tx.user.findMany(
      page(
        { status: q.status, ...(q.q ? { OR: [{ username: term }, { displayName: term }] } : {}) },
        { select },
      ),
    )
  }
  if (n === 116) {
    const row = await tx.user.findUnique({ where: { id }, select })
    if (!row) throw missing()
    return row
  }
  if (n === 118) return tx.accountChange.findMany(page({ targetId: id }))
  const independent = {
    reviewerId: { not: u },
    report: { ownerId: { not: u }, reporterId: { not: u }, state: 'CLOSED' },
  }
  if (n === 119 || n === 121) {
    const rows = await tx.moderationAction.findMany(
      page(
        n === 119
          ? {
              ...independent,
              action: 'RESTRICT',
              report: { ...independent.report, actions: { none: { action: 'RESTORE' } } },
            }
          : {},
        { include: { report: { select: { targetType: true, targetId: true, state: true, version: true } } } },
      ),
    )
    return rows
  }
  const me = await tx.user.findUniqueOrThrow({ where: { id: u }, select: { password: true } })
  if (!me.password || !(await bcrypt.compare(d.currentPassword, me.password))) throw deny()
  if (n === 136 || n === 137) return decideGrant(tx, u, n, id, d)
  if (n === 117) {
    if (
      id === u ||
      (await tx.roleGrant.count({
        where: { userId: id, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      }))
    )
      throw deny()
    const row = await tx.user.findUnique({ where: { id }, select: { ...select, isEmailVerified: true } })
    if (!row) throw missing()
    if (
      row.version !== d.version ||
      row.status === d.status ||
      !row.isEmailVerified ||
      row.status === 'PENDING_EMAIL' ||
      (row.status !== 'ACTIVE' && d.status !== 'ACTIVE')
    )
      throw conflict()
    await tx.user.update({ where: { id }, data: { status: d.status, version: { increment: 1 } } })
    return tx.accountChange.create({
      data: { actorId: u, targetId: id, previous: row.status, status: d.status, reason: d.reason },
    })
  }
  const decision = await tx.moderationAction.findFirst({
    where: { id, ...independent, action: 'RESTRICT' },
    include: { report: true },
  })
  if (!decision) throw missing()
  const r = decision.report
  if (d.version !== r.version || decision.version !== r.version) throw conflict()
  if (r.targetType === 'COMMENT') {
    const c = await tx.comment.findFirst({
      where: {
        id: r.targetId,
        userId: r.ownerId,
        moderated: true,
        isDeleted: true,
        user: memberScope(u),
        post: postScope(u),
      },
    })
    if (!c) throw missing()
    const likeCount = await tx.commentLike.count({ where: { commentId: c.id } })
    const replyCount = await tx.comment.count({ where: { parentCommentId: c.id, isDeleted: false } })
    await tx.comment.update({
      where: { id: c.id },
      data: {
        likeCount,
        replyCount,
        moderated: false,
        isDeleted: false,
        deletedAt: null,
        version: { increment: 1 },
      },
    })
    await recount(tx, c.postId, c.parentCommentId)
  } else if (r.targetType === 'POST') {
    const changed = await tx.post.updateMany({
      where: { ...postScope(u), id: r.targetId, userId: r.ownerId, restricted: true },
      data: { restricted: false, version: { increment: 1 } },
    })
    if (!changed.count) throw missing()
  } else throw conflict()
  const version = r.version + 1
  await tx.report.update({ where: { id: r.id }, data: { version } })
  return tx.moderationAction.create({
    data: { reportId: r.id, reviewerId: u, action: 'RESTORE', version, reason: d.reason },
  })
}

// The approver role itself is provisioned out of band. No bootstrap from public routes.
async function decideGrant(tx, actorId, n, id, d) {
  const reason = d.reason
  if (n === 136) {
    const { targetId, role } = d,
      expiresAt = new Date(d.expiresAt)
    if (actorId === targetId) throw deny()
    if (
      expiresAt <= new Date() ||
      !(await tx.user.count({ where: { id: targetId, status: 'ACTIVE', isEmailVerified: true } }))
    )
      throw conflict()
    return tx.grantEvent.create({
      data: { actorId, targetId, role, expiresAt, reason, action: 'PROPOSE', requestId: crypto.randomUUID() },
    })
  }
  const requestId = id,
    action = d.action
  const proposal = await tx.grantEvent.findFirst({ where: { requestId, action: 'PROPOSE' } })
  if (action === 'APPROVE') {
    if (!proposal) throw missing()
    const { targetId, role, expiresAt } = proposal
    if (
      [targetId, proposal.actorId].includes(actorId) ||
      !(await roles(tx, proposal.actorId)).includes('GRANT_ADMIN')
    )
      throw deny()
    if (
      expiresAt <= new Date() ||
      !(await tx.user.count({ where: { id: targetId, status: 'ACTIVE', isEmailVerified: true } }))
    )
      throw conflict()
    const key = { userId: targetId, role, scope: role === 'REVIEWER' ? 'CORE' : 'SYSTEM' }
    await tx.roleGrant.updateMany({
      where: { ...key, revokedAt: null, expiresAt: { lte: new Date() } },
      data: { revokedAt: new Date() },
    })
    if (await tx.roleGrant.count({ where: { OR: [{ id }, { ...key, revokedAt: null }] } })) throw conflict()
    await tx.roleGrant.create({ data: { id, ...key, expiresAt } })
    return tx.grantEvent.create({ data: { requestId, actorId, targetId, role, reason, action, expiresAt } })
  }
  const row = await tx.roleGrant.findFirst({
    where: {
      id,
      OR: [
        { scope: 'SYSTEM', role: { in: ['MODERATOR', 'ANALYST', 'USER_ADMIN'] } },
        { scope: 'CORE', role: 'REVIEWER' },
      ],
      revokedAt: null,
    },
  })
  if (!row) throw missing()
  if (row.userId === actorId) throw deny()
  await tx.roleGrant.update({ where: { id }, data: { revokedAt: new Date() } })
  return tx.grantEvent.create({
    data: {
      requestId,
      actorId,
      targetId: row.userId,
      role: row.role,
      reason,
      action,
      expiresAt: row.expiresAt,
    },
  })
}
