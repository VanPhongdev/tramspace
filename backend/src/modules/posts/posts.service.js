import { windowed } from '../../pagination.js'
import { attach, detach } from '../upload/assets.js'
import { enqueue } from '../../outbox.js'
import AppError from '../../utils/AppError.js'
import prisma from '../../lib/prisma.js'
import {
  actorFields,
  memberScope,
  atomic,
  authorizePost,
  missing,
  postScope,
} from '../../policies/content.js'
import { toggleReaction } from '../../policies/reaction.js'

import { tags } from './tags.js'
export { tags }
export const buildPostResponse = (post) => ({
  id: post.id,
  clipId: post.reel?.id,
  groupId: post.groupId,
  version: post.version,
  reaction: post.likes?.[0]?.kind ?? null,
  assetIds: post.media
    .filter((m) => m.assetId)
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((m) => m.assetId),
  author: {
    id: post.user?.id,
    username: post.user?.username || null,
    name: post.user?.displayName || 'Người dùng',
    avatarUrl: post.user?.avatarUrl || null,
    badge: null,
  },
  createdAt: post.createdAt,
  location: null,
  visibility: post.visibility || 'PRIVATE',
  content: post.content || '',
  hasImage: Array.isArray(post.media) && post.media.some((m) => m.assetId),
  // Mảng URL tất cả ảnh theo thứ tự displayOrder
  images: Array.isArray(post.media)
    ? post.media
        .filter((m) => m.assetId)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        .map((m) => m.imageUrl)
    : [],
  imageAspect: '16/9',
  liked: Array.isArray(post.likes) && post.likes.length > 0,
  likeCount: post._count?.likes ?? 0,
  commentCount: post._count?.comments ?? 0,
  shares: 0,
  saved: Array.isArray(post.savedBy) && post.savedBy.length > 0,
  pinned: false,
})

export function includeFor(userId) {
  const edge = { where: { userId }, select: { userId: true } }
  return {
    reel: { select: { id: true } },
    user: { select: actorFields },
    media: { select: { assetId: true, imageUrl: true, displayOrder: true } },
    likes: { ...edge, select: { kind: true } },
    savedBy: edge,
    _count: {
      select: {
        comments: { where: { isDeleted: false, user: memberScope(userId) } },
        likes: { where: { user: memberScope(userId) } },
      },
    },
  }
}

// Keep aggregate work bounded by the selected page, including block-aware counts.
async function list(viewer, filter, take, skip) {
  return readPostPage(
    prisma,
    viewer,
    windowed({
      where: { AND: [postScope(viewer), filter] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
      skip,
    }),
  )
}

export async function readPostPage(db, viewer, args) {
  const rows = await db.post.findMany({
    ...args,
    include: { ...includeFor(viewer), _count: false },
  })
  if (!rows.length) return []
  const where = { postId: { in: rows.map((row) => row.id) }, user: memberScope(viewer) }
  const [comments, likes] = await Promise.all([
    db.comment.groupBy({ by: ['postId'], where: { ...where, isDeleted: false }, _count: true }),
    db.postLike.groupBy({ by: ['postId'], where, _count: true }),
  ])
  const counts = (items) => new Map(items.map((x) => [x.postId, x._count]))
  const c = counts(comments),
    l = counts(likes)
  return rows.map((row) =>
    buildPostResponse({ ...row, _count: { comments: c.get(row.id) ?? 0, likes: l.get(row.id) ?? 0 } }),
  )
}
export const getUserPosts = (userId, limit, offset, viewer) => list(viewer, { userId }, limit, offset)
export async function getFeed(viewer, take = 12, skip = 0) {
  // Resolve candidate authors before scanning posts. list rechecks audience, group, blocks and account state.
  const authors =
    await prisma.$queryRaw`SELECT following_id AS id FROM follows WHERE follower_id=${viewer}::uuid AND NOT suppressed
 UNION SELECT sender_id FROM friend_requests WHERE receiver_id=${viewer}::uuid AND status='ACCEPTED'
 UNION SELECT receiver_id FROM friend_requests WHERE sender_id=${viewer}::uuid AND status='ACCEPTED'`
  return list(viewer, { userId: { in: [viewer, ...authors.map((x) => x.id)] } }, take, skip)
}

export async function getPost(id, viewer, tx = prisma) {
  const row = await tx.post.findFirst({ where: { id, ...postScope(viewer) }, include: includeFor(viewer) })
  if (!row) throw missing()
  return buildPostResponse(row)
}

export async function getSavedPosts(userId, take, skip) {
  const rows = await prisma.savedPost.findMany(
    windowed(
      {
        where: { userId, post: postScope(userId) },
        orderBy: [{ createdAt: 'desc' }, { postId: 'desc' }],
        take,
        skip,
        include: { post: { include: includeFor(userId) } },
      },
      (postId) => ({ userId_postId: { userId, postId } }),
    ),
  )
  return rows.map((row) => buildPostResponse(row.post))
}

async function replace(tx, userId, postId, assetIds) {
  const old = await tx.media.findMany({ where: { postId } })
  if (old.some((m) => !m.assetId)) throw new AppError('Ảnh cũ cần đối soát', 409)
  for (const m of old) {
    if (assetIds.includes(m.assetId)) {
      await tx.media.update({ where: { id: m.id }, data: { displayOrder: assetIds.indexOf(m.assetId) } })
    } else {
      await tx.media.delete({ where: { id: m.id } })
      await detach(tx, m.assetId)
    }
  }
  for (const [displayOrder, id] of assetIds.entries()) {
    if (!old.some((m) => m.assetId === id))
      await tx.media.create({ data: { postId, displayOrder, ...(await attach(tx, userId, id, 'POST')) } })
  }
}
export const createPost = (userId, { content = '', visibility = 'FRIENDS', assetIds = [], groupId }) =>
  atomic(async (db) => {
    if (!content && !assetIds.length) throw new AppError('Bài rỗng', 422)
    if (
      groupId &&
      !(await db.membership.count({
        where: { groupId, userId, state: 'ACTIVE', group: { closed: false, owner: memberScope(userId) } },
      }))
    )
      throw missing()
    const { id } = await db.post.create({
      data: { userId, content, visibility: groupId ? 'PRIVATE' : visibility, groupId, tags: tags(content) },
    })
    await replace(db, userId, id, assetIds)
    await db.user.update({ where: { id: userId }, data: { postsCount: { increment: 1 } } })
    await enqueue(db, 'post.created', id, { id })
    return buildPostResponse(await db.post.findUniqueOrThrow({ where: { id }, include: includeFor(userId) }))
  })
export const updatePost = (viewer, id, { content, visibility, assetIds, version }) =>
  atomic(async (db) => {
    await authorizePost(db, viewer, id, 'edit')
    const prior = await db.post.findUniqueOrThrow({ where: { id } })
    if (version !== undefined && version !== prior.version) throw new AppError('Bài đã thay đổi', 409)
    if (assetIds?.length && (await db.clip.count({ where: { postId: id } })))
      throw new AppError('Mixed media', 422)
    if (assetIds) await replace(db, viewer, id, assetIds)
    if (
      !(content ?? prior.content)?.trim() &&
      !(await db.media.count({ where: { postId: id, assetId: { not: null } } }))
    )
      throw new AppError('Bài rỗng', 422)
    return buildPostResponse(
      await db.post.update({
        where: { id },
        data: {
          content,
          tags: content === undefined ? undefined : { set: [], ...tags(content) },
          visibility: prior.groupId ? 'PRIVATE' : visibility,
          version: { increment: 1 },
        },
        include: includeFor(viewer),
      }),
    )
  })
export const deletePost = (viewer, id) =>
  atomic(async (db) => {
    await authorizePost(db, viewer, id, 'delete')
    for (const row of await db.media.findMany({ where: { postId: id, assetId: { not: null } } })) {
      await db.media.delete({ where: { id: row.id } })
      await detach(db, row.assetId)
    }
    await db.post.update({ where: { id }, data: { isDeleted: true, deletedAt: new Date() } })
    const postsCount = await db.post.count({ where: { userId: viewer, isDeleted: false } })
    await db.user.update({ where: { id: viewer }, data: { postsCount } })
    return { deleted: true }
  })

export const toggleLike = (userId, postId, kind) =>
  atomic(async (db) => {
    await authorizePost(db, userId, postId, 'react')
    return toggleReaction(db, 'post', postId, userId, kind)
  })

export const toggleSavePost = (userId, postId, desired) =>
  atomic(async (db) => {
    await authorizePost(db, userId, postId, 'save')
    const data = { userId, postId }
    if (desired !== undefined) {
      if (desired) await db.savedPost.createMany({ data: [data], skipDuplicates: true })
      else await db.savedPost.deleteMany({ where: data })
      return { saved: desired }
    }
    const removed = await db.savedPost.deleteMany({ where: data })
    if (!removed.count) await db.savedPost.create({ data })
    return { saved: !removed.count }
  })
