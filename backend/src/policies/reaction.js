import AppError from '../utils/AppError.js'

// Keep legacy like toggles. An explicit kind replaces rather than duplicates.
export async function toggleReaction(db, model, id, userId, kind) {
  if (kind != null && !['LIKE','LOVE','SUPPORT'].includes(kind))
    throw new AppError('Cảm xúc không hợp lệ',400)
  const edges = model === 'post' ? db.postLike : db.commentLike
  const target = {[model+'Id']:id}
  const where = {...target,userId}
  const prior = await edges.findFirst({where})
  const liked = kind !== null && (!prior || kind !== undefined)
  if (!prior && liked) await edges.createMany({data:[{...where,kind:kind ?? "LIKE"}],skipDuplicates:true})
  else if (liked) await edges.updateMany({where,data:{kind}})
  else await edges.deleteMany({where})
  const likeCount = await edges.count({where:target})
  await db[model].update({where:{id},data:{likeCount}})
  return {liked,kind:liked ? kind ?? 'LIKE' : null}
}
