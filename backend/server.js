import 'dotenv/config'
import { openStream } from './src/stream.js'
import { sweepMedia } from './src/modules/visual.js'
import app from './src/app.js'
import db from './src/lib/prisma.js'
import redis from './src/lib/redis.js'
import { v2 as cloud } from 'cloudinary'
import { dispatch } from './src/outbox.js'
import { reconcile } from './src/modules/upload/assets.js'

if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET || !process.env.CLIENT_URL)
  throw Error('missing_auth_configuration')
cloud.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
})
const server = app.listen(process.env.PORT || 3000)
const role = process.env.PROCESS_ROLE || 'combined'
const io = role !== 'worker' ? openStream(server) : null
const monitor = setInterval(async () => {
  const { errors, total } = app.locals.metrics()
  const stats = {
    event: 'health',
    role,
    rss: process.memoryUsage().rss,
    cpu: process.cpuUsage(),
    redis: redis.isReady,
    sockets: io?.engine.clientsCount || 0,
    errors,
    total,
    alert: errors > total * 0.01,
  }
  try {
    const [queue, dead, stale] = await Promise.all([
      db.outbox.count({ where: { state: { in: ['WAITING', 'RUNNING'] } } }),
      db.outbox.count({ where: { state: 'DEAD' } }),
      db.clip.count({ where: { state: 'PROCESSING', createdAt: { lt: new Date(Date.now() - 900000) } } }),
    ])
    Object.assign(stats, { database: true, queue, dead, stale })
  } catch {
    stats.database = false
  }
  stats.worker = redis.isReady && !!(await redis.exists('worker:alive').catch(() => 0))
  stats.alert ||= !stats.worker || !stats.database || !stats.redis || stats.dead > 0 || stats.stale > 0
  console.log(JSON.stringify(stats))
}, 15000)
server.requestTimeout = 300000
let pending,
  lastSweep = 0
async function tick() {
  if (Date.now() - lastSweep > 60000) {
    await reconcile()
    await sweepMedia()
    await db.signal.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 7 * 86400000) } } })
    lastSweep = Date.now()
  }
  for (let i = 0; i < 20 && !app.locals.draining; i++) if (!(await dispatch())) break
  await redis.set('worker:alive', '1', { EX: 30 })
}
const timer = setInterval(() => {
  if (role !== 'api' && !pending)
    pending = tick()
      .catch(() => console.error('worker_unavailable'))
      .finally(() => {
        pending = null
      })
}, 1000)
async function shutdown() {
  if (app.locals.draining) return
  app.locals.draining = true
  clearInterval(timer)
  clearInterval(monitor)
  io?.disconnectSockets(true)
  console.log(JSON.stringify({ event: 'draining', role }))
  setTimeout(() => process.exit(1), 9000).unref()
  await Promise.all([pending, new Promise((resolve) => server.close(resolve))])
  if (redis.isOpen) redis.destroy()
  await db.$disconnect()
  process.exit(0)
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
