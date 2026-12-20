import { createClient } from 'redis'
const redis = createClient({
  url: process.env.REDIS_URL,
  disableOfflineQueue: true,
  socket: { connectTimeout: 1500, reconnectStrategy: (n) => Math.min(100 * (n + 1), 2000) },
})
redis.on('error', () => console.error('redis_unavailable'))
const started = redis.connect()
if (process.env.NODE_ENV === 'test') await started
else started.catch(() => console.error('redis_start_failed'))
export default redis
