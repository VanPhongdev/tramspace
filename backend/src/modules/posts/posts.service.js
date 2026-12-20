import AppError from '../../utils/AppError.js';
import prisma from '../../lib/prisma.js'
import { v2 as cloudinary } from 'cloudinary'

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
})




const buildPostResponse = (post) => ({
  id: post.id,
  author: {
    id: post.user?.id,
    username: post.user?.username || null,
    name: post.user?.displayName || post.user?.email || 'Người dùng',
    avatarUrl: post.user?.avatarUrl || null,
    badge: post.user?.postsCount > 50 ? 'Người sáng tạo' : null,
  },
  createdAt: post.createdAt,
  location: null,
  visibility: post.visibility || 'PUBLIC',
  content: post.content || '',
  hasImage: Array.isArray(post.media) && post.media.length > 0,
  // Mảng URL tất cả ảnh theo thứ tự displayOrder
  images: Array.isArray(post.media)
    ? post.media
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((m) => m.imageUrl)
    : [],
  imageAspect: '16/9',
  liked: Array.isArray(post.likes) && post.likes.length > 0,
  likeCount: post.likeCount ?? 0,
  commentCount: post.commentCount ?? 0,
  shares: 0,
  saved: Array.isArray(post.savedBy) && post.savedBy.length > 0,
  pinned: false,
})

export const getUserPosts = async (userId, limit = 10, offset = 0, requesterId = null) => {
  let followingIds = []
  if (requesterId) {
    const followed = await prisma.follow.findMany({
      where: { followerId: requesterId },
      select: { followingId: true },
    })
    followingIds = followed.map(f => f.followingId)
  }

  const orConditions = [{ visibility: 'PUBLIC' }]
  if (requesterId) {
    orConditions.push({ visibility: 'PRIVATE', userId: requesterId })
    orConditions.push({ visibility: 'FRIENDS', userId: { in: [requesterId, ...followingIds] } })
  }

  const posts = await prisma.post.findMany({
    where: {
      userId,
      isDeleted: false,
      OR: orConditions
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    skip: offset,
    include: {
      user: {
        select: {
          id: true,
          displayName: true,
          email: true,
          avatarUrl: true,
          postsCount: true,
          username: true,
        },
      },
      media: true,
      likes: requesterId ? {
        where: { userId: requesterId },
        select: { userId: true },
      } : false,
      savedBy: requesterId ? {
        where: { userId: requesterId },
        select: { userId: true },
      } : false,
    },
  })

  return posts.map(buildPostResponse)
}

export const getPost = async (postId, requesterId = null) => {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: {
      user: {
        select: {
          id: true,
          displayName: true,
          email: true,
          avatarUrl: true,
          postsCount: true,
          username: true,
        },
      },
      media: true,
      likes: requesterId ? {
        where: { userId: requesterId },
        select: { userId: true },
      } : false,
      savedBy: requesterId ? {
        where: { userId: requesterId },
        select: { userId: true },
      } : false,
    },
  })

  if (!post) throw new Error('Không tìm thấy bài viết')

  return buildPostResponse(post)
}

export const createPost = async (userId, { content, visibility = 'PUBLIC', media = [] }) => {
  const postData = { userId, content, visibility };
  const createData = { data: postData, include: { user: { select: { id: true, displayName: true, email: true, avatarUrl: true, postsCount: true, username: true } }, media: true } };
  if (Array.isArray(media) && media.length > 0) {
    createData.data.media = { create: media.map((item, index) => ({ imageUrl: item.imageUrl, cloudinaryPublicId: item.cloudinaryPublicId || null, displayOrder: index })) };
  }
  const post = await prisma.$transaction(async (tx) => {
    const created = await tx.post.create(createData)
    // Tăng postsCount của user sau khi tạo bài thành công
    await tx.user.update({
      where: { id: userId },
      data: { postsCount: { increment: 1 } },
    })
    return created
  })
  return buildPostResponse(post)
}

export const toggleLike = async (userId, postId) => {
  const existingLike = await prisma.postLike.findUnique({
    where: {
      userId_postId: {
        userId,
        postId,
      },
    },
  })

  if (existingLike) {
    // Đã like -> Xoá like (Unlike)
    await prisma.$transaction([
      prisma.postLike.delete({
        where: { userId_postId: { userId, postId } },
      }),
      prisma.post.update({
        where: { id: postId },
        data: { likeCount: { decrement: 1 } },
      }),
    ])
    return { liked: false }
  } else {
    // Chưa like -> Thêm like (Like)
    await prisma.$transaction([
      prisma.postLike.create({
        data: { userId, postId },
      }),
      prisma.post.update({
        where: { id: postId },
        data: { likeCount: { increment: 1 } },
      }),
    ])
    return { liked: true }
  }
}

export const updatePost = async (userId, postId, { content, visibility }) => {
  const post = await prisma.post.findUnique({ where: { id: postId } })
  if (!post) throw new AppError('Không tìm thấy bài viết', 404)
  if (post.userId !== userId) throw new AppError('Không có quyền chỉnh sửa bài viết này', 403)

  const updated = await prisma.post.update({
    where: { id: postId },
    data: {
      ...(content !== undefined && { content }),
      ...(visibility !== undefined && { visibility }),
    },
    include: {
      user: {
        select: { id: true, displayName: true, email: true, avatarUrl: true, postsCount: true, username: true },
      },
      media: true,
    },
  })
  return buildPostResponse(updated)
}

export const deletePost = async (userId, postId) => {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: { media: { select: { cloudinaryPublicId: true } } }
  })
  if (!post) throw new AppError('Không tìm thấy bài viết', 404)
  if (post.userId !== userId) throw new AppError('Không có quyền xóa bài viết này', 403)

  // Xóa ảnh trên Cloudinary trước
  if (post.media?.length > 0) {
    await Promise.allSettled(
      post.media.map(m => cloudinary.uploader.destroy(m.cloudinaryPublicId))
    )
  }

  // Hard-delete: xóa hẳn khỏi DB (cascade xóa media, comments, likes, savedPosts)
  await prisma.$transaction([
    prisma.post.delete({ where: { id: postId } }),
    prisma.user.update({
      where: { id: userId },
      data: { postsCount: { decrement: 1 } },
    }),
  ])
  return { deleted: true }
}

export const getSavedPosts = async (userId, limit = 10, offset = 0) => {
  const saved = await prisma.savedPost.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: limit,
    skip: offset,
    include: {
      post: {
        include: {
          user: {
            select: {
              id: true,
              displayName: true,
              email: true,
              avatarUrl: true,
              postsCount: true,
            },
          },
          media: { select: { imageUrl: true, displayOrder: true } },
          likes: { where: { userId }, select: { userId: true } },
          savedBy: { where: { userId }, select: { userId: true } },
        },
      },
    },
  })

  // Filter out any posts that might have been hard-deleted but orphaned the SavedPost
  return saved.map((s) => s.post).filter(Boolean).map(buildPostResponse)
}

export const toggleSavePost = async (userId, postId) => {
  const existing = await prisma.savedPost.findUnique({
    where: {
      userId_postId: {
        userId,
        postId,
      },
    },
  })

  if (existing) {
    // Already saved -> Unsave
    await prisma.savedPost.delete({
      where: { userId_postId: { userId, postId } },
    })
    return { saved: false }
  } else {
    // Not saved -> Save
    await prisma.savedPost.create({
      data: { userId, postId },
    })
    return { saved: true }
  }
}
