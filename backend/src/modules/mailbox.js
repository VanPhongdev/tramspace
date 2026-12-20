import {
  postScope,
  authorizePost,
  memberScope,
  acceptedBy,
  actorFields,
  missing,
} from '../policies/content.js'
import { windowed } from '../pagination.js'
import redis from '../lib/redis.js'
import AppError from '../utils/AppError.js'

const visible = (u) => ({
  OR: [
    { leftId: u, right: memberScope(u) },
    { rightId: u, left: memberScope(u) },
  ],
})
const include = { left: { select: actorFields }, right: { select: actorFields } }
const recent = () => new Date(Date.now() - 7 * 86400000)
export const activeKey = (id) => 'presence:' + id
export async function sync(tx, u, after) {
  const where = { recipientId: u, createdAt: { gt: recent() } }
  const last = await tx.signal.findFirst({ where, orderBy: { seq: 'desc' }, select: { seq: true } })
  return {
    throughSeq: last?.seq || 0,
    reset: !after || !(await tx.signal.count({ where: { ...where, seq: after } })),
  }
}
export async function replayMessage(tx, u, id, messageId) {
  const message = await tx.message.findFirst({
    where: { conversationId: id, senderId: u, id: messageId, conversation: visible(u) },
  })
  if (!message) throw missing()
  return projectMessage(tx, u, message)
}
async function projectMessage(tx, u, { postId, ...message }) {
  if (!postId) return message
  const allowed = await tx.post.count({ where: { id: postId, ...postScope(u) } })
  return { ...message, ...(allowed ? { resourceRef: postId } : { unavailable: true }) }
}
async function project(tx, u, row, counts) {
  const left = row.leftId === u,
    peer = left ? row.right : row.left
  const unread = counts
    ? (counts.get(row.id) ?? 0)
    : await tx.message.count({
        where: {
          conversationId: row.id,
          senderId: peer.id,
          seq: { gt: left ? row.leftRead : row.rightRead },
        },
      })
  return {
    id: row.id,
    peer,
    unread,
    readThrough: left ? row.rightRead : row.leftRead,
    updatedAt: row.updatedAt,
  }
}
export async function mailbox(tx, { n, viewer: u, id, data: d, query: q, take }) {
  if (n === 97) {
    const after = Number(q.afterSeq ?? q.after ?? 0)
    const state = await sync(tx, u, after)
    if (state.reset) return { ...state, changes: [] }
    const rows = await tx.signal.findMany({
      where: { recipientId: u, createdAt: { gt: recent() }, seq: { gt: after, lte: state.throughSeq } },
      select: { seq: true, topic: true },
      orderBy: { seq: 'asc' },
      take: 101,
    })
    return { ...state, changes: rows.slice(0, 100), hasMore: rows.length > 100 }
  }
  if (n === 90) {
    const rows = await tx.user.findMany(
      windowed({
        where: { ...memberScope(u), ...acceptedBy(u), presenceEnabled: true },
        select: actorFields,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take,
      }),
    )
    return Promise.all(
      rows.map(async (x) => ({
        ...x,
        online: (await redis.zCount(activeKey(x.id), Date.now(), '+inf')) > 0,
      })),
    )
  }
  const friend = async (peer) => {
    if (u === peer || !(await tx.user.count({ where: { id: peer, ...memberScope(u), ...acceptedBy(u) } })))
      throw missing()
  }
  if (n === 85) {
    await friend(d.userId)
    const [leftId, rightId] = [u, d.userId].sort(),
      key = { leftId, rightId }
    const row = await tx.conversation.upsert({
      where: { leftId_rightId: key },
      create: key,
      update: {},
      include,
    })
    return project(tx, u, row)
  }
  if (n === 86) {
    const rows = await tx.conversation.findMany(
      windowed({ where: visible(u), include, take, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] }),
    )
    if (!rows.length) return []
    const counts = await tx.message.groupBy({
      by: ['conversationId'],
      where: {
        OR: rows.map((row) => ({
          conversationId: row.id,
          senderId: row.leftId === u ? row.rightId : row.leftId,
          seq: { gt: row.leftId === u ? row.leftRead : row.rightRead },
        })),
      },
      _count: true,
    })
    const map = new Map(counts.map((x) => [x.conversationId, x._count]))
    return Promise.all(rows.map((row) => project(tx, u, row, map)))
  }
  const row = await tx.conversation.findFirst({ where: { id, ...visible(u) } })
  if (!row) throw missing()
  const left = u === row.leftId,
    peer = left ? row.rightId : row.leftId,
    field = left ? 'leftRead' : 'rightRead'
  if (n === 87) {
    const messages = await tx.message.findMany(
      windowed({
        where: { conversationId: id, seq: q.afterSeq ? { gt: Number(q.afterSeq) } : undefined },
        take,
        orderBy: { seq: 'desc' },
      }),
    )
    const ids = messages.map((x) => x.postId).filter(Boolean)
    const visibleIds = new Set(
      ids.length
        ? (await tx.post.findMany({ where: { id: { in: ids }, ...postScope(u) }, select: { id: true } })).map(
            (x) => x.id,
          )
        : [],
    )
    return messages.map(({ postId, ...message }) =>
      !postId
        ? message
        : { ...message, ...(visibleIds.has(postId) ? { resourceRef: postId } : { unavailable: true }) },
    )
  }
  let result = { ok: true }
  if (n === 89) {
    if (d.throughSeq <= row[field]) return result
    if (!(await tx.message.count({ where: { conversationId: id, seq: d.throughSeq } })))
      throw new AppError('Invalid sequence', 422)
    await tx.conversation.update({ where: { id }, data: { [field]: d.throughSeq } })
  } else {
    await friend(peer)
    await tx.conversation.update({ where: { id }, data: { updatedAt: new Date() } })
    if (d.resourceRef) {
      await authorizePost(tx, u, d.resourceRef)
      await authorizePost(tx, peer, d.resourceRef)
    }
    result = await projectMessage(
      tx,
      u,
      await tx.message.create({
        data: { conversationId: id, senderId: u, text: d.text ?? '', postId: d.resourceRef },
      }),
    )
  }
  await tx.signal.createMany({ data: [u, peer].map((recipientId) => ({ recipientId, topic: 'refresh' })) })
  return result
}

export async function invalidate(db, { n, viewer: u, id, req }, result) {
  const recipients = new Set([u])
  if (n === 59) {
    for (const peer of await db.user.findMany({
      where: { ...memberScope(u), ...acceptedBy(u) },
      select: { id: true },
    }))
      recipients.add(peer.id)
  }
  if ([53, 64, 65, 117].includes(n)) recipients.add(id)
  if (n === 105) recipients.add(req.params.userId)
  if ([22, 134, 29, 31, 32, 37, 39, 41].includes(n)) {
    const postId = [37, 39, 41].includes(n) ? result.postId : n === 22 ? result.id : id
    if (postId) {
      const post = await db.post.findUnique({
        where: { id: postId },
        select: { userId: true, visibility: true, groupId: true },
      })
      if (post) {
        recipients.add(post.userId)
        const scope = post.groupId
          ? { memberships: { some: { groupId: post.groupId, state: 'ACTIVE' } } }
          : post.visibility === 'PRIVATE'
            ? null
            : acceptedBy(post.userId)
        if (scope) {
          const peers = await db.user.findMany({
            where: {
              ...scope,
              ...memberScope(post.userId),
              AND: [memberScope(u)],
              sessions: { some: { revokedAt: null, expiresAt: { gt: new Date() } } },
            },
            select: { id: true },
          })
          for (const peer of peers) recipients.add(peer.id)
        }
      }
    }
  }
  await db.signal.createMany({
    data: Array.from(recipients, (recipientId) => ({ recipientId, topic: 'refresh' })),
  })
}
