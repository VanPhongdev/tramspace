import { test, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { randomUUID } from 'node:crypto'

const run = randomUUID()
const dbUrl = new URL(process.env.DATABASE_URL)
if (
  dbUrl.username !== 'm1lab' ||
  dbUrl.host !== '127.0.0.1:55581' ||
  dbUrl.pathname !== '/m1_fresh' ||
  process.env.NODE_ENV !== 'test' ||
  process.env.REDIS_URL !== 'redis://127.0.0.1:56581/12'
)
  throw Error('test lab only')
const origin = 'http://localhost:5173'
Object.assign(process.env, {
  CLIENT_URL: origin,
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
  TEST_LIMIT_NAMESPACE: run,
})
const { default: app } = await import('../src/app.js')
const { default: db } = await import('../src/lib/prisma.js')
const { default: redis } = await import('../src/lib/redis.js')
const { signAccessToken } = await import('../src/utils/jwt.js')

const api = request(app)
const base = '/api/v1'
const actors = []
const send = (actor, method, url, data, key = randomUUID()) => {
  const r = api[method](url.startsWith('/api/') ? url : base + url).set('Idempotency-Key', key)
  if (actor) r.set('Authorization', 'Bearer ' + actor.accessToken)
  return data === undefined ? r : r.send(data)
}
const data = (r) => r.body.data
let a, b, c
beforeAll(async () => {
  for (let i = 0; i < 10; i++) {
    const { id } = await db.user.create({
      data: {
        email: run + i + '@example.invalid',
        displayName: 'Lab Test',
        password: randomUUID(),
        status: 'ACTIVE',
        isEmailVerified: true,
      },
    })
    const session = await db.session.create({
      data: {
        userId: id,
        device: 'lab',
        epoch: 0,
        digest: randomUUID(),
        expiresAt: new Date(Date.now() + 3600000),
        remember: false,
      },
    })
    actors.push({ id, accessToken: signAccessToken(id, session.id, 0) })
  }
  ;[a, b, c] = actors
})
afterAll(async () => {
  await db.$disconnect()
  await redis.quit()
})
const get = async (u, url) => data(await send(u, 'get', url).expect(200))
const publish = async (u, text, audience = 'PUBLIC') =>
  data(await send(u, 'post', '/posts', { text, audience }).expect(201))

const grant = (user, role, scope = 'SYSTEM') =>
  db.roleGrant.create({ data: { userId: user.id, role, scope } })
test('AC06 AC07 image-only posts, draft limit and access loss during read', async () => {
  const { default: sharp } = await import('sharp')
  const { provider } = await import('../src/modules/upload/assets.js')
  const bytes = await sharp({ create: { width: 200, height: 200, channels: 3, background: 'teal' } })
    .png()
    .toBuffer()
  await send(a, 'post', '/posts', { audience: 'PUBLIC' }).expect(422)
  for (const count of [1, 4, 10]) {
    const draftId = randomUUID()
    const file = () => ({
      clientFileId: randomUUID(),
      width: 200,
      height: 200,
      mime: 'image/png',
      size: bytes.length,
    })
    const reserve = (files) => send(a, 'post', '/uploads', { draftId, purpose: 'POST', files })
    const { assets } = data(await reserve(Array.from({ length: count }, file)).expect(201))
    if (count === 10) await reserve([file()]).expect(422)
    const ids = assets.map((x) => x.id)
    for (const id of ids)
      await send(a, 'post', '/assets/' + id + '/confirm', bytes)
        .set('Content-Type', 'application/octet-stream')
        .expect(200)
    const post = data(await send(a, 'post', '/posts', { audience: 'PUBLIC', assetIds: ids }).expect(201))
    expect(post.assets).toHaveLength(count)
    const url = '/assets/' + ids[0] + '/content'
    await send(b, 'get', url).expect(200)
    const read = provider.read
    try {
      provider.read = async (ref) => {
        const buf = await read(ref)
        await send(a, 'patch', '/posts/' + post.id, { version: post.version, audience: 'PRIVATE' }).expect(
          200,
        )
        return buf
      }
      await send(b, 'get', url).expect(404)
    } finally {
      provider.read = read
    }
    await send(b, 'get', '/posts/' + post.id).expect(404)
    await send(b, 'get', url).set('Range', 'bytes=0-50').expect(404)
    await send(a, 'get', url).expect(200)
  }
}, 20000)

test('AC26 removed anchor and re-ranked topics do not skip or repeat authorized rows', async () => {
  const tags = [0, 1, 2, 3].map((i) => 't' + run.replaceAll('-', '') + i)
  const posts = []
  for (const [i, tag] of tags.entries()) {
    const group = []
    for (const user of actors.slice(0, 10 - i)) group.push(await publish(user, '#' + tag))
    posts.push(group.map((p) => p.id))
  }
  const first = await send(c, 'get', '/trends?limit=1').expect(200)
  expect(data(first)[0].name).toBe(tags[0])
  const url = '/trends?limit=10&cursor=' + first.body.meta.nextCursor
  const names = async () => (await get(c, url)).map((x) => x.name).filter((t) => tags.includes(t))
  expect(await names()).toEqual(tags.slice(1))
  await db.post.updateMany({
    where: { id: { in: [...posts[0], ...posts[1].slice(0, 4), ...posts[2]] } },
    data: { visibility: 'PRIVATE' },
  })
  expect(await names()).toEqual([tags[1], tags[3]])
  expect(await names()).toEqual([tags[1], tags[3]])
  await send(b, 'get', url).expect(400)
}, 20000)

test('AC34 exact metrics, boundaries, suppressed cells and roles', async () => {
  const analyst = actors[9]
  const when = new Date(Date.UTC(2002, 0, 1) + parseInt(run.slice(0, 8), 16) * 10)
  const until = new Date(+when + 10)
  const url = '/admin/metrics?from=' + when.toISOString() + '&to=' + until.toISOString()
  await send(analyst, 'get', url).expect(403)
  await grant(analyst, 'ANALYST')
  expect(await get(analyst, url)).toEqual({})
  for (let i = 0; i < 10; i++) {
    const createdAt = i === 9 ? until : when
    const user = await db.user.create({
      data: {
        email: randomUUID() + '@example.invalid',
        displayName: 'Metrics',
        password: randomUUID(),
        status: i === 8 ? 'LOCKED' : 'ACTIVE',
        createdAt,
      },
    })
    const post = await db.post.create({
      data: {
        userId: user.id,
        createdAt,
        visibility: i === 5 ? 'PRIVATE' : 'PUBLIC',
        isDeleted: i === 6,
        restricted: i === 7,
        content: 'Metrics',
      },
    })
    await db.report.create({
      data: {
        ownerId: user.id,
        reporterId: a.id,
        targetType: 'POST',
        targetId: post.id,
        reason: 'OTHER',
        createdAt,
        state: i < 6 ? 'OPEN' : 'CLOSED',
      },
    })
    if (i === 3) expect(await get(analyst, url)).toEqual({})
  }
  expect(await get(analyst, url)).toEqual({ active: 8, posts: 5, reports: 6 })
  expect(await get(analyst, url + '&zone=Asia%2FHo_Chi_Minh')).toEqual({ active: 8, posts: 5, reports: 6 })
})

test('DB-720 repeated simultaneous legacy saves apply both toggles', async () => {
  const p = await publish(b, 'Concurrent saves')
  const url = '/api/posts/' + p.id + '/save'
  for (let i = 0; i < 15; i++) {
    const pair = await Promise.all([send(c, 'post', url), send(c, 'post', url)])
    expect(pair.map((x) => x.status)).toEqual([200, 200])
    expect(pair.map((x) => data(x).saved).sort()).toEqual([false, true])
    expect(await db.savedPost.count({ where: { postId: p.id, userId: c.id } })).toBe(0)
  }
}, 30000)

test('NAT independent signed budgets and shared anonymous ceiling', async () => {
  const { createHash } = await import('node:crypto')
  const key = run + ':rl:signed:' + createHash('sha256').update(a.id).digest('hex')
  await redis.set(key, '300', { EX: 900 })
  await send(a, 'get', '/me').expect(429)
  await send(b, 'get', '/me').expect(200)
  await send(null, 'get', '/me').set('Authorization', 'Bearer invalid').expect(401)
  const keys = await redis.keys(run + ':rl:global:*')
  expect(keys).toHaveLength(1)
  await redis.set(keys[0], '300', { EX: 900 })
  await send(null, 'get', '/me').set('Authorization', 'Bearer invalid2').expect(429)
  await send(b, 'post', '/auth/login', {}).expect(429)
})
