import { pages, windowed } from '../pagination.js'
import { actorFields, memberScope, acceptedBy, postScope, missing } from '../policies/content.js'
import { includeFor, buildPostResponse } from './posts/posts.service.js'
import AppError from '../utils/AppError.js'

const conflict = () => new AppError('Trạng thái không hợp lệ', 409)
const deny = () => new AppError('Không đủ quyền', 403)
async function trends(tx, u, period, take) {
  const { snapshot, last } = pages.getStore()
  const start = new Date(snapshot - (period === '7d' ? 7 : 1) * 86400000)
  return tx.$queryRaw`WITH ranked AS (
 SELECT t.id,t.name,count(DISTINCT p.user_id)::int AS authors,count(*)::int AS posts
 FROM "Topic" t JOIN "_PostToTopic" j ON j."B"=t.id JOIN posts p ON p.id=j."A"
 JOIN users a ON a.id=p.user_id AND a.status='ACTIVE'
 WHERE p.visibility='PUBLIC' AND p.is_deleted=false AND NOT p.restricted AND p."groupId" IS NULL
 AND p.created_at BETWEEN ${start} AND ${new Date(snapshot)}
 AND NOT EXISTS(SELECT FROM blocks b WHERE (b.actor_id=${u}::uuid AND b.target_id=a.id) OR (b.target_id=${u}::uuid AND b.actor_id=a.id))
 GROUP BY t.id HAVING count(DISTINCT p.user_id)>=5
 ), ordered AS (SELECT *,row_number() OVER (ORDER BY authors DESC,posts DESC,id) AS pos FROM ranked)
 SELECT id,name,authors,posts FROM ordered WHERE ${last || null}::uuid IS NULL OR pos>(SELECT pos FROM ordered WHERE id=${last || null}::uuid)
 ORDER BY pos LIMIT ${take}`
}
export async function network(tx, { n, id, viewer: u, data: d, req, query: q, take }) {
  const members = memberScope(u)
  const page = (where, extra = {}) =>
    windowed({ where, take, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...extra })
  const publicPosts = { ...postScope(u), visibility: 'PUBLIC', groupId: null }
  if (n === 91)
    return tx.topic.findMany(
      page({ name: { startsWith: q.q?.normalize().toLowerCase() }, posts: { some: publicPosts } }),
    )
  if (n === 94) return trends(tx, u, q.period, take)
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
        : n === 92
          ? { ...publicPosts, tags: { some: { id } } }
          : publicPosts
    if (
      n === 106 &&
      !(await tx.membership.count({
        where: { groupId: id, userId: u, state: 'ACTIVE', group: { closed: false, owner: members } },
      }))
    )
      throw missing()
    return (await tx.post.findMany(page(scope, { include: includeFor(u) }))).map(buildPostResponse)
  }
  if (n >= 107) {
    const where = {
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
          { ...where, cancelled: false, endsAt: { gt: new Date() } },
          { include, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] },
        ),
      )
    if (n === 107 || n === 110) {
      const fields = { ...d, startsAt: new Date(d.startsAt), endsAt: new Date(d.endsAt) }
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
  if (!me || (me.role === 'OWNER' && n === 103)) throw deny()
  if (n === 103) {
    await tx.membership.delete({ where: { id: me.id } })
    return { ok: true }
  }
  if (me.state !== 'ACTIVE') throw deny()
  const manage = me.role !== 'MEMBER'
  const scope = { groupId: id, user: members, state: { in: manage ? ['ACTIVE', 'PENDING'] : ['ACTIVE'] } }
  if (n === 104) return tx.membership.findMany(page(scope, { include: { user: { select: actorFields } } }))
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
  return tx.membership.update({ where: { id: target.id }, data })
}
