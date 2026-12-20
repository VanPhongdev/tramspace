import { windowed } from '../../pagination.js'
import { applyReceipt } from '../../receipts.js'
import { enqueue } from '../../outbox.js'
import prisma from '../../lib/prisma.js'
import AppError from '../../utils/AppError.js'
import { acceptedBy, actorFields, memberScope, missing } from '../../policies/content.js'

// An ACCEPTED request is the canonical friendship in M1. Lock both endpoints
// in UUID order so overlapping pairs cannot lose a user's counter updates.
const directions = (a, b) => [
  { senderId: a, receiverId: b },
  { senderId: b, receiverId: a },
]
async function pair(a, b, work, allowBlocked = false) {
  if (a === b) throw new AppError('Không thể thao tác với chính mình', 400)
  return prisma.$transaction((db) =>
    applyReceipt(db, async (db) => {
      const users =
        await db.$queryRaw`SELECT id,status FROM users WHERE id IN (${a}::uuid,${b}::uuid) ORDER BY id FOR UPDATE`
      if (users.length !== 2 || users.some((u) => u.status !== 'ACTIVE' && (!allowBlocked || u.id === a)))
        throw missing()
      if (
        !allowBlocked &&
        !(await db.user.findFirst({ where: { id: b, ...memberScope(a) }, select: { id: true } }))
      )
        throw missing()
      const result = await work(db)
      for (const id of [a, b]) {
        const followingCount = await db.follow.count({ where: { followerId: id, suppressed: false } })
        const followersCount = await db.follow.count({ where: { followingId: id, suppressed: false } })
        const friendsCount = await db.friendRequest.count({
          where: { status: 'ACCEPTED', OR: [{ senderId: id }, { receiverId: id }] },
        })
        await db.user.update({
          where: { id },
          data: { followingCount, followersCount, friendsCount },
          select: { id: true },
        })
      }
      return { success: true, ...(result?.id ? { id: result.id } : {}) }
    }),
  )
}

export const sendFriendRequest = (a, b, id) =>
  pair(a, b, async (db) => {
    const active = await db.friendRequest.findFirst({
      where: { OR: directions(a, b), status: { in: ['ACCEPTED', 'PENDING'] } },
    })
    if (active?.senderId === a && active.status === 'PENDING') return active
    if (active) throw new AppError('Đã có quan hệ hoặc lời mời', 409)
    const row = await db.friendRequest.create({ data: { senderId: a, receiverId: b, status: 'PENDING' } })
    await enqueue(db, 'friend.requested', row.id, { id: row.id })
    return row
  })

export const cancelFriendRequest = (a, b, id) =>
  pair(a, b, (db) =>
    db.friendRequest.deleteMany({ where: { id, senderId: a, receiverId: b, status: 'PENDING' } }),
  )
export const rejectFriendRequest = (a, b, id) =>
  pair(a, b, async (db) => {
    const result = await db.friendRequest.updateMany({
      where: { id, senderId: b, receiverId: a, status: 'PENDING' },
      data: { status: 'REJECTED' },
    })
    if (result.count) await settleRequest(db, a, b, id)
  })

function settleRequest(db, recipientId, actorId, requestId) {
  return db.notification.updateMany({
    where: { recipientId, actorId, requestId, kind: 'friend.requested', readAt: null },
    data: { readAt: new Date() },
  })
}

export const acceptFriendRequest = (a, b, id) =>
  pair(a, b, async (db) => {
    const where = { id, senderId: b, receiverId: a }
    const result = await db.friendRequest.updateMany({
      where: { ...where, status: 'PENDING' },
      data: { status: 'ACCEPTED' },
    })
    if (!result.count) {
      if (await db.friendRequest.findFirst({ where: { ...where, status: 'ACCEPTED' } })) return
      throw missing()
    }
    const accepted = await db.friendRequest.findFirst({ where: { ...where, status: 'ACCEPTED' } })
    await settleRequest(db, a, b, accepted.id)
    await enqueue(db, 'friend.accepted', accepted.id, { id: accepted.id })
    await db.follow.createMany({
      data: [edge(a, b), edge(b, a)].map((e) => ({ ...e, source: 'FRIENDSHIP' })),
      skipDuplicates: true,
    })
  })

const edge = (followerId, followingId) => ({ followerId, followingId })
export const followUser = (a, b) =>
  pair(a, b, async (db) => {
    const prior = await db.follow.findFirst({ where: { ...edge(a, b), suppressed: false } })
    if (!prior) await enqueue(db, 'follow.created', crypto.randomUUID(), { actorId: a, recipientId: b })
    return db.follow.upsert({
      where: { followerId_followingId: edge(a, b) },
      create: { ...edge(a, b), source: 'EXPLICIT' },
      update: { source: 'EXPLICIT', suppressed: false },
    })
  })
export const unfollowUser = (a, b) =>
  pair(a, b, (db) =>
    db.follow.updateMany({
      where: edge(a, b),
      data: { suppressed: true },
    }),
  )

export const unfriend = (a, b) =>
  pair(a, b, async (db) => {
    const removed = await db.friendRequest.deleteMany({ where: { OR: directions(a, b), status: 'ACCEPTED' } })
    if (removed.count)
      await db.follow.deleteMany({ where: { OR: [edge(a, b), edge(b, a)], source: 'FRIENDSHIP' } })
  })

export const blockUser = (a, b) =>
  pair(
    a,
    b,
    async (db) => {
      const key = { actorId: a, targetId: b }
      await db.block.upsert({ where: { actorId_targetId: key }, create: key, update: {} })
      await db.friendRequest.deleteMany({
        where: { OR: directions(a, b), status: { in: ['ACCEPTED', 'PENDING'] } },
      })
      // Keep even legacy UNKNOWN rows for reconciliation. Unblock never reactivates them.
      await db.follow.updateMany({ where: { OR: [edge(a, b), edge(b, a)] }, data: { suppressed: true } })
    },
    true,
  )
export const unblockUser = (a, b) =>
  pair(a, b, (db) => db.block.deleteMany({ where: { actorId: a, targetId: b } }), true)

export async function getUserFriends(id, viewer, take, skip) {
  const owner = await prisma.user.findFirst({
    where: {
      id,
      ...memberScope(viewer),
      OR: [
        { id: viewer },
        { friendListVisibility: 'PUBLIC' },
        { friendListVisibility: 'FRIENDS', ...acceptedBy(viewer) },
      ],
    },
    select: { id: true },
  })
  if (!owner) throw missing()
  const friends = await prisma.user.findMany(
    windowed({
      where: { ...memberScope(viewer), ...acceptedBy(id) },
      take,
      skip,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: actorFields,
    }),
  )
  return friends.map(({ id, displayName: name, username, avatarUrl }) => ({ id, name, username, avatarUrl }))
}
