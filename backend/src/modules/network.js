import redis from '../lib/redis.js'
import { mac } from '../utils/jwt.js'
import { pages, windowed } from '../pagination.js'
import { actorFields, memberScope, acceptedBy, postScope, missing } from '../policies/content.js'
import { readPostPage } from './posts/posts.service.js'
import AppError from '../utils/AppError.js'

const conflict = () => new AppError('Trạng thái không hợp lệ', 409)
const deny = () => new AppError('Không đủ quyền', 403)
async function trends(tx, u, period, take) {
  const { snapshot, last } = pages.getStore()
  const start = new Date(snapshot - (period === '7d' ? 7 : 1) * 86400000)
  // Freeze only the order, never the authorization or counts. A removed anchor remains
  // a valid position even when it no longer qualifies for the live result.
  const key = 'trends:' + mac(JSON.stringify([u, period, snapshot]))
  const stored = last ? await redis.get(key) : null
  if (last && !stored) throw new AppError('Hãy tải lại xu hướng', 409)
  const ranked = await tx.$queryRaw`
 SELECT t.id,t.name,count(DISTINCT p.user_id)::int AS authors,count(*)::int AS posts
 FROM "Topic" t JOIN "_PostToTopic" j ON j."B"=t.id JOIN posts p ON p.id=j."A"
 JOIN users a ON a.id=p.user_id AND a.status='ACTIVE'
 WHERE p.visibility='PUBLIC' AND p.is_deleted=false AND NOT p.restricted AND p."groupId" IS NULL
 AND p.created_at BETWEEN ${start} AND ${new Date(snapshot)}
 AND NOT EXISTS(SELECT FROM blocks b WHERE (b.actor_id=${u}::uuid AND b.target_id=a.id) OR (b.target_id=${u}::uuid AND b.actor_id=a.id))
 GROUP BY t.id HAVING count(DISTINCT p.user_id)>=5
 ORDER BY authors DESC,posts DESC,t.id`
  if (!last) {
    if (ranked.length >= take) await redis.set(key, JSON.stringify(ranked.map((x) => x.id)), { EX: 900 })
    return ranked.slice(0, take)
  }
  const order = JSON.parse(stored)
  const anchor = order.indexOf(last)
  if (anchor < 0) throw new AppError('Cursor không hợp lệ', 400)
  const live = new Map(ranked.map((x) => [x.id, x]))
  const result = []
  for (let i = anchor + 1; i < order.length && result.length < take; i++) {
    const row = live.get(order[i])
    if (row) result.push(row)
  }
  return result
}
export async function network(tx, { n, id, viewer: u, data: d, req, query: q, take }) {
  const members = memberScope(u)
  const page = (where, extra = {}) =>
    windowed({ where, take, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...extra })
  const publicPosts = {
    user: members,
    isDeleted: false,
    restricted: false,
    visibility: 'PUBLIC',
    groupId: null,
  }
  if (n === 91)
    return tx.topic.findMany(
      page({ name: { startsWith: q.q?.normalize().toLowerCase() }, posts: { some: publicPosts } }),
    )
  if (n === 94) return trends(tx, u, q.window ?? q.period, take)
  if (n === 95)
    return tx.user.findMany(
      page(
        {
          ...members,
          id: { not: u },
          hiddenFrom: { none: { viewerId: u } },
          sentRequests: { none: { receiverId: u, status: { in: ['PENDING', 'ACCEPTED'] } } },
          receivedRequests: { none: { senderId: u, status: { in: ['PENDING', 'ACCEPTED'] } } },
          followers: { none: { followerId: u, suppressed: false } },
        },
        { select: actorFields },
      ),
    )
  if (n === 96) {
    if (id === u || !(await tx.user.count({ where: { ...members, id } }))) throw missing()
    await tx.dismissal.createMany({ data: [{ viewerId: u, targetId: id }], skipDuplicates: true })
    return { ok: true }
  }
  if (n === 92 || n === 93 || n === 106) {
    const scope =
      n === 106
        ? { ...postScope(u), groupId: id }
        : n === 92 || q.topicId
          ? { ...publicPosts, tags: { some: { id: id ?? q.topicId } } }
          : publicPosts
    if (
      n === 106 &&
      !(await tx.membership.count({
        where: { groupId: id, userId: u, state: 'ACTIVE', group: { closed: false, owner: members } },
      }))
    )
      throw missing()
    return readPostPage(tx, u, page(scope))
  }
  if (n >= 107 && n <= 111) {
    const memberGroup = { closed: false, owner: members, members: { some: { userId: u, state: 'ACTIVE' } } }
    const where = {
      AND: [{ OR: [{ communityId: null }, { community: memberGroup }] }],
      owner: members,
      OR: [{ ownerId: u }, { audience: 'PUBLIC' }, { audience: 'FRIENDS', owner: acceptedBy(u) }],
    }
    const include = {
      owner: { select: actorFields },
      attendees: { where: { userId: u }, select: { state: true } },
      _count: { select: { attendees: { where: { state: 'GOING', user: members } } } },
    }
    if (n === 108)
      return tx.event.findMany(
        page(
          { ...where, cancelled: false, startsAt: { gte: q.from, lte: q.to }, endsAt: { gt: new Date() } },
          { include, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] },
        ),
      )
    if (n === 107 || n === 110) {
      const prior = n === 110 ? await tx.event.findFirst({ where: { ...where, id, ownerId: u } }) : null
      if (n === 110 && !prior) throw missing()
      if (d.communityId && !(await tx.community.count({ where: { ...memberGroup, id: d.communityId } })))
        throw missing()
      if (prior && d.communityId && prior.communityId !== d.communityId) throw conflict()
      const fields = {
        ...d,
        startsAt: new Date(d.startsAt ?? prior.startsAt),
        endsAt: new Date(d.endsAt ?? prior.endsAt),
      }
      if (fields.endsAt <= fields.startsAt || (!d.cancelled && fields.endsAt <= new Date())) throw conflict()
      if (n === 107) return tx.event.create({ data: { ...fields, ownerId: u } })
      const changed = await tx.event.updateMany({
        where: { id, ownerId: u, version: d.version, cancelled: false, endsAt: { gt: new Date() } },
        data: { ...fields, version: { increment: 1 } },
      })
      if (!changed.count) throw conflict()
    }
    const row = await tx.event.findFirst({ where: { ...where, id }, include })
    if (!row) throw missing()
    if (n !== 111) return row
    if (row.cancelled || row.endsAt <= new Date()) throw conflict()
    const key = { eventId: id, userId: u }
    return tx.attendance.upsert({ where: { eventId_userId: key }, create: { ...key, ...d }, update: d })
  }
  const where = { closed: false, owner: members, members: { none: { userId: u, state: 'REMOVED' } } }
  const include = {
    owner: { select: actorFields },
    members: { where: { userId: u } },
    _count: { select: { members: { where: { state: 'ACTIVE', user: members } } } },
  }
  if (n === 98)
    return tx.community.create({
      data: { ...d, ownerId: u, members: { create: { userId: u, state: 'ACTIVE', role: 'OWNER' } } },
    })
  if (n === 99) return tx.community.findMany(page(where, { include }))
  const row = await tx.community.findFirst({ where: { id, ...where }, include })
  if (!row) throw missing()
  if (n === 100) return row
  if (n === 101) {
    if (row.ownerId !== u) throw deny()
    if (row.version !== d.version) throw conflict()
    if (d.ownerId && d.ownerId !== u) {
      const next = await tx.membership.findFirst({
        where: { groupId: id, userId: d.ownerId, state: 'ACTIVE', user: members },
      })
      if (!next) throw missing()
      await tx.membership.update({
        where: { id: row.members[0].id },
        data: { role: 'MEMBER', version: { increment: 1 } },
      })
      await tx.membership.update({
        where: { id: next.id },
        data: { role: 'OWNER', version: { increment: 1 } },
      })
    }
    return tx.community.update({ where: { id }, data: { ...d, version: { increment: 1 } } })
  }
  const me = row.members[0]
  if (n === 102)
    return (
      me ??
      tx.membership.create({
        data: { groupId: id, userId: u, role: 'MEMBER', state: row.mode === 'OPEN' ? 'ACTIVE' : 'PENDING' },
      })
    )
  if (!me) throw missing()
  if (me.role === 'OWNER' && n === 103) throw deny()
  if (n === 103) {
    await tx.membership.delete({ where: { id: me.id } })
    return { ok: true }
  }
  if (me.state !== 'ACTIVE') throw deny()
  const manage = me.role !== 'MEMBER'
  const scope = { groupId: id, user: members, state: { in: manage ? ['ACTIVE', 'PENDING'] : ['ACTIVE'] } }
  if (n === 104 && q.status) {
    if (q.status === 'PENDING' && !manage) throw deny()
    scope.state = q.status
  }
  if (n === 104) return tx.membership.findMany(page(scope, { include: { user: { select: actorFields } } }))
  if (n === 133) {
    if (!manage) throw deny()
    const post = await tx.post.findFirst({ where: { id: req.params.postId, groupId: id, ...postScope(u) } })
    if (!post || post.userId === u) throw missing()
    if (post.version !== d.version) throw conflict()
    if (
      me.role !== 'OWNER' &&
      (await tx.membership.count({
        where: { groupId: id, userId: post.userId, role: { in: ['MODERATOR', 'OWNER'] } },
      }))
    )
      throw deny()
    await tx.post.update({ where: { id: post.id }, data: { restricted: true, version: { increment: 1 } } })
    const report = await tx.report.create({
      data: {
        targetType: 'POST',
        targetId: post.id,
        ownerId: post.userId,
        reporterId: u,
        state: 'CLOSED',
        reason: 'OTHER',
      },
    })
    return tx.moderationAction.create({
      data: {
        reportId: report.id,
        reviewerId: u,
        reason: d.reason,
        action: 'RESTRICT',
        version: report.version,
      },
    })
  }
  if (!manage || req.params.userId === u) throw deny()
  const target = await tx.membership.findFirst({ where: { ...scope, userId: req.params.userId } })
  if (
    !target ||
    target.role === 'OWNER' ||
    (me.role !== 'OWNER' && (target.role !== 'MEMBER' || !['APPROVE', 'REMOVE'].includes(d.action)))
  )
    throw deny()
  const data = {
    APPROVE: target.state === 'PENDING' && { state: 'ACTIVE' },
    REMOVE: { state: 'REMOVED', role: 'MEMBER' },
    PROMOTE: target.state === 'ACTIVE' && target.role === 'MEMBER' && { role: 'MODERATOR' },
    DEMOTE: target.role === 'MODERATOR' && { role: 'MEMBER' },
  }[d.action]
  if (!data) throw conflict()
  if (d.version && d.version !== target.version) throw conflict()
  return tx.membership.update({ where: { id: target.id }, data: { ...data, version: { increment: 1 } } })
}
