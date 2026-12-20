import { enqueue } from '../outbox.js'
import { memberScope } from './content.js'
import AppError from '../utils/AppError.js'

// Keep legacy like toggles. An explicit kind replaces rather than duplicates.
export async function toggleReaction(db, model, id, userId, kind) {
  if (kind != null && !['LIKE', 'LOVE', 'SUPPORT'].includes(kind))
    throw new AppError('Cảm xúc không hợp lệ', 400)
  const edges = model === 'post' ? db.postLike : db.commentLike
  const target = { [model + 'Id']: id }
  const where = { ...target, userId }
  const prior = await edges.findFirst({ where })
  const liked = kind !== null && (!prior || kind !== undefined)
  if (!prior && liked)
    await edges.createMany({ data: [{ ...where, kind: kind ?? 'LIKE' }], skipDuplicates: true })
  else if (liked) await edges.updateMany({ where, data: { kind } })
  else await edges.deleteMany({ where })
  if (!prior && liked)
    await enqueue(db, 'reaction.created', crypto.randomUUID(), { actorId: userId, ...target })
  const likeCount = await edges.count({ where: target })
  await db[model].update({ where: { id }, data: { likeCount } })
  const mine = liked ? (kind ?? 'LIKE') : null
  const counts = await edges.groupBy({
    by: ['kind'],
    where: { ...target, user: memberScope(userId) },
    _count: true,
  })
  return {
    liked,
    kind: mine,
    mine,
    byType: Object.fromEntries(counts.map((c) => [c.kind, c._count])),
    total: counts.reduce((n, c) => n + c._count, 0),
  }
}
