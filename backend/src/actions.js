import { visual } from './modules/visual.js'
import { oauth } from './modules/auth/oauth.js'
import { mailbox } from './modules/mailbox.js'
import { network } from './modules/network.js'
import { administration } from './modules/administration.js'
import { core } from './modules/core.js'
import { windowed } from './pagination.js'
import db from './lib/prisma.js'
import * as auth from './modules/auth/auth.service.js'
import * as users from './modules/user/user.service.js'
import * as posts from './modules/posts/posts.service.js'
import * as comments from './modules/comments/comments.service.js'
import * as friends from './modules/friends/friends.service.js'
import * as assets from './modules/upload/assets.js'
import { getHomeData } from './modules/home/home.service.js'
import { live } from './middlewares/auth.middleware.js'
import { missing, memberScope, authorizePost, atomic } from './policies/content.js'

export async function action(n, ctx) {
  const { req, res, data: d, id, legacy, take, skip, viewer: u } = ctx
  // Trend snapshots use Redis outside the retryable transaction. Ranking is one SQL statement.
  if (n === 94) return network(db, ctx)
  if (n === 133 || (n >= 91 && n <= 96) || (n >= 98 && n <= 111)) return atomic((tx) => network(tx, ctx))
  if ((n >= 115 && n <= 122) || [135, 136, 137].includes(n)) return atomic((tx) => administration(tx, ctx))
  if ((n >= 85 && n <= 90) || n === 97) return atomic((tx) => mailbox(tx, ctx))
  if (n >= 112 && n <= 114) return oauth(ctx)
  if ((n >= 76 && n <= 84) || [130, 131, 132, 134].includes(n)) return visual(ctx)
  const p = {
    groupId: d.groupId,
    content: d.text ?? d.content,
    visibility: d.audience ?? d.visibility,
    assetIds: d.assetIds,
    version: d.version,
  }
  switch (n) {
    case 1:
      return auth.register({
        ...d,
        displayName: d.name ?? d.displayName,
        gender: { MALE: 0, FEMALE: 1, OTHER: 2 }[d.gender],
        dateOfBirth: d.dateOfBirth ? new Date(d.dateOfBirth) : undefined,
      })
    case 2:
      return auth.login(req, res, d)
    case 3:
      return auth.rotate(req, res)
    case 4:
      return u ? auth.revoke(req, res, req.user.sid) : auth.rotate(req, res, true)
    case 5:
      return users.getUserById(u)
    case 6:
      return db.session.findMany(
        windowed({
          where: { ...live(), userId: u },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take,
          skip,
          select: {
            id: true,
            device: true,
            remember: true,
            createdAt: true,
            lastActiveAt: true,
            expiresAt: true,
          },
        }),
      )
    case 7:
      return auth.revoke(req, res)
    case 8:
      return auth.revoke(req, res, id)
    case 9:
      return auth.csrf(req, res)
    case 10:
      return auth.requestCode(d.email, 'VERIFY')
    case 11:
    case 13:
      return auth.confirm(d)
    case 12:
      return auth.requestCode(d.email, 'RESET')
    case 14:
      return users.getProfileByHandle(req.params.handle, u)
    case 15: {
      const { name, ...rest } = d
      return users.updateProfile(u, name ? { ...rest, displayName: name } : rest)
    }
    case 16:
      return users.updateProfile(u, { username: d.handle ?? d.username, version: d.version })
    case 17:
    case 19:
      return users.updateProfile(u, { avatarAssetId: d.assetId ?? null, version: d.version })
    case 18:
    case 20:
      return users.updateProfile(u, { coverAssetId: d.assetId ?? null, version: d.version })
    case 21:
      return legacy ? getHomeData(u) : posts.getFeed(u, take, skip)
    case 22:
      return posts.createPost(u, p)
    case 23:
      return legacy
        ? { endpoint: '/api/v1/uploads', draftId: crypto.randomUUID(), method: 'POST' }
        : assets.reserve(u, d)
    case 24:
      return assets.confirm(u, id, d)
    case 25:
      return atomic(async (tx) => {
        const a = await tx.asset.findFirst({ where: { id, ownerId: u } })
        if (!a || a.state === 'ATTACHED') throw missing()
        if (['RESERVED', 'READY'].includes(a.state)) await assets.detach(tx, id)
        return { success: true }
      })
    case 26:
      return assets.content(u, id)
    case 27:
      return posts.getUserPosts(legacy ? (await users.getProfileByHandle(id, u)).id : id, take, skip, u)
    case 28:
      return posts.getPost(id, u)
    case 29:
      return posts.updatePost(u, id, p)
    case 30:
      return posts.deletePost(u, id)
    case 31:
    case 32:
      return posts.toggleLike(u, id, legacy ? d.kind : (d.type ?? null))
    case 33:
    case 34:
      return comments.toggleLikeComment(u, id, legacy ? d.kind : (d.type ?? null))
    case 35:
      return atomic(async (tx) => {
        await authorizePost(tx, u, id)
        return tx.postLike.findMany(
          windowed(
            {
              where: { postId: id, user: memberScope(u) },
              take,
              skip,
              orderBy: [{ createdAt: 'desc' }, { userId: 'desc' }],
              select: {
                userId: true,
                kind: true,
                user: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
              },
            },
            (userId) => ({ userId_postId: { userId, postId: id } }),
          ),
        )
      })
    case 36:
      return comments.getPostComments(id, take, skip, u)
    case 37:
      return comments.createComment(u, id, p.content)
    case 38:
      return comments.getCommentReplies(id, take, skip, u)
    case 39:
      return comments.createReply(u, id, p.content, d.postId)
    case 40:
      return comments.deleteComment(u, id)
    case 45:
      return posts.getSavedPosts(u, take, skip)
    case 46:
    case 47:
      return posts.toggleSavePost(u, id, legacy ? undefined : n === 46)
    case 48:
      return friends.getUserFriends(id, u, take, skip)
    case 49:
      return friends.sendFriendRequest(u, id ?? d.userId)
    case 50:
    case 51:
    case 52: {
      let other = id
      if (!legacy) {
        const row = await db.friendRequest.findFirst({
          where: { id, ...(n === 50 ? { senderId: u } : { receiverId: u }) },
        })
        if (!row) throw missing()
        other = n === 50 ? row.receiverId : row.senderId
      }
      return [friends.cancelFriendRequest, friends.acceptFriendRequest, friends.rejectFriendRequest][n - 50](
        u,
        other,
        legacy ? undefined : id,
      )
    }
    case 53:
      return friends.unfriend(u, id)
    case 55:
      return friends.followUser(u, id)
    case 56:
      return friends.unfollowUser(u, id)
    case 63:
      return auth.changePassword(u, d)
    case 64:
      return friends.blockUser(u, id)
    case 65:
      return friends.unblockUser(u, id)
    default:
      return core(n, ctx)
  }
}
