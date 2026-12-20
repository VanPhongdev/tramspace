import { topicNames } from '../posts/tags.js'
import prisma from '../../lib/prisma.js'
import { actorFields, memberScope } from '../../policies/content.js'
import { getFeed } from '../posts/posts.service.js'

export async function getHomeData(userId) {
  const [user, feedPosts, people] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { ...actorFields, coverUrl: true, followingCount: true, followersCount: true },
    }),
    getFeed(userId),
    prisma.user.findMany({
      where: {
        id: { not: userId },
        ...memberScope(userId),
        followers: { none: { followerId: userId, suppressed: false } },
      },
      take: 4,
      select: { ...actorFields, followersCount: true },
      orderBy: { followersCount: 'desc' },
    }),
  ])
  const currentUser = { ...user, name: user.displayName }
  const suggestions = people.map((u) => ({ ...u, name: u.displayName }))
  const stories = []
  const onlineFriends = []
  const hashtagCounts = {}
  for (const post of feedPosts) {
    for (const name of topicNames(post.content || '')) {
      const tag = '#' + name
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
