import AppError from '../../utils/AppError.js';
import prisma from '../../lib/prisma.js'

export const getHomeData = async (userId) => {
  const [user, followed] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        username: true,
        avatarUrl: true,
        coverUrl: true,
        followersCount: true,
        followingCount: true,
        postsCount: true,
      }
    }),
    prisma.follow.findMany({
      where: { followerId: userId },
      select: { followingId: true },
    })
  ])

  if (!user) throw new AppError('Không tìm thấy người dùng', 404)

  const currentUser = {
    id: user.id,
    name: user.displayName || user.email,
    username: user.username ?? null,
    avatarUrl: user.avatarUrl ?? null,
    coverUrl: user.coverUrl ?? null,
    followingCount: user.followingCount ?? 0,
    followersCount: user.followersCount ?? 0,
  }

  const followingIds = followed.map((item) => item.followingId)

  // Tối ưu hóa: Chạy 4 truy vấn độc lập song song
  const [feedPostsRaw, storiesRaw, suggestionsRaw, onlineFriendsRaw] = await Promise.all([
    prisma.post.findMany({
      where: {
        isDeleted: false,
        OR: [
          // Bài viết của chính mình (mọi visibility)
          { userId: userId },
          // Bài của người mình đang follow (chỉ PUBLIC và FRIENDS)
          { userId: { in: followingIds }, visibility: 'PUBLIC' },
          { userId: { in: followingIds }, visibility: 'FRIENDS' },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 12,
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
        media: {
          orderBy: { displayOrder: 'asc' },
        },
        likes: {
          where: { userId },
          select: { userId: true },
        },
        savedBy: {
          where: { userId },
          select: { userId: true },
        },
      },
    }),
    prisma.user.findMany({
      where: { id: { not: userId } },
      orderBy: { updatedAt: 'desc' },
      take: 8,
      select: {
        id: true,
        displayName: true,
        email: true,
        avatarUrl: true,
      },
    }),
    prisma.user.findMany({
      where: { id: { notIn: [userId, ...followingIds] } },
      orderBy: { followersCount: 'desc' },
      take: 4,
      select: {
        id: true,
        displayName: true,
        email: true,
        avatarUrl: true,
        followersCount: true,
      },
    }),
    prisma.user.findMany({
      where: { id: { in: followingIds } },
      take: 5,
      select: {
        id: true,
        displayName: true,
        email: true,
        avatarUrl: true,
      },
    })
  ])

  const feedPosts = feedPostsRaw.map((post) => ({
    id: post.id,
    author: {
      id: post.user?.id,
      username: post.user?.username || null,
      name: post.user?.displayName || post.user?.email || 'Người dùng',
      avatarUrl: post.user?.avatarUrl ?? null,
      badge: post.user?.postsCount > 50 ? 'Người sáng tạo' : null,
    },
    createdAt: post.createdAt,
    location: null,
    visibility: post.visibility || 'PUBLIC',
    content: post.content || '',
    hasImage: Array.isArray(post.media) && post.media.length > 0,
    images: post.media.map((m) => m.imageUrl),
    imageAspect: '16/9',
    liked: Array.isArray(post.likes) && post.likes.length > 0,
    likeCount: post.likeCount ?? 0,
    commentCount: post.commentCount ?? 0,
    shares: 0,
    saved: Array.isArray(post.savedBy) && post.savedBy.length > 0,
  }))

  const stories = storiesRaw.map((story) => ({
    id: story.id,
    name: story.displayName || story.email,
    avatarUrl: story.avatarUrl ?? null,
  }))

  const suggestions = suggestionsRaw.map((suggestion) => ({
    id: suggestion.id,
    name: suggestion.displayName || suggestion.email,
    avatarUrl: suggestion.avatarUrl ?? null,
    followersCount: suggestion.followersCount,
  }))

  const onlineFriends = onlineFriendsRaw.map((friend) => ({
    id: friend.id,
    name: friend.displayName || friend.email,
    avatarUrl: friend.avatarUrl ?? null,
  }))

  const hashtagCounts = {}
  for (const post of feedPostsRaw) {
    const matches = String(post.content || '').match(/#\w+/g)
    if (!matches) continue
    for (const tag of matches) {
      hashtagCounts[tag] = (hashtagCounts[tag] || 0) + 1
    }
  }

  const trendingTopics = Object.entries(hashtagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag, count], index) => ({
      id: `t${index + 1}`,
      category: 'Xu hướng',
      tag,
      postCount: count,
    }))

  return {
    currentUser,
    stories,
    feedPosts,
    trendingTopics,
    suggestions,
    onlineFriends,
  }
}
