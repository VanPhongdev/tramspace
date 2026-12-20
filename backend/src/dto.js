import { getUserById } from './modules/user/user.service.js'
import db from './lib/prisma.js'

const actor = (u) => ({
  ...u,
  name: u.name ?? u.displayName ?? 'Người dùng',
  handle: u.username ?? null,
  avatarRef: u.avatarUrl ?? null,
})
const self = (u) => ({
  ...actor(u),
  verified: u.isEmailVerified,
  profile: { bio: u.bio, links: u.links, coverRef: u.coverUrl },
  settings: { friendList: u.friendListVisibility, presence: u.presenceEnabled },
})
export async function dto(n, x, { viewer: u, id, req, data }) {
  if (Array.isArray(x)) return Promise.all(x.map((row) => dto(n, row, { viewer: u, id, req, data })))
  if ([1, 11].includes(n))
    return { ...x, state: x.status, nextAction: x.status === 'ACTIVE' ? 'LOGIN' : 'VERIFY' }
  if ([2, 3].includes(n)) {
    const session = await db.session.findUniqueOrThrow({
      where: { id: x.sessionId },
      select: { userId: true },
    })
    return {
      ...x,
      expiresAt: new Date(JSON.parse(Buffer.from(x.accessToken.split('.')[1], 'base64url')).exp * 1000),
      self: self(await getUserById(session.userId)),
    }
  }
  if ([10, 12].includes(n))
    return { ...x, accepted: true, opaqueRequestId: x.challengeId, nextAction: 'CHECK_EMAIL' }
  if ([5, 15, 16, 17, 18, 19, 20].includes(n)) return self(x)
  if (n === 6) return { ...x, current: x.id === req.user.sid, deviceLabel: x.device }
  if (n === 14) return { ...actor(x), coverRef: x.coverUrl }
  if ([21, 22, 27, 28, 29, 45, 83, 84, 92, 93, 106, 134].includes(n))
    return {
      ...x,
      author: actor(x.author),
      text: x.content,
      audience: x.visibility,
      assets: x.assetIds.map((id, i) => ({ id, src: x.images[i] })),
      counts: { likes: x.likeCount, comments: x.commentCount },
      viewerState: {
        isLiked: x.liked,
        isSaved: x.saved,
        reaction: x.reaction,
        canEdit: u === x.author.id,
        canDelete: u === x.author.id,
      },
    }
  if (n === 23)
    return {
      ...x,
      draftId: data.draftId,
      reservations: x.assets.map((a) => ({
        ...a,
        assetId: a.id,
        constraints: { maxBytes: 8388608 },
        providerParams: { method: 'POST', url: '/api/v1/assets/' + a.id + '/confirm' },
      })),
    }
  if (n === 24) return { ...x, kind: 'IMAGE', version: 1 }
  if (n === 35) return { ...actor(x.user), kind: x.kind, userId: x.userId }
  if ([36, 37, 38, 39, 41].includes(n))
    return {
      ...x,
      state: x.isDeleted ? 'DELETED' : 'ACTIVE',
      version: x.version ?? 1,
      ...(x.author ? { author: actor(x.author), text: x.content } : {}),
    }
  if (n === 48) return actor(x)
  if (n === 49) return { ...x, from: u, to: data.userId, state: 'PENDING', version: 1 }
  if ([51, 55, 56].includes(n)) {
    const other = n === 51 ? (await db.friendRequest.findUnique({ where: { id } }))?.senderId : id
    const edge =
      other &&
      (await db.follow.findFirst({ where: { followerId: u, followingId: other, suppressed: false } }))
    const friends =
      other &&
      (await db.friendRequest.count({
        where: {
          status: 'ACCEPTED',
          OR: [
            { senderId: u, receiverId: other },
            { senderId: other, receiverId: u },
          ],
        },
      }))
    return {
      userId: other,
      friendshipState: friends ? 'FRIENDS' : 'NONE',
      following: !!edge,
      explicitFollow: edge?.source === 'EXPLICIT',
    }
  }
  if ([4, 7, 8, 13, 25, 30, 40, 46, 47, 50, 52, 53, 64, 65].includes(n)) return { ...x, ok: true }
  return x
}
