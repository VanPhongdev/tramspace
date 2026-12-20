import db from '../lib/prisma.js'
import { roles } from './administration.js'
import { atomic, actorFields, authorizePost, memberScope, postScope, missing } from '../policies/content.js'
import { windowed } from '../pagination.js'
import { readComment } from './comments/comments.service.js'
import { enqueue } from '../outbox.js'
import { review, grant } from './reports.js'
import { notices } from './notifications.js'
import { readShare, shareScope, shareFields } from '../policies/share.js'
import AppError from '../utils/AppError.js'

const actor = (x) => ({
  ...x,
  name: x.displayName || x.username || 'TramSpace',
  handle: x.username,
  avatarRef: x.avatarUrl,
})
const conflict = () => new AppError('Dữ liệu đã thay đổi', 409)
export function core(n, ctx) {
  const { viewer: u, id, data: d, query: q, take } = ctx
  const members = memberScope(u)
  // Search is one read projection. It does not need a serializable write transaction.
  const execute = n === 60 ? (read) => db.$transaction(read, { isolationLevel: 'RepeatableRead' }) : atomic
  return execute(async (tx) => {
    const list = (where, select, key = 'id', unique) =>
      windowed({ where, select, orderBy: [{ createdAt: 'desc' }, { [key]: 'desc' }], take }, unique)
    if (n >= 67 && n <= 72) return review(tx, n, ctx, list)
    if (n >= 73 && n <= 75) return notices(tx, n, ctx)
    switch (n) {
      case 41: {
        const row = await tx.comment.findFirst({
          where: { id, userId: u, isDeleted: false, post: postScope(u) },
        })
        if (!row) throw missing()
        if (row.version !== d.version) throw conflict()
        await tx.comment.update({ where: { id }, data: { content: d.text, version: { increment: 1 } } })
        return readComment(tx, id, u)
      }
      case 42: {
        await authorizePost(tx, u, id)
        const row = await tx.share.create({ data: { actorId: u, sourceId: id, ...d }, select: shareFields })
        await enqueue(tx, 'share.created', row.id, { id: row.id })
        return row
      }
      case 43:
        await tx.share.updateMany({
          where: { id, actorId: u, deletedAt: null },
          data: { deletedAt: new Date() },
        })
        return { ok: true }
      case 44:
        return readShare(tx, u, id)
      case 126:
        return tx.share.findMany(list(shareScope(u), shareFields))
      case 129:
        await tx.savedPost.deleteMany({ where: { userId: u, post: { isNot: postScope(u) } } })
        return { ok: true }
      case 127:
        await tx.savedPost.deleteMany({ where: { postId: id, userId: u } })
        return { ok: true }
      case 128: {
        const row = await tx.comment.findFirst({
          where: { id, isDeleted: false, user: members, post: postScope(u) },
        })
        if (!row) throw missing()
        const rows = await tx.commentLike.findMany(
          list(
            { commentId: id, user: members },
            { kind: true, user: { select: actorFields } },
            'userId',
            (userId) => ({ userId_commentId: { userId, commentId: id } }),
          ),
        )
        return rows.map((r) => ({ ...actor(r.user), kind: r.kind }))
      }
      case 54: {
        const incoming = q.direction === 'incoming',
          other = incoming ? 'sender' : 'receiver'
        const rows = await tx.friendRequest.findMany(
          list(
            {
              status: 'PENDING',
              [incoming ? 'receiverId' : 'senderId']: u,
              [other]: { ...members, id: q.userId },
            },
            { id: true, senderId: true, receiverId: true, [other]: { select: actorFields } },
          ),
        )
        return rows.map((r) => ({
          id: r.id,
          from: r.senderId,
          to: r.receiverId,
          version: 1,
          state: 'PENDING',
          actor: actor(r[other]),
        }))
      }
      case 57: {
        const from = q.direction === 'followers' ? 'followingId' : 'followerId',
          other = from === 'followingId' ? 'follower' : 'following'
        const rows = await tx.follow.findMany(
          list(
            { [from]: u, suppressed: false, [other]: members },
            { source: true, [other]: { select: actorFields } },
            other + 'Id',
            (id) => ({ followerId_followingId: { [from]: u, [other + 'Id']: id } }),
          ),
        )
        return rows.map((r) => ({ ...actor(r[other]), source: r.source }))
      }
      case 66: {
        const rows = await tx.block.findMany(
          list(
            { actorId: u },
            { target: { select: { id: true, displayName: true } } },
            'targetId',
            (targetId) => ({ actorId_targetId: { actorId: u, targetId } }),
          ),
        )
        return rows.map(({ target }) => ({ id: target.id, name: target.displayName || 'TramSpace' }))
      }
      case 58:
      case 59:
      case 61:
      case 62: {
        const privacy = n < 61
        if (d.version) {
          const result = await tx.user.updateMany({
            where: { id: u, version: d.version },
            data: {
              version: { increment: 1 },
              presenceEnabled: d.presence,
              friendListVisibility: d.friendList,
              defaultAudience: d.defaultAudience,
              notifications: d.notifications,
              locale: d.locale,
            },
          })
          if (!result.count) throw conflict()
        }
        const x = await tx.user.findUniqueOrThrow({
          where: { id: u },
          select: {
            version: true,
            friendListVisibility: true,
            presenceEnabled: true,
            defaultAudience: true,
            notifications: true,
            locale: true,
          },
        })
        return privacy
          ? {
              version: x.version,
              presence: x.presenceEnabled,
              friendList: x.friendListVisibility,
              defaultAudience: x.defaultAudience,
            }
          : {
              version: x.version,
              locale: x.locale,
              notifications: x.notifications,
              canReview: await grant(tx, u),
              roles: await roles(tx, u),
              identities: (
                await tx.identity.findMany({ where: { userId: u }, select: { provider: true } })
              ).map((x) => x.provider),
            }
      }
      case 60: {
        const match = { contains: q.q.normalize('NFC').replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' }
        if (q.type === 'people')
          return (
            await tx.user.findMany(
              list({ ...members, OR: [{ username: match }, { displayName: match }] }, actorFields),
            )
          ).map(actor)
        return tx.post
          .findMany(
            list(
              { ...postScope(u), content: match },
              { id: true, content: true, user: { select: actorFields } },
            ),
          )
          .then((rows) =>
            rows.map((r) => ({ id: r.id, snippet: r.content.slice(0, 180), actor: actor(r.user) })),
          )
      }
      default:
        throw missing()
    }
  })
}
