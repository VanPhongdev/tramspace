import AppError from '../../utils/AppError.js'
import prisma from '../../lib/prisma.js'
import { actorFields, acceptedBy, memberScope, atomic, authorizePost, missing, postScope } from '../../policies/content.js'
import { toggleReaction } from '../../policies/reaction.js'

const buildPostResponse = (post) => ({
  id: post.id,
  author: {
    id: post.user?.id,
    username: post.user?.username || null,
    name: post.user?.displayName || 'Người dùng',
    avatarUrl: post.user?.avatarUrl || null,
    badge: null,
  },
  createdAt: post.createdAt,
  location: null,
  visibility: post.visibility || 'PRIVATE',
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
  likeCount: post._count?.likes ?? 0,
  commentCount: post._count?.comments ?? 0,
  shares: 0,
  saved: Array.isArray(post.savedBy) && post.savedBy.length > 0,
  pinned: false,
})


function includeFor(userId) {
  const edge = { where: { userId }, select: {userId:true} }
  return {
    user:{select:actorFields}, media:{select:{imageUrl:true,displayOrder:true}},
    likes:edge, savedBy:edge,
    _count:{select:{
      comments:{where:{isDeleted:false,user:memberScope(userId)}},
      likes:{where:{user:memberScope(userId)}}
    }}
  }
}

async function list(viewer, filter, take, skip) {
  const rows = await prisma.post.findMany({
    where: {AND:[postScope(viewer),filter]}, include:includeFor(viewer),
    orderBy:[{createdAt:'desc'},{id:'desc'}],take,skip
  })
  return rows.map(buildPostResponse)
}
export const getUserPosts = (userId,limit,offset,viewer) => list(viewer,{userId},limit,offset)
export const getFeed = viewer => list(viewer,{OR:[
  {userId:viewer}, {user:acceptedBy(viewer)},
  {user:{followers:{some:{followerId:viewer,suppressed:false}}}}
]},12,0)

export async function getPost(id, viewer) {
  const row = await prisma.post.findFirst({where:{id,...postScope(viewer)},include:includeFor(viewer)})
  if (!row) throw missing()
  return buildPostResponse(row)
}

export async function getSavedPosts(userId,take,skip) {
  const rows = await prisma.savedPost.findMany({
    where:{userId,post:postScope(userId)},orderBy:[{createdAt:'desc'},{postId:'desc'}],
    take,skip,include:{post:{include:includeFor(userId)}}
  })
  return rows.map(row=>buildPostResponse(row.post))
}

export const createPost = (userId,{content,visibility='FRIENDS',media=[]}) => atomic(async db=>{
  if (media.some(x=>!x.cloudinaryPublicId)) throw new AppError('Thiếu mã ảnh',400)
  const post = await db.post.create({
    data:{userId,content,visibility,media:{create:media.map((x,displayOrder)=>({...x,displayOrder}))}},
    include:includeFor(userId)
  })
  await db.user.update({where:{id:userId},data:{postsCount:{increment:1}}})
  return buildPostResponse(post)
})

export const updatePost = (viewer,id,{content,visibility}) => atomic(async db=>{
  await authorizePost(db,viewer,id,'edit')
  return buildPostResponse(await db.post.update({
    where:{id},data:{content,visibility},include:includeFor(viewer)
  }))
})

export const deletePost = (viewer,id) => atomic(async db=>{
  await authorizePost(db,viewer,id,'delete')
  // Keep all references until provider ownership can be verified in M2.
  await db.post.update({where:{id},data:{isDeleted:true,deletedAt:new Date()}})
  const postsCount = await db.post.count({where:{userId:viewer,isDeleted:false}})
  await db.user.update({where:{id:viewer},data:{postsCount}})
  return {deleted:true}
})

export const toggleLike = (userId,postId,kind) => atomic(async db=>{
  await authorizePost(db,userId,postId,'react')
  return toggleReaction(db,'post',postId,userId,kind)
})

export const toggleSavePost = (userId,postId) => atomic(async db=>{
  await authorizePost(db,userId,postId,'save')
  const data={userId,postId}
  const removed = await db.savedPost.deleteMany({where:data})
  if (!removed.count) await db.savedPost.create({data})
  return {saved:!removed.count}
})
