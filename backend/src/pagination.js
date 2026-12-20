import { AsyncLocalStorage } from 'node:async_hooks'
import { mac } from './utils/jwt.js'
import AppError from './utils/AppError.js'
export const pages = new AsyncLocalStorage()
export function page(q, viewer, path) {
  const prefix = JSON.stringify([
    viewer,
    path,
    q.sort || 'newest',
    q.type,
    q.q,
    q.status,
    q.direction,
    q.userId,
    q.after,
    q.period,
    q.window,
    q.afterSeq,
    q.topicId,
    q.from,
    q.to,
  ])
  let snapshot = Date.now(),
    last
  if (q.cursor) {
    const [data, signature, extra] = q.cursor.split('.')
    if (extra !== undefined || mac(prefix + data) !== signature)
      throw new AppError('Cursor không hợp lệ', 400)
    ;({ last, snapshot } = JSON.parse(Buffer.from(data, 'base64url')))
  }
  return {
    last,
    snapshot,
    next: (key) => {
      const data = Buffer.from(JSON.stringify({ snapshot, last: key })).toString('base64url')
      return data + '.' + mac(prefix + data)
    },
  }
}
// Reapply policy on each page. Never use a cursor to grant access.
export function windowed(args, unique = (id) => ({ id })) {
  const p = pages.getStore()
  if (!p) return args
  return {
    ...args,
    where: { ...args.where, createdAt: { lte: new Date(p.snapshot) } },
    ...(p.last ? { cursor: unique(p.last), skip: 1 } : {}),
  }
}
