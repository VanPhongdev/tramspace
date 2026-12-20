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
  let count
  try {
    count = await redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],900) end; return n",
      { keys: [key] },
    )
  } catch {
    throw new AppError('Redis', 503)
  }
  if (count > max) {
    res.set('Retry-After', '900')
    throw new AppError('Vui lòng thử lại sau', 429)
  }
}
