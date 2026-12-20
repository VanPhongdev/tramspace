import { Server } from 'socket.io'
import db from './lib/prisma.js'
import redis from './lib/redis.js'
import { authenticate } from './middlewares/auth.middleware.js'
import { sync, activeKey, invalidate } from './modules/mailbox.js'

export function openStream(server) {
  const origin = process.env.CLIENT_URL
  const io = new Server(server, {
    cors: { origin, credentials: true },
    allowRequest: (req, done) => done(null, !req.headers.origin || req.headers.origin === origin),
    maxHttpBufferSize: 4096,
    pingInterval: 25000,
  })
  io.use(async (socket, next) => {
    const req = { headers: { authorization: 'Bearer ' + socket.handshake.auth?.token } }
    const verify = async () => {
      await authenticate(req, null, () => {})
      return req.user.userId
    }
    try {
      socket.data.userId = await verify()
      socket.data.verify = verify
      next()
    } catch {
      next(Error('unauthorized'))
    }
  })
  io.on('connection', (socket) => {
    const { userId: u, verify } = socket.data
    const key = activeKey(u)
    let seq = 0,
      busy = false,
      nextBeat = 0,
      started = false
    async function poll() {
      if (busy || !started || !socket.connected) return
      busy = true
      try {
        await verify()
        if (Date.now() >= nextBeat) {
          const now = Date.now()
          const [, , count] = await redis
            .multi()
            .zRemRangeByScore(key, 0, now)
            .zAdd(key, { score: now + 75000, value: socket.id })
            .zCard(key)
            .expire(key, 75)
            .exec()
          if (!socket.connected) {
            await leave()
            return
          }
          if (!nextBeat && count === 1) await announce()
          nextBeat = now + 25000
        }
        const state = await sync(db, u, seq)
        if (state.throughSeq !== seq || (!seq && state.reset && socket.data.first)) {
          await verify()
          socket.emit('sync', state)
          socket.data.first = false
          seq = state.throughSeq
        }
      } catch {
        socket.disconnect(true)
      } finally {
        busy = false
      }
    }
    socket.once('subscribe', (after) => {
      if (!Number.isInteger(after) || after < 0 || after > 2147483647) return socket.disconnect(true)
      seq = after
      socket.data.first = true
      started = true
      poll()
    })
    const timer = setInterval(poll, 850)
    async function announce() {
      if (await db.user.count({ where: { id: u, presenceEnabled: true, status: 'ACTIVE' } }))
        await invalidate(db, { n: 59, viewer: u })
    }
    async function leave() {
      if ((await redis.zRem(key, socket.id)) && !(await redis.zCount(key, Date.now(), '+inf')))
        await announce()
    }
    socket.on('disconnect', () => {
      clearInterval(timer)
      leave().catch(() => console.error('presence_unavailable'))
    })
  })
  return io
}
