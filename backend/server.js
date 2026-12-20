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
const io = openStream(server)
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
}
const timer = setInterval(() => {
  if (!pending)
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
  io.disconnectSockets(true)
  setTimeout(() => process.exit(1), 9000).unref()
  await Promise.all([pending, new Promise((resolve) => server.close(resolve))])
  if (redis.isOpen) redis.destroy()
  await db.$disconnect()
  process.exit(0)
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
