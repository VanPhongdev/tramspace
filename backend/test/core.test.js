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
const { deliver } = await import('../src/outbox.js')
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
test('C16 settings and privacy compare-and-set', async () => {
  const x = await get(a, '/me/settings')
  await send(a, 'patch', '/me/settings', { version: x.version, locale: 'en' }).expect(200)
  await send(a, 'patch', '/me/privacy', { version: x.version, friendList: 'PUBLIC' }).expect(409)
  const y = await get(a, '/me/privacy')
  await send(a, 'patch', '/me/privacy', { version: y.version, defaultAudience: 'PRIVATE' }).expect(200)
  expect((await get(a, '/me/privacy')).defaultAudience).toBe('PRIVATE')
  expect((await get(b, '/me/privacy')).defaultAudience).toBe('FRIENDS')
})
test('C17 reviewer grant, concurrent claims, restriction and redacted receipt', async () => {
  const post = await publish(a, run)
  const input = { targetType: 'POST', targetId: post.id, reason: 'SPAM', note: 'private note' }
  const { id } = data(await send(b, 'post', '/reports', input).expect(201))
  expect(data(await send(b, 'post', '/reports', input).expect(201)).id).toBe(id)
  const path = '/review/reports/' + id
  await send(c, 'get', path).expect(403)
  await db.roleGrant.createMany({
    data: [a, b, r, r2].map((x) => ({ role: 'REVIEWER', scope: 'CORE', userId: x.id })),
  })
  for (const actor of [a, b]) await send(actor, 'get', path).expect(404)
  const race = await Promise.all([r, r2].map((x) => send(x, 'put', path + '/claim', { version: 1 })))
  expect(race.filter((x) => x.status === 200)).toHaveLength(1)
  const reviewer = race[0].status === 200 ? r : r2
  await send(reviewer, 'post', path + '/decisions', {
    version: 2,
    reason: 'Policy violation',
    action: 'RESTRICT',
  }).expect(201)
  expect((await get(reviewer, path)).actions).toHaveLength(2)
  expect(await get(b, '/me/reports')).toEqual([{ id, createdAt: expect.any(String), state: 'CLOSED' }])
  await send(a, 'get', '/posts/' + post.id).expect(404)
  await db.roleGrant.updateMany({ where: { userId: reviewer.id }, data: { revokedAt: new Date() } })
  await send(reviewer, 'get', path).expect(403)
})
test('C09 edit conflict, tombstone and filtered replies', async () => {
  const post = await publish(a, run),
    path = '/posts/' + post.id + '/comments'
  const { id } = data(await send(b, 'post', path, { text: 'original' }).expect(201)),
    url = '/comments/' + id
  await send(a, 'patch', url, { text: 'bad', version: 1 }).expect(404)
  await send(b, 'patch', url, { text: 'edited', version: 1 }).expect(200)
  await send(b, 'patch', url, { text: 'stale', version: 1 }).expect(409)
  for (const x of [a, c]) await send(x, 'post', url + '/replies', { text: 'reply' }).expect(201)
  await send(c, 'put', url + '/reaction', { type: 'LOVE' }).expect(200)
  expect((await get(a, url + '/reactions'))[0].kind).toBe('LOVE')
  await send(b, 'delete', url).expect(200)
  expect((await get(a, path))[0].author).toBeUndefined()
  expect((await get(a, '/posts/' + post.id)).commentCount).toBe(2)
})
test('C10–15 C18 references, replay and revocation', async () => {
  await send(c, 'put', '/users/' + a.id + '/follow').expect(200)
  const req = data(await send(a, 'post', '/friend-requests', { userId: b.id }).expect(201))
  expect((await get(b, '/me/friend-requests?direction=incoming'))[0].id).toBe(req.id)
  const accept = '/friend-requests/' + req.id + '/accept'
  await send(c, 'put', accept).expect(404)
  await Promise.all([1, 2].map(() => send(b, 'put', accept).expect(200)))
  await send(b, 'put', '/users/' + a.id + '/follow').expect(200)
  const p = await publish(a, 'Hà Nội ' + run, 'FRIENDS'),
    url = '/posts/' + p.id
  const search = '/search?type=posts&q=' + encodeURIComponent(('Hà Nội ' + run).normalize('NFD'))
  expect(await get(c, search)).toHaveLength(0)
  expect(await get(b, search)).toHaveLength(1)
  await send(b, 'put', '/me/saved/' + p.id).expect(200)
  const key = randomUUID(),
    share = async () => data(await send(b, 'post', url + '/shares', { audience: 'PUBLIC' }, key).expect(201))
  const ref = await share()
  expect((await share()).id).toBe(ref.id)
  await send(c, 'get', '/shares/' + ref.id).expect(404)
  expect(await get(a, '/shares/' + ref.id)).not.toHaveProperty('content')
  const event = await db.outbox.findUniqueOrThrow({ where: { uniqueKey: 'share.created:' + ref.id } })
  await Promise.all([deliver(event), deliver(event)])
  const notes = await get(a, '/notifications')
  expect(notes).toHaveLength(1)
  const read = '/notifications/' + notes[0].id + '/read'
  await send(c, 'put', read).expect(404)
  await Promise.all([1, 2].map(() => send(a, 'put', read).expect(200)))
  expect((await get(a, '/notifications'))[0].read).toBe(true)
  await send(a, 'delete', '/friends/' + b.id).expect(200)
  expect((await get(b, '/me/follows?direction=following')).some((x) => x.id === a.id)).toBe(true)
  await send(b, 'get', '/shares/' + ref.id).expect(404)
  expect(await get(b, search)).toHaveLength(0)
  await send(b, 'delete', '/me/bookmarks/' + p.id).expect(200)
  expect(await db.savedPost.count({ where: { postId: p.id } })).toBe(0)
  await send(a, 'put', '/me/blocks/' + b.id).expect(200)
  expect(await get(a, '/notifications')).toHaveLength(0)
  expect((await get(a, '/me/blocks'))[0].id).toBe(b.id)
  await send(b, 'get', '/profiles/' + a.id).expect(404)
  await send(a, 'delete', '/me/blocks/' + b.id).expect(200)
})
test('C11 cleanup cannot erase accessible or other viewer bookmarks', async () => {
  const hidden = await publish(a, run),
    visible = await publish(a, run)
  for (const actor of [b, c])
    for (const row of [visible, hidden]) await send(actor, 'put', '/me/saved/' + row.id).expect(200)
  await send(a, 'patch', '/posts/' + hidden.id, { version: hidden.version, audience: 'PRIVATE' }).expect(200)
  const res = await send(b, 'get', '/me/saved').expect(200)
  expect(res.body.meta.unavailable).toBe(1)
  expect(JSON.stringify(res.body.data)).not.toContain(hidden.id)
  await send(b, 'delete', '/me/unavailable-bookmarks').expect(200)
  expect(await db.savedPost.count({ where: { userId: b.id, postId: visible.id } })).toBe(1)
  expect(await db.savedPost.count({ where: { postId: hidden.id } })).toBe(1)
})
test('C15 cursor bound to term, viewer, snapshot and evolving policy', async () => {
  const q = randomUUID()
  const first = await publish(a, q),
    second = await publish(a, q)
  const url = '/search?type=posts&limit=1&q=' + q
  const res = await send(b, 'get', url).expect(200)
  const next = url + '&cursor=' + res.body.meta.nextCursor
  expect(res.body.data[0].id).toBe(second.id)
  await publish(a, q)
  expect((await get(b, next)).map((x) => x.id)).toEqual([first.id])
  await send(c, 'get', next).expect(400)
  await send(b, 'get', next.replace(q, 'changed')).expect(400)
  await send(a, 'patch', '/posts/' + first.id, { version: 1, audience: 'PRIVATE' }).expect(200)
  expect(await get(b, next)).toEqual([])
})
test('C18 event opt-out, replay, read boundary and permission checks', async () => {
  const p = await publish(c, run)
  const trigger = async () => {
    const x = data(
      await send(a, 'post', '/posts/' + p.id + '/comments', { text: 'never copy this message' }).expect(201),
    )
    const e = await db.outbox.findUniqueOrThrow({ where: { uniqueKey: 'comment.created:' + x.id } })
    await deliver(e)
    await deliver(e)
  }
  const settings = await get(c, '/me/settings')
  await send(c, 'patch', '/me/settings', { notifications: false, version: settings.version }).expect(200)
  await trigger()
  expect(await get(c, '/notifications')).toHaveLength(0)
  await send(c, 'patch', '/me/settings', { notifications: true, version: settings.version + 1 }).expect(200)
  await trigger()
  const [first] = await get(c, '/notifications')
  await trigger()
  await send(c, 'put', '/notifications/read', { throughSeq: first.seq }).expect(200)
  const res = await send(c, 'get', '/notifications?limit=1').expect(200)
  expect(res.body.meta.unread).toBe(1)
  expect(JSON.stringify(res.body)).not.toContain('never copy')
  expect((await get(c, '/notifications?cursor=' + res.body.meta.nextCursor))[0].read).toBe(true)
  await send(c, 'put', '/me/blocks/' + a.id).expect(200)
  expect(await get(c, '/notifications')).toHaveLength(0)
  await send(c, 'put', '/notifications/' + first.id + '/read').expect(404)
})

test('C17 escalation requires independent active recipient, duplicate ties to matching target', async () => {
  const [, , , , , x, y] = actors
  await db.roleGrant.createMany({
    data: [x, y].map((user) => ({ scope: 'CORE', role: 'REVIEWER', userId: user.id })),
  })
  const post = await publish(b, run)
  const target = { targetType: 'POST', targetId: post.id, reason: 'SPAM' }
  const first = data(await send(a, 'post', '/reports', target).expect(201))
  const second = data(await send(c, 'post', '/reports', target).expect(201))
  const path = '/review/reports/' + first.id
  await send(x, 'put', path + '/claim', { version: 1 }).expect(200)
  const change = { action: 'ESCALATE', version: 2, reason: 'Review evidence' }
  await send(x, 'post', path + '/decisions', { ...change, assigneeId: a.id }).expect(409)
  await send(x, 'post', path + '/decisions', { ...change, assigneeId: y.id }).expect(201)
  await send(x, 'get', path).expect(404)
  await send(y, 'put', path + '/claim', { version: 3 }).expect(200)
  await send(y, 'post', path + '/decisions', {
    action: 'DUPLICATE',
    version: 4,
    reason: 'Same source',
    duplicateId: second.id,
  }).expect(201)
  expect((await get(y, path)).actions).toHaveLength(4)
  await expect(db.moderationAction.deleteMany({ where: { reportId: first.id } })).rejects.toThrow()
})
test('C12 resolving a pending request settles its notification', async () => {
  const [, , , , , x, y] = actors
  const req = data(await send(x, 'post', '/friend-requests', { userId: y.id }).expect(201))
  await deliver(await db.outbox.findUniqueOrThrow({ where: { uniqueKey: 'friend.requested:' + req.id } }))
  expect(await get(y, '/notifications')).toHaveLength(1)
  await send(y, 'put', '/friend-requests/' + req.id + '/reject').expect(200)
  expect(await get(y, '/notifications')).toHaveLength(0)
  expect(await db.notification.count({ where: { requestId: req.id, readAt: null } })).toBe(0)
})
