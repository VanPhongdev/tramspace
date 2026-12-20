import { windowed } from '../../pagination.js'
import { enqueue } from '../../outbox.js'
import { actorFields, memberScope, missing, authorizePost, atomic } from '../../policies/content.js'
import { toggleReaction } from '../../policies/reaction.js'
import AppError from '../../utils/AppError.js'

const getInitials = (name) => {
  if (!name) return '??'
  const parts = name.trim().split(/\s+/)
  return parts.length === 1
    ? parts[0].slice(0, 2).toUpperCase()
    : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

const COLORS = ['#14b8a6', '#6063ee', '#f38764', '#4648d4', '#005048', '#e11d48', '#0f766e', '#4f46e5']
const getColorFromId = (id) => {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) % COLORS.length
  }
  return COLORS[hash]
}

const formatRelativeTime = (date) => {
  if (!date) return ''
  const now = new Date()
  const diffMs = now.getTime() - new Date(date).getTime()
  const diffMinutes = Math.floor(diffMs / 60000)
  if (diffMinutes < 1) return 'Vừa xong'
  if (diffMinutes < 60) return `${diffMinutes} phút trước`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} giờ trước`
  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays} ngày trước`
}

const buildCommentResponse = (comment) => {
  if (comment.isDeleted) {
    return {
      id: comment.id,
      postId: comment.postId,
      parentId: comment.parentCommentId,
      isDeleted: true,
      content: 'Bình luận này đã bị xóa.',

      replyCount: comment._count.replies,
      replies: [],
    }
  }

  return {
    id: comment.id,
    postId: comment.postId,
    parentId: comment.parentCommentId,
    version: comment.version,
    content: comment.content,
    createdAt: comment.createdAt,
    time: formatRelativeTime(comment.createdAt),
    likeCount: comment._count.likes,
    reaction: comment.likes?.[0]?.kind ?? null,
    liked: Array.isArray(comment.likes) && comment.likes.length > 0,
    replyCount: comment._count.replies,
    isDeleted: false,
    author: {
      id: comment.user?.id,
      username: comment.user?.username || null,
      name: comment.user?.displayName || 'Người dùng',
      avatarUrl: comment.user?.avatarUrl || null,
      initials: getInitials(comment.user?.displayName || 'ND'),
      color: getColorFromId(comment.user?.id || comment.id),
      badge: null,
      badgeColor: '#6063ee',
    },
    replies: [], // Sẽ được fetch riêng hoặc kèm theo
  }
}

const visible = (viewer) => ({ isDeleted: false, user: memberScope(viewer) })
const projection = (viewer) => ({
  user: { select: actorFields },
  likes: { where: { userId: viewer }, select: { kind: true } },
  _count: {
    select: {
      replies: { where: visible(viewer) },
      likes: { where: { user: memberScope(viewer) } },
    },
  },
})

async function target(db, id, viewer, allowDeleted = false) {
  const comment = await db.comment.findFirst({
    where: {
      id,
      ...(allowDeleted ? { OR: [visible(viewer), { replies: { some: visible(viewer) } }] } : visible(viewer)),
    },
    select: { postId: true, parentCommentId: true, id: true },
  })
  if (!comment) throw missing()
  await authorizePost(db, viewer, comment.postId)
  return comment
}

function thread(db, viewer, postId, parentCommentId, take, skip) {
  if (skip < 0 || take < 1) throw new AppError('Phân trang không hợp lệ', 400)
  return db.comment
    .findMany(
      windowed({
        where: { postId, parentCommentId, OR: [visible(viewer), { replies: { some: visible(viewer) } }] },
        include: {
          ...projection(viewer),
          user: {
            select: {
              ...actorFields,
              status: true,
              blocks: { where: { targetId: viewer }, select: { actorId: true } },
              blockedBy: { where: { actorId: viewer }, select: { targetId: true } },
            },
          },
        },
        take,
        skip,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    )
    .then((rows) =>
      rows.map((row) => {
        if (row.user.blocks.length || row.user.blockedBy.length || row.user.status !== 'ACTIVE')
          return buildCommentResponse({ ...row, isDeleted: true })
        return buildCommentResponse(row)
      }),
    )
}

export const getPostComments = (postId, take, skip, viewer) =>
  atomic(async (db) => {
    await authorizePost(db, viewer, postId)
    return thread(db, viewer, postId, null, take, skip)
  })
export const getCommentReplies = (id, take, skip, viewer) =>
  atomic(async (db) => {
    const parent = await target(db, id, viewer, true)
    return thread(db, viewer, parent.postId, id, take, skip)
  })

export async function recount(db, postId, parentCommentId) {
  const commentCount = await db.comment.count({ where: { postId, isDeleted: false } })
  await db.post.update({ where: { id: postId }, data: { commentCount } })
  if (parentCommentId) {
    const replyCount = await db.comment.count({ where: { parentCommentId, isDeleted: false } })
    await db.comment.update({ where: { id: parentCommentId }, data: { replyCount } })
  }
}

async function insert(db, userId, postId, content, parentCommentId = null) {
  if (content.length > 2000) throw new AppError('Bình luận quá dài', 400)
  // Serialize concurrent writers before the parent validation trigger takes a share lock.
  await db.$queryRaw`SELECT id FROM posts WHERE id=${postId}::uuid FOR UPDATE`
  const row = await db.comment.create({
    data: { userId, postId, parentCommentId, content: content.trim() },
    include: projection(userId),
  })
  await enqueue(db, 'comment.created', row.id, { id: row.id, postId })
  await recount(db, postId, parentCommentId)
  return buildCommentResponse(row)
}

export const createComment = (viewer, id, text) =>
  atomic(async (db) => {
    await authorizePost(db, viewer, id, 'comment')
    return insert(db, viewer, id, text)
  })
export const createReply = (viewer, id, text, postId) =>
  atomic(async (db) => {
    const parent = await target(db, id, viewer)
    if (parent.parentCommentId || (postId !== undefined && postId !== parent.postId))
      throw new AppError('Phản hồi không hợp lệ', 400)
    return insert(db, viewer, parent.postId, text, id)
  })

// Personal erasure is independent of post access. Never return parent details.
export const deleteComment = (userId, id) =>
  atomic(async (db) => {
    const where = { id, userId, isDeleted: false }
    const row = await db.comment.findFirst({ where, select: { postId: true, parentCommentId: true } })
    if (!row) throw missing()
    const changed = await db.comment.updateMany({ where, data: { isDeleted: true, deletedAt: new Date() } })
    if (changed.count) await recount(db, row.postId, row.parentCommentId)
    return { success: true }
  })

export const toggleLikeComment = (userId, id, kind) =>
  atomic(async (db) => {
    await target(db, id, userId)
    return toggleReaction(db, 'comment', id, userId, kind)
  })

export async function readComment(tx, id, viewer) {
  return buildCommentResponse(
    await tx.comment.findUniqueOrThrow({ where: { id }, include: projection(viewer) }),
  )
}
