import AppError from '../../utils/AppError.js';
import prisma from '../../lib/prisma.js'

export const sendFriendRequest = async (senderId, receiverId) => {
  if (senderId === receiverId) throw new AppError('Không thể tự kết bạn', 400)
  const receiver = await prisma.user.findUnique({ where: { id: receiverId } })
  if (!receiver) throw new AppError('Người dùng không tồn tại', 404)

  // Kiểm tra xem đã có request nào chưa
  const existingReq = await prisma.friendRequest.findFirst({
    where: {
      OR: [
        { senderId, receiverId },
        { senderId: receiverId, receiverId: senderId }
      ]
    }
  })

  if (existingReq) {
    if (existingReq.status === 'ACCEPTED') throw new AppError('Đã là bạn bè', 400)
    if (existingReq.status === 'PENDING') throw new AppError('Đã có lời mời kết bạn', 400)
    // Nếu REJECTED thì có thể cho phép gửi lại (cập nhật status thành PENDING)
    if (existingReq.status === 'REJECTED') {
      return prisma.friendRequest.update({
        where: { id: existingReq.id },
        data: { status: 'PENDING', senderId, receiverId, createdAt: new Date() }
      })
    }
  }

  return prisma.friendRequest.create({
    data: { senderId, receiverId, status: 'PENDING' }
  })
}

export const cancelFriendRequest = async (senderId, receiverId) => {
  const req = await prisma.friendRequest.findFirst({
    where: { senderId, receiverId, status: 'PENDING' }
  })
  if (!req) throw new AppError('Không tìm thấy lời mời kết bạn', 400)

  return prisma.friendRequest.delete({ where: { id: req.id } })
}

export const acceptFriendRequest = async (receiverId, senderId) => {
  const req = await prisma.friendRequest.findFirst({
    where: { senderId, receiverId, status: 'PENDING' }
  })
  if (!req) throw new AppError('Không tìm thấy lời mời kết bạn', 400)

  await prisma.$transaction(async (tx) => {
    // Update status to ACCEPTED
    await tx.friendRequest.update({
      where: { id: req.id },
      data: { status: 'ACCEPTED' }
    })

    // Mutual Follow (only create if not exists)
    const existingFollowA = await tx.follow.findFirst({ where: { followerId: senderId, followingId: receiverId } });
    const existingFollowB = await tx.follow.findFirst({ where: { followerId: receiverId, followingId: senderId } });

    await tx.follow.createMany({
      data: [
        { followerId: senderId, followingId: receiverId },
        { followerId: receiverId, followingId: senderId }
      ],
      skipDuplicates: true
    })

    // Increment friends count
    await tx.user.updateMany({
      where: { id: { in: [senderId, receiverId] } },
      data: { friendsCount: { increment: 1 } }
    })

    // Increment following/followers only if they didn't follow each other before
    if (!existingFollowA) {
      await tx.user.update({ where: { id: senderId }, data: { followingCount: { increment: 1 } } });
      await tx.user.update({ where: { id: receiverId }, data: { followersCount: { increment: 1 } } });
    }
    if (!existingFollowB) {
      await tx.user.update({ where: { id: receiverId }, data: { followingCount: { increment: 1 } } });
      await tx.user.update({ where: { id: senderId }, data: { followersCount: { increment: 1 } } });
    }
  })

  return { success: true }
}

export const rejectFriendRequest = async (receiverId, senderId) => {
  const req = await prisma.friendRequest.findFirst({
    where: { senderId, receiverId, status: 'PENDING' }
  })
  if (!req) throw new AppError('Không tìm thấy lời mời kết bạn', 400)

  return prisma.friendRequest.update({
    where: { id: req.id },
    data: { status: 'REJECTED' }
  })
}

export const unfriend = async (userId1, userId2) => {
  const req = await prisma.friendRequest.findFirst({
    where: {
      OR: [
        { senderId: userId1, receiverId: userId2, status: 'ACCEPTED' },
        { senderId: userId2, receiverId: userId1, status: 'ACCEPTED' }
      ]
    }
  })
  if (!req) throw new AppError('Hai người chưa là bạn bè', 400)

  await prisma.$transaction(async (tx) => {
    // Delete FriendRequest
    await tx.friendRequest.delete({ where: { id: req.id } })

    // Decrement friends count
    await tx.user.updateMany({
      where: { id: { in: [userId1, userId2] } },
      data: { friendsCount: { decrement: 1 } }
    })

    // Check existing follows
    const followA = await tx.follow.findFirst({ where: { followerId: userId1, followingId: userId2 } });
    const followB = await tx.follow.findFirst({ where: { followerId: userId2, followingId: userId1 } });

    // Remove mutual follow
    await tx.follow.deleteMany({
      where: {
        OR: [
          { followerId: userId1, followingId: userId2 },
          { followerId: userId2, followingId: userId1 }
        ]
      }
    })

    // Decrement precisely
    if (followA) {
      await tx.user.update({ where: { id: userId1 }, data: { followingCount: { decrement: 1 } } });
      await tx.user.update({ where: { id: userId2 }, data: { followersCount: { decrement: 1 } } });
    }
    if (followB) {
      await tx.user.update({ where: { id: userId2 }, data: { followingCount: { decrement: 1 } } });
      await tx.user.update({ where: { id: userId1 }, data: { followersCount: { decrement: 1 } } });
    }
  })

  return { success: true }
}

export const getUserFriends = async (userId) => {
  const requests = await prisma.friendRequest.findMany({
    where: {
      OR: [
        { senderId: userId },
        { receiverId: userId }
      ],
      status: 'ACCEPTED'
    },
    include: {
      sender: {
        select: { id: true, displayName: true, email: true, avatarUrl: true, username: true }
      },
      receiver: {
        select: { id: true, displayName: true, email: true, avatarUrl: true, username: true }
      }
    }
  })

  return requests.map(req => {
    const friend = req.senderId === userId ? req.receiver : req.sender
    return {
      id: friend.id,
      name: friend.displayName || friend.email || 'Người dùng',
      username: friend.username || null,
      avatarUrl: friend.avatarUrl || null,
    }
  })
}
