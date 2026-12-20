import { verifyAccessToken } from './utils/jwt.js'
import swagger from 'swagger-ui-express'
import express from 'express'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import helmet from 'helmet'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { origin } from './modules/auth/auth.service.js'
import { errorHandler } from './middlewares/error.middleware.js'
import { authenticate, imageCookie } from './middlewares/auth.middleware.js'
import { quota, reserveDelivery } from './middlewares/rateLimit.middleware.js'
import db from './lib/prisma.js'
import redis from './lib/redis.js'
import routes from './routes.js'
import { postScope } from './policies/content.js'
import { action } from './actions.js'
import { query, body, lists, publicIds, keyed, success, spec } from './contract.js'
import { receipts } from './receipts.js'
import { page, pages } from './pagination.js'
import { dto } from './dto.js'
import AppError from './utils/AppError.js'
import { missing } from './policies/content.js'

const app = express()
if (process.env.PROXY_HOPS === '1') app.set('trust proxy', 1)
const buckets = Array.from({ length: 5 }, () => ({ minute: 0, total: 0, errors: 0 }))
app.locals.metrics = () =>
  buckets
    .filter((x) => x.minute > Math.floor(Date.now() / 60000) - 5)
    .reduce((a, x) => ({ total: a.total + x.total, errors: a.errors + x.errors }), { total: 0, errors: 0 })
app.use(
  helmet(),
  cors({
    exposedHeaders: ['Retry-After', 'X-Resend-At', 'Date', 'X-Request-Id'],
    origin: origin || false,
    credentials: true,
  }),
  cookieParser(),
)
app.use((req, res, next) => {
  req.requestId = randomUUID()
  const started = performance.now()
  res.once('finish', () => {
    const minute = Math.floor(Date.now() / 60000),
      i = minute % 5
    if (buckets[i].minute !== minute) buckets[i] = { minute, total: 0, errors: 0 }
    buckets[i].total++
    if (res.statusCode >= 500) buckets[i].errors++
    if (process.env.NODE_ENV === 'production' && req.path.startsWith('/api/'))
      console.log(
        JSON.stringify({
          event: 'http',
          requestId: req.requestId,
          route: req.route?.path || 'unmatched',
          method: req.method,
          status: res.statusCode,
          ms: Math.round(performance.now() - started),
        }),
      )
  })
  res.set({ 'X-Request-Id': req.requestId, 'Cache-Control': 'no-store' })
  const timer = setTimeout(
    () => {
      if (!res.headersSent) errorHandler(new AppError('Deadline', 503), req, res, next)
    },
    req.path.startsWith('/api/v1/clips/') ? 300000 : 15000,
  )
  res.on('close', () => clearTimeout(timer))
  next()
})
app.get('/health', (_, res) => res.json({ status: 'ok' }))
app.get('/ready', async (_, res) => {
  const ok =
    !app.locals.draining &&
    redis.isReady &&
    (await Promise.race([
      Promise.all([db.$queryRaw`SELECT 1 FROM "Session" LIMIT 1`, redis.ping()])
        .then(([, p]) => p === 'PONG')
        .catch(() => false),
      new Promise((resolve) => setTimeout(() => resolve(false), 1200)),
    ]))
  res.status(ok ? 200 : 503).json({ ready: ok })
})
if (process.env.PROCESS_ROLE === 'worker') app.use((req, res) => res.sendStatus(404))
if (process.env.NODE_ENV === 'development') app.use('/docs', swagger.serve, swagger.setup(spec))
app.get('/api/v1/openapi.json', (_, res) => res.json(spec))
app.use(
  '/api',
  async (req, res, next) => {
    // Shared NATs must not pool unrelated signed users. Auth always retains the IP ceiling.
    let subject
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]
    if (token && !/^\/(v1\/)?auth(?:\/|$)/i.test(req.path)) {
      try {
        subject = verifyAccessToken(token).userId
      } catch {
        // Invalid credentials consume the anonymous budget before route authentication.
      }
    }
    if (subject) await quota(req, res, 'signed', subject, 300)
    else await quota(req, res, 'global', req.ip, 300)
    next()
  },
  express.json({
    limit: '96kb',
    verify(req, res, bytes) {
      if (req.originalUrl.startsWith('/api/v1/integrations/media/events')) req.raw = bytes.toString('utf8')
    },
  }),
)

for (const [n, method, path, tag] of routes) {
  const legacy = /^E\d/.test(tag)
  const input = body(n, legacy),
    params = query(n, legacy)
  const guard = (req, res, next) =>
    (publicIds.includes(n) && !(n === 112 && req.headers.authorization)) ||
    (n === 4 && !req.headers.authorization)
      ? next()
      : [26, 132].includes(n) && !req.headers.authorization
        ? imageCookie(req, res, next)
        : authenticate(req, res, next)
  app[method.toLowerCase()](
    path,
    guard,
    ...(n === 24 ? [express.raw({ type: 'application/octet-stream', limit: '8mb' })] : []),
    async (req, res) => {
      const viewer = req.user?.userId
      const auth = [1, 2, 10, 11, 12, 13].includes(n)
      if (auth) await quota(req, res, 'auth', req.ip, 10)
      if (n === 112) await quota(req, res, 'oauth', req.ip, 10)
      if ([114, 117, 120, 136, 137].includes(n)) await quota(req, res, 'reauth', viewer, 5)
      if (n === 67) await quota(req, res, 'report', viewer, 12)
      if (viewer) await quota(req, res, 'user', viewer, 300)
      const id = req.params.id ?? req.params.postId ?? req.params.commentId ?? req.params.userId
      if (id && !(legacy && n === 27 && /^[\w.]{3,30}$/.test(id))) z.uuid().parse(id)
      if (req.params.postId) z.uuid().parse(req.params.postId)
      if (req.params.userId) z.uuid().parse(req.params.userId)
      if (req.params.handle) z.union([z.uuid(), z.string().regex(/^[\w.]{3,30}$/)]).parse(req.params.handle)
      const q = params.parse(req.query)
      if (n === 24 && !Buffer.isBuffer(req.body)) throw new AppError('Yêu cầu dữ liệu ảnh', 400)
      const data = n === 82 ? {} : n === 24 ? req.body : input.parse(req.body === undefined ? {} : req.body)
      if (auth && data.email) await quota(req, res, 'email', data.email, 10)
      const resendAt = [1, 10, 12].includes(n)
        ? await reserveDelivery(res, data.email, n === 12 ? 'RESET' : 'VERIFY')
        : null
      if (data?.dateOfBirth) data.dateOfBirth = new Date(data.dateOfBirth)
      const limit = Number(q.limit || 20),
        pg = page(q, viewer, req.path)
      const paged = !legacy && lists.includes(n)
      const ctx = {
        req,
        res,
        id,
        query: q,
        data,
        viewer,
        legacy,
        n,
        skip: Number(q.offset || 0),
        take: paged ? limit + 1 : limit,
      }
      const run = () => action(n, ctx)
      let output
      if (
        (!legacy && keyed.includes(n)) ||
        (legacy && [22, 32, 34, 37, 39, 47, 49].includes(n) && req.get('Idempotency-Key'))
      ) {
        const header = z
          .string()
          .min(8)
          .max(128)
          .parse((n === 88 && data.clientId) || req.get('Idempotency-Key'))
        output = await receipts.run({ ...ctx, header }, run)
      } else output = await (paged ? pages.run(pg, run) : run())
      if (resendAt) output = { ...output, resendAt, serverTime: new Date().toISOString() }
      if (res.headersSent || res.destroyed) return
      if (
        viewer &&
        [22, 29, 30, 31, 32, 37, 39, 40, 41, 53, 59, 134, 64, 65, 72, 103, 105, 117, 120].includes(n)
      ) {
        const { invalidate } = await import('./modules/mailbox.js')
        await invalidate(db, ctx, output).catch(() => console.error('sync_unavailable'))
      }
      if (n === 26) {
        res.set({ 'Accept-Ranges': 'bytes', 'Cross-Origin-Resource-Policy': 'same-site' }).type('image/webp')
        if (!req.get('Range')) return res.send(output)
        const ranges = req.range(output.length)
        if (!Array.isArray(ranges) || ranges.type !== 'bytes' || ranges.length !== 1)
          throw new AppError('Range', 416)
        const [{ start, end }] = ranges
        return res
          .status(206)
          .set('Content-Range', 'bytes ' + start + '-' + end + '/' + output.length)
          .send(output.subarray(start, end + 1))
      }
      const meta = { requestId: req.requestId }
      if (paged) {
        meta.hasMore = output.length > limit
        output = output.slice(0, limit)
        meta.nextCursor = meta.hasMore
          ? pg.next(n === 73 ? output.at(-1).seq : (output.at(-1).id ?? output.at(-1).userId))
          : null
      }
      if (n === 45 && !legacy)
        meta.unavailable = await db.savedPost.count({
          where: { userId: viewer, post: { isNot: postScope(viewer) } },
        })
      if (n === 73) Object.assign(meta, ctx.noticeMeta)
      if (!legacy) output = await dto(n, output, ctx)
      res.status(success(n, legacy)).json({ success: true, data: output, ...(legacy ? {} : { meta }) })
    },
  )
}
app.use(() => {
  throw missing()
})
app.use(errorHandler)
export default app
