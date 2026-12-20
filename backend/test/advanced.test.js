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
import bcrypt from 'bcryptjs'
const api = request(app)
const base = '/api/v1'
const actors = []
const send = (actor, method, url, data, key = randomUUID()) => {
  const r = api[method](url.startsWith('/api/') ? url : base + url).set('Idempotency-Key', key)
  if (actor) r.set('Authorization', 'Bearer ' + actor.accessToken)
  return data === undefined ? r : r.send(data)
}
const data = (r) => r.body.data
let a, b, c, r, r2
beforeAll(async () => {
  for (let i = 0; i < 7; i++) {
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
  ;[a, b, c, r, r2] = actors
})
afterAll(async () => {
  await db.$disconnect()
  await redis.quit()
})
const get = async (u, url) => data(await send(u, 'get', url).expect(200))
const publish = async (u, text, audience = 'PUBLIC') =>
  data(await send(u, 'post', '/posts', { text, audience }).expect(201))

const currentPassword = randomUUID()
const grant = (user, role, scope = 'SYSTEM') =>
  db.roleGrant.create({ data: { userId: user.id, role, scope } })
test('AC09 AC33 independent restoration, rollback and race', async () => {
  const post = await publish(a, 'Discussion')
  const thread = '/posts/' + post.id + '/comments'
  const parent = data(await send(b, 'post', thread, { text: 'Parent' }).expect(201))
  const path = '/comments/' + parent.id
  for (const text of ['First', 'Second']) await send(a, 'post', path + '/replies', { text }).expect(201)
  await send(c, 'put', path + '/reaction', { type: 'LOVE' }).expect(200)
  const report = data(
    await send(c, 'post', '/reports', { targetType: 'COMMENT', targetId: parent.id, reason: 'OTHER' }).expect(
      201,
    ),
  )
  await grant(r, 'REVIEWER', 'CORE')
  const url = '/review/reports/' + report.id
  const claim = data(
    await send(r, 'put', url + '/claim', { version: (await get(r, url)).version }).expect(200),
  )
  const decision = data(
    await send(r, 'post', url + '/decisions', {
      version: claim.version,
      action: 'RESTRICT',
      reason: 'Review case',
    }).expect(201),
  )
  expect((await get(a, thread))[0].state).toBe('DELETED')
  expect(await get(a, path + '/replies')).toHaveLength(2)
  const total = async () => (await db.post.findUnique({ where: { id: post.id } })).commentCount
  expect(await total()).toBe(2)
  const restore = '/review/decisions/' + decision.id + '/reconsider'
  const payload = { reason: 'Reviewed again', version: decision.version, currentPassword }
  await send(r2, 'post', restore, payload).expect(403)
  await grant(r2, 'MODERATOR')
  await db.user.update({ where: { id: r2.id }, data: { password: await bcrypt.hash(currentPassword, 4) } })
  const fresh = await db.user.findUnique({ where: { id: r2.id } })
  const session = await db.session.create({
    data: {
      userId: r2.id,
      device: 'lab',
      epoch: fresh.epoch,
      digest: randomUUID(),
      expiresAt: new Date(Date.now() + 3600000),
      remember: false,
    },
  })
  r2.accessToken = signAccessToken(r2.id, session.id, fresh.epoch)
  const { administration } = await import('../src/modules/administration.js')
  await expect(
    db.$transaction(async (tx) => {
      await administration(tx, { viewer: r2.id, n: 120, id: decision.id, data: payload })
      throw Error('rollback')
    }),
  ).rejects.toThrow('rollback')
  expect(await total()).toBe(2)
  const results = await Promise.all([send(r2, 'post', restore, payload), send(r2, 'post', restore, payload)])
  expect(results.map((x) => x.status).sort()).toEqual([200, 409])
  expect(await total()).toBe(3)
  expect(await db.comment.findUnique({ where: { id: parent.id } })).toMatchObject({
    replyCount: 2,
    likeCount: 1,
    isDeleted: false,
  })
  expect(await db.moderationAction.count({ where: { reportId: report.id, action: 'RESTORE' } })).toBe(1)
})
