import { actorFields, memberScope } from '../../policies/content.js'
export { followUser, unfollowUser } from '../friends/friends.service.js'
import AppError from '../../utils/AppError.js';
import prisma from '../../lib/prisma.js'


// Private fields are restricted to the authenticated owner.
const USER_SELECT = {
  id: true,
  email: true,
  friendListVisibility: true,
  presenceEnabled: true,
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
    select: USER_SELECT
  })
  if (!user) throw new AppError('Không tìm thấy user', 404)
  return user
}

// GET /api/users/:handle — tìm theo UUID hoặc username
export const getProfileByHandle = async (handle, requesterId = null) => {
  const isUuid = UUID_REGEX.test(handle)
  const user = await prisma.user.findUnique({
    where: { ...(isUuid ? { id: handle } : { username: handle }), ...memberScope(requesterId) },
    select: { ...actorFields, bio: true, coverUrl: true }
  })
  if (!user) throw new AppError('Không tìm thấy user', 404)

  if (user.id === requesterId) return getUserById(requesterId)
  let friendshipStatus = 'NONE'
  let isFollowing = false

  if (requesterId && requesterId !== user.id) {
    const friendRequest = await prisma.friendRequest.findFirst({
      where: {
        status: {in:['PENDING','ACCEPTED']},
        OR: [
          { senderId: requesterId, receiverId: user.id },
          { senderId: user.id, receiverId: requesterId }
        ]
      }
    })

    if (friendRequest) {
      if (friendRequest.status === 'ACCEPTED') {
        friendshipStatus = 'FRIENDS'
      } else if (friendRequest.status === 'PENDING') {
        friendshipStatus = friendRequest.senderId === requesterId ? 'PENDING_SENT' : 'PENDING_RECEIVED'
      }
    }

    const follow = await prisma.follow.findFirst({
      where: { followerId: requesterId, followingId: user.id, suppressed:false }
    })
    isFollowing = !!follow
  }

  return { ...user, friendshipStatus, isFollowing }
}

export const updateProfile = async (userId, data) => {
  return prisma.user.update({
    where: { id: userId },
    data,
    select: USER_SELECT
  })
}

// PATCH /api/users/me/username — đặt/đổi username, giới hạn 1 lần/tuần
export const updateUsername = async (userId, newUsername) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { usernameUpdatedAt: true }
  })
  if (!user) throw new AppError('Không tìm thấy user', 404)

  // Kiểm tra cooldown 7 ngày
  if (user.usernameUpdatedAt) {
    const daysSince = (Date.now() - new Date(user.usernameUpdatedAt).getTime()) / (1000 * 60 * 60 * 24)
    if (daysSince < 7) {
      const nextAllowed = new Date(user.usernameUpdatedAt)
      nextAllowed.setDate(nextAllowed.getDate() + 7)
      throw {
        status: 429,
        message: `Bạn chỉ có thể đổi username 1 lần mỗi tuần. Có thể đổi lại vào ${nextAllowed.toLocaleDateString('vi-VN')}.`,
        nextAllowedAt: nextAllowed.toISOString(),
      }
    }
  }

  // Kiểm tra username đã tồn tại chưa
  const existing = await prisma.user.findUnique({
    where: { username: newUsername },
    select: { id: true }
  })
  if (existing && existing.id !== userId) {
    throw new AppError('Username này đã được sử dụng, vui lòng chọn tên khác.', 409)
  }

  return prisma.user.update({
    where: { id: userId },
    data: {
      username: newUsername,
      usernameUpdatedAt: new Date(),
    },
    select: USER_SELECT
  })
}

export const uploadAvatar = async (userId, imageUrl) => {
  return updateProfile(userId, { avatarUrl: imageUrl })
}

export const uploadCover = async (userId, imageUrl) => {
  return updateProfile(userId, { coverUrl: imageUrl })
}
