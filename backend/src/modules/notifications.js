import { pages } from '../pagination.js'
import { atomic, memberScope, postScope, missing } from '../policies/content.js'
import { shareScope } from '../policies/share.js'

// Identical policy at delivery, list, count and read. No stored display text.
function allowed(u) {
  return {
    recipientId: u,
    actor: memberScope(u),
    AND: [
      { OR: [{ postId: null }, { post: postScope(u) }] },
      {
        OR: [
          { commentId: null },
          { comment: { isDeleted: false, user: memberScope(u), post: postScope(u) } },
        ],
      },
      { OR: [{ shareId: null }, { share: shareScope(u) }] },
      {
        OR: [
          { requestId: null },
          { kind: 'friend.requested', request: { status: 'PENDING' } },
          { kind: 'friend.accepted', request: { status: 'ACCEPTED' } },
        ],
      },
    ],
  }
}
export function consume(event) {
  return atomic(async (tx) => {
    const { id: eventId, topic: kind, payload: p } = event
    let actorId, recipientId, postId, commentId, requestId, shareId
    if (kind.startsWith('friend.')) {
      const row = await tx.friendRequest.findUnique({ where: { id: p.id } })
      if (!row || row.status !== (kind === 'friend.requested' ? 'PENDING' : 'ACCEPTED')) return
      requestId = p.id
      actorId = kind === 'friend.requested' ? row.senderId : row.receiverId
      recipientId = kind === 'friend.requested' ? row.receiverId : row.senderId
    } else if (kind === 'share.created') {
      const row = await tx.share.findUnique({ where: { id: p.id }, include: { source: true } })
      if (!row) return
      shareId = row.id
      postId = row.sourceId
      actorId = row.actorId
      recipientId = row.source.userId
    } else if (kind === 'follow.created') {
      actorId = p.actorId
      recipientId = p.recipientId
      if (
        !(await tx.follow.count({
          where: { followerId: actorId, followingId: recipientId, suppressed: false },
        }))
      )
        return
    } else {
      commentId = kind === 'comment.created' ? p.id : p.commentId
      if (commentId) {
        const c = await tx.comment.findUnique({
          where: { id: commentId },
          include: { post: true, parentComment: true },
        })
        if (!c) return
        postId = c.postId
        actorId = p.actorId || c.userId
        recipientId = p.actorId ? c.userId : c.parentComment?.userId || c.post.userId
      } else {
        postId = p.postId
        actorId = p.actorId
        recipientId = (await tx.post.findUnique({ where: { id: postId } }))?.userId
      }
    }
    if (
      !recipientId ||
      actorId === recipientId ||
      !(await tx.user.count({ where: { id: recipientId, notifications: true, ...memberScope(actorId) } }))
    )
      return
    await tx.notification.createMany({
      data: [{ actorId, recipientId, kind, eventId, postId, commentId, requestId, shareId }],
      skipDuplicates: true,
    })
    if (!(await tx.notification.count({ where: { eventId, ...allowed(recipientId) } })))
      await tx.notification.deleteMany({ where: { eventId, recipientId } })
    else await tx.signal.create({ data: { recipientId, topic: 'refresh' } })
  })
}
export async function notices(tx, n, ctx) {
  const { viewer: u, id, data, query, take } = ctx,
    where = allowed(u)
  if (n === 73) {
    const pg = pages.getStore()
    ctx.noticeMeta = { unread: await tx.notification.count({ where: { ...where, readAt: null } }) }
    const rows = await tx.notification.findMany({
      where: {
        ...where,
        createdAt: { lte: new Date(pg.snapshot) },
        seq: { gt: Number(query.after || 0), lt: pg.last },
      },
      orderBy: { seq: 'desc' },
      take,
      select: {
        id: true,
        seq: true,
        kind: true,
        readAt: true,
        postId: true,
        shareId: true,
        createdAt: true,
        actor: { select: { id: true, displayName: true, username: true, avatarUrl: true } },
      },
    })
    return rows.map(({ readAt, ...r }) => ({ ...r, read: !!readAt }))
  }
  if (n === 74 && !(await tx.notification.count({ where: { ...where, id } }))) throw missing()
  await tx.notification.updateMany({
    where: { ...where, ...(n === 74 ? { id } : { seq: { lte: data.throughSeq } }), readAt: null },
    data: { readAt: new Date() },
  })
  return { ok: true }
}
