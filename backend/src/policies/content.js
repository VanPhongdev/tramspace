import { applyReceipt } from '../receipts.js'
import prisma from '../lib/prisma.js'
import AppError from '../utils/AppError.js'

export const actorFields = { id: true, username: true, displayName: true, avatarUrl: true }
export const missing = () => new AppError('Không tìm thấy tài nguyên', 404)
export const acceptedBy = (id) => ({
  OR: [
    { sentRequests: { some: { receiverId: id, status: 'ACCEPTED' } } },
    { receivedRequests: { some: { senderId: id, status: 'ACCEPTED' } } },
  ],
})

export function memberScope(viewer) {
  if (!viewer) throw new AppError('Yêu cầu đăng nhập', 401)
  return {
    status: 'ACTIVE',
    blocks: { none: { targetId: viewer } },
    blockedBy: { none: { actorId: viewer } },
  }
}

// Compose the predicate into the query, before pagination or projection.
export function postScope(viewer) {
  return {
    isDeleted: false,
    restricted: false,
    user: memberScope(viewer),
    OR: [
      { groupId: null, userId: viewer },
      { groupId: null, visibility: 'PUBLIC' },
      { groupId: null, visibility: 'FRIENDS', user: acceptedBy(viewer) },
      {
        group: {
          closed: false,
          owner: memberScope(viewer),
          members: { some: { userId: viewer, state: 'ACTIVE' } },
        },
      },
    ],
  }
}

export async function authorizePost(db, viewer, id, action = 'read') {
  const post = await db.post.findFirst({
    where: { id, ...postScope(viewer) },
    select: { id: true, userId: true },
  })
  if (!post) throw missing()
  if (['edit', 'delete'].includes(action) && post.userId !== viewer)
    throw new AppError('Không có quyền thay đổi bài viết', 403)
  return post
}

// Only DB work may be retried. External calls stay outside this boundary.
export async function atomic(work) {
  for (let retry = 0; ; retry++) {
    try {
      return await prisma.$transaction((tx) => applyReceipt(tx, work), { isolationLevel: 'Serializable' })
    } catch (error) {
      const conflict =
        (error.code === 'P2002' &&
          ['Receipt', 'Membership', 'Topic', 'Attendance', 'Conversation'].includes(error.meta?.modelName)) ||
        error.code === 'P2034' ||
        ['40001', '40P01'].includes(error.meta?.code) ||
        /code: "(40001|40P01)"/.test(error.message)
      if (!conflict || retry >= 6) throw error
      await new Promise((resolve) =>
        setTimeout(resolve, Math.floor((0.5 + Math.random()) * Math.min(200, 8 * 2 ** retry))),
      )
    }
  }
}
