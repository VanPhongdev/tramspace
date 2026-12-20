import redis from '../lib/redis.js'
import { createHash } from 'node:crypto'
import AppError from '../utils/AppError.js'
export async function quota(req, res, group, identity, max) {
  const key =
    (process.env.NODE_ENV === 'test' ? process.env.TEST_LIMIT_NAMESPACE + ':' : '') +
    'rl:' +
    group +
    ':' +
    createHash('sha256').update(identity).digest('hex')
  if (!redis.isReady) throw new AppError('Redis', 503)
  let count, ttl
  try {
    ;[count, ttl] = await redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],900) end; return {n,redis.call('PTTL',KEYS[1])}",
      { keys: [key] },
    )
  } catch {
    throw new AppError('Redis', 503)
  }
  if (count > max) {
    res.set('Retry-After', String(Math.max(1, Math.ceil(ttl / 1000))))
    throw new AppError('Vui lòng thử lại sau', 429)
  }
}

export async function reserveDelivery(res, email, purpose) {
  const ns = process.env.NODE_ENV === 'test' ? process.env.TEST_LIMIT_NAMESPACE + ':' : ''
  const key =
    ns + 'delivery:' + purpose + ':' + createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
  let wait
  try {
    wait = await redis.eval(
      "if redis.call('SET',KEYS[1],'1','NX','PX',60000) then return 0 end; return math.max(1,redis.call('PTTL',KEYS[1]))",
      { keys: [key] },
    )
  } catch {
    throw new AppError('Redis', 503)
  }
  const resendAt = new Date(Date.now() + (wait || 60000)).toISOString()
  if (wait) {
    res.set({ 'Retry-After': String(Math.ceil(wait / 1000)), 'X-Resend-At': resendAt })
    throw new AppError('Vui lòng thử lại sau', 429)
  }
  return resendAt
}
