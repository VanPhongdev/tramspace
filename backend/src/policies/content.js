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

// Under sustained SSI contention let conflicting retries take turns *before*
// opening a transaction. Never occupy a pool connection while waiting.
let recovery
async function attempt(work, retry) {
  if (!retry && !recovery) return work()
  const previous = recovery
  let release
  const current = new Promise((resolve) => {
    release = resolve
  })
  recovery = current
  try {
    await previous
    return await work()
  } finally {
    if (recovery === current) recovery = undefined
    release()
  }
}

// Only DB work may be retried. External calls stay outside this boundary.
export async function atomic(work) {
  const started = performance.now()
  for (let retry = 0; ; retry++) {
    try {
      return await attempt(() => {
        if (performance.now() - started > 8500) throw new AppError('Thử lại sau', 503)
        return prisma.$transaction((tx) => applyReceipt(tx, work), {
          isolationLevel: 'Serializable',
          maxWait: 1000,
        })
      }, retry)
    } catch (error) {
      const conflict =
        (error.code === 'P2002' &&
          ['Receipt', 'Membership', 'Topic', 'Attendance', 'Conversation', 'SavedPost'].includes(
            error.meta?.modelName,
          )) ||
        error.code === 'P2034' ||
        ['40001', '40P01'].includes(error.meta?.code) ||
        /code: "(40001|40P01)"/.test(error.message)
      // Bound contention retries below the request deadline. Keep serializable isolation
      // and run the entire receipt transaction again against a fresh snapshot.
      if (!conflict || retry >= 10 || performance.now() - started > 7500) throw error
      if (process.env.NODE_ENV === 'production' && retry >= 2)
        console.warn(JSON.stringify({ event: 'transaction_retry', retry, code: error.code }))
      await new Promise((resolve) =>
        setTimeout(resolve, Math.floor((0.5 + Math.random()) * Math.min(800, 12 * 2 ** retry))),
      )
    }
  }
}
