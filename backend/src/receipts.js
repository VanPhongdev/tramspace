import { AsyncLocalStorage } from 'node:async_hooks'
import { mac } from './utils/jwt.js'
import AppError from './utils/AppError.js'
import { authorizePost, memberScope, missing, postScope } from './policies/content.js'

export const receipts = new AsyncLocalStorage()
// Run within the business transaction. Never cache credentials or an unfiltered DTO.
export async function applyReceipt(tx, work) {
  const scope = receipts.getStore()
  if (!scope) return work(tx)
  const { viewer, id, n, data, header } = scope
  const key = mac(JSON.stringify([viewer, n, id, header]))
  const digest = mac(JSON.stringify(data))
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key},0))`
  const row = await tx.receipt.findUnique({ where: { key } })
  if (row && row.expiresAt > new Date()) {
    if (row.digest !== digest) throw new AppError('Khóa đã dùng', 409)
    const r = row.result
    if ([22, 32, 47].includes(n)) await authorizePost(tx, viewer, n === 22 ? r.id : id)
    if (
      [34, 37, 39].includes(n) &&
      !(await tx.comment.count({
        where: {
          id: n === 34 ? id : r.id,
          isDeleted: false,
          user: memberScope(viewer),
          post: postScope(viewer),
        },
      }))
    )
      throw missing()
    if (n === 49 && !(await tx.user.count({ where: { id: id ?? data.userId, ...memberScope(viewer) } })))
      throw missing()
    if (n === 136 || n === 137) {
      if (!(await (await import('./modules/administration.js')).roles(tx, viewer)).includes('GRANT_ADMIN'))
        throw missing()
      return tx.grantEvent.findUniqueOrThrow({ where: { id: r.id } })
    }
    if (n === 88) return (await import('./modules/mailbox.js')).replayMessage(tx, viewer, id, r.id)
    if (n === 42) return (await import('./policies/share.js')).readShare(tx, viewer, r.id)
    if (n === 72 && !(await (await import('./modules/reports.js')).grant(tx, viewer))) throw missing()
    if (n === 22) return (await import('./modules/posts/posts.service.js')).getPost(r.id, viewer, tx)
    if ([37, 39].includes(n))
      return (await import('./modules/comments/comments.service.js')).readComment(tx, r.id, viewer)
    return r
  }
  const output = await work(tx)
  const value = {
    digest,
    result: [136, 137, 88, 42, 22, 37, 39].includes(n)
      ? { id: output.id }
      : JSON.parse(JSON.stringify(output)),
    expiresAt: new Date(Date.now() + 86400000),
  }
  await tx.receipt.upsert({ where: { key }, create: { key, ...value }, update: value })
  return output
}
