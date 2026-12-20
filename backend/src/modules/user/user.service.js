import { atomic } from '../../policies/content.js'
import { attach, detach } from '../upload/assets.js'
import { actorFields, memberScope } from '../../policies/content.js'
export { followUser, unfollowUser } from '../friends/friends.service.js'
import AppError from '../../utils/AppError.js'
import prisma from '../../lib/prisma.js'

// Private fields are restricted to the authenticated owner.
const USER_SELECT = {
  id: true,
  email: true,
  isEmailVerified: true,
  version: true,
  links: true,
  linksPublic: true,
  friendsCount: true,
  friendListVisibility: true,
  presenceEnabled: true,
  defaultAudience: true,
  locale: true,
  notifications: true,
  username: true,
  usernameUpdatedAt: true,
  displayName: true,
  bio: true,
  hometown: true,
  currentLocation: true,
  occupation: true,
  major: true,
  avatarUrl: true,
  coverUrl: true,
  gender: true,
  dateOfBirth: true,
  followersCount: true,
  followingCount: true,
  postsCount: true,
  createdAt: true,
}

// UUID regex — dùng để phân biệt handle là UUID hay username
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET /api/users/me — lấy thông tin người dùng hiện tại theo id
export const getUserById = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: USER_SELECT,
  })
  if (!user) throw new AppError('Không tìm thấy user', 404)
  return user
}

// GET /api/users/:handle — tìm theo UUID hoặc username
export const getProfileByHandle = async (handle, requesterId = null) => {
  const isUuid = UUID_REGEX.test(handle)
  const user = await prisma.user.findFirst({
    where: {
      ...(isUuid ? { id: handle } : { username: { equals: handle, mode: 'insensitive' } }),
      ...memberScope(requesterId),
    },
    select: { ...actorFields, bio: true, coverUrl: true, links: true, linksPublic: true },
  })
  if (!user) throw new AppError('Không tìm thấy user', 404)

  if (user.id === requesterId) return getUserById(requesterId)
  if (!user.linksPublic) delete user.links
  delete user.linksPublic
  let friendshipStatus = 'NONE'
  let isFollowing = false

  if (requesterId && requesterId !== user.id) {
    const friendRequest = await prisma.friendRequest.findFirst({
      where: {
        status: { in: ['PENDING', 'ACCEPTED'] },
        OR: [
          { senderId: requesterId, receiverId: user.id },
          { senderId: user.id, receiverId: requesterId },
        ],
      },
    })

    if (friendRequest) {
      if (friendRequest.status === 'ACCEPTED') {
        friendshipStatus = 'FRIENDS'
      } else if (friendRequest.status === 'PENDING') {
        friendshipStatus = friendRequest.senderId === requesterId ? 'PENDING_SENT' : 'PENDING_RECEIVED'
      }
    }

    const follow = await prisma.follow.findFirst({
      where: { followerId: requesterId, followingId: user.id, suppressed: false },
    })
    isFollowing = !!follow
  }

  return { ...user, friendshipStatus, isFollowing }
}

export const updateProfile = (id, input) =>
  atomic(async (tx) => {
    const { version, username, avatarAssetId, coverAssetId, ...data } = input
    await tx.$queryRaw`SELECT id FROM users WHERE id=${id}::uuid FOR UPDATE`
    const prior = await tx.user.findUniqueOrThrow({ where: { id }, select: USER_SELECT })
    if (version !== undefined && version !== prior.version) throw new AppError('Hồ sơ đã thay đổi', 409)
    if (username !== undefined && username !== prior.username?.toLowerCase()) {
      if (prior.usernameUpdatedAt && Date.now() - prior.usernameUpdatedAt < 30 * 86400000)
        throw new AppError('Chỉ đổi username sau 30 ngày', 409)
      Object.assign(data, { username, usernameUpdatedAt: new Date() })
    }
    for (const [field, asset, purpose] of [
      ['avatarUrl', avatarAssetId, 'AVATAR'],
      ['coverUrl', coverAssetId, 'COVER'],
    ]) {
      if (asset === undefined) continue
      data[field] = asset ? (await attach(tx, id, asset, purpose)).imageUrl : null
      if (prior[field]?.startsWith('/api/v1/assets/')) await detach(tx, prior[field].split('/')[4])
    }
    if (!Object.keys(data).length) return prior
    return tx.user.update({
      where: { id },
      data: { ...data, version: { increment: 1 } },
      select: USER_SELECT,
    })
  })
