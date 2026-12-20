import { test, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import request from 'supertest'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import nodemailer from 'nodemailer'
import jwt from 'jsonwebtoken'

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
const { deliver, dispatch, enqueue } = await import('../src/outbox.js')
const { provider, cleanup, reconcile } = await import('../src/modules/upload/assets.js')
const { default: routes } = await import('../src/routes.js')
const api = request(app)
const base = '/api/v1'
const password = randomUUID(),
  email = run + '@example.invalid'
const actors = []
const send = (actor, method, url, data, key = randomUUID()) => {
  const r = api[method](url.startsWith('/api/') ? url : base + url).set('Idempotency-Key', key)
  if (actor) r.set('Authorization', 'Bearer ' + actor.accessToken)
  return data === undefined ? r : r.send(data)
}
const data = (r) => r.body.data
const post = (path, body) => send(null, 'post', path, body)
const cookies = (r, name) => r.headers['set-cookie'].find((x) => x.startsWith(name + '=')).split(';')[0]
async function web(path, body, cookie = '') {
  const pre = await api
    .get(base + '/auth/csrf')
    .set('Cookie', cookie)
    .expect(200)
  const req = api
    .post(base + '/auth/' + path)
    .set('Origin', origin)
    .set('X-CSRF-Token', data(pre).csrfToken)
    .set('Cookie', [cookies(pre, 'preSession'), cookie].filter(Boolean).join('; '))
  return req.send(body)
}
async function login(remember = false) {
  const r = await web('login', { email, password, remember })
  expect(r.status).toBe(200)
  const header = r.headers['set-cookie'][0]
  expect(header.includes('Max-Age')).toBe(remember)
  expect(header).toContain('HttpOnly')
  expect(header).toContain('SameSite=Strict')
  const grant = data(r)
  const { exp, iat } = jwt.decode(grant.accessToken)
  expect(exp - iat).toBe(600)
  return { ...grant, cookie: cookies(r, 'refreshToken') }
}
async function catcher(id) {
  const event = await db.outbox.findUniqueOrThrow({ where: { uniqueKey: 'mail:' + id } })
  const sandbox = nodemailer.createTransport({ jsonTransport: true })
  const box = []
  await deliver(event, {
    sendMail: async (options) => box.push(JSON.parse((await sandbox.sendMail(options)).message)),
  })
  expect(box).toHaveLength(1)
  expect(box[0].to[0].address).toBe(email)
  const secret = box[0].text.split('\n')[1]
  expect(JSON.stringify(event.payload)).not.toContain(secret)
  return secret
}
async function clear() {
  const keys = await redis.keys(run + ':*')
  if (keys.length) await redis.del(keys)
}
let a, b
beforeAll(async () => {
  for (let i = 0; i < 5; i++) {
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
  ;[a, b] = actors
})
beforeEach(clear)
afterAll(async () => {
  await clear()
  await db.asset.deleteMany({ where: { ownerId: { in: actors.map((x) => x.id) }, media: null } })
  await db.post.deleteMany({ where: { userId: { in: actors.map((x) => x.id) } } })
  await db.asset.deleteMany({ where: { ownerId: { in: actors.map((x) => x.id) } } })
  await db.user.deleteMany({ where: { email: { startsWith: run } } })
  await db.$disconnect()
  await redis.quit()
})

for (const [n, method, path, tag] of routes) {
  test(
    'contract ' + (tag.match(/^E\d/) ? tag : 'V' + String(n).padStart(3, '0')) + ' ' + method + ' ' + path,
    async () => {
      const url = path.replace(/:\w+/g, randomUUID())
      const r = await api[method.toLowerCase()](url)
      expect(r.status).toBe(
        n === 9 ? 200 : [1, 2, 10, 11, 12, 13, 112, 113].includes(n) ? 400 : [3, 4].includes(n) ? 403 : 401,
      )
      if (n !== 9) expect(r.body.error.requestId).toBe(r.headers['x-request-id'])
    },
  )
}
test('AUTH-014 calendar, bcrypt bytes, unknown fields and invalid input', async () => {
  const form = { email, password, name: 'Lab Tester' }
  for (const fields of [
    { dateOfBirth: '2001-02-29' },
    { dateOfBirth: '2020-02-30' },
    { password: 'ả'.repeat(25) },
    { password: 'a'.repeat(11) },
    { username: 'x.' },
    { username: '_'.repeat(31) },
    { email: 4 },
    { role: 'ADMIN' },
  ]) {
    const r = await post('/auth/register', { ...form, ...fields }).expect(400)
    if (fields.dateOfBirth) expect(r.body.errors.dateOfBirth).toBeDefined()
  }
  expect(await db.user.count({ where: { email } })).toBe(0)
})
test('pending, five attempts, resend, verification expiry, one-time activation', async () => {
  const r = await post('/auth/register', {
    email: email.toUpperCase(),
    password,
    name: 'Lab Tester',
    dateOfBirth: '2000-02-29',
  }).expect(201)
  const { challengeId } = data(r)
  const again = { email, password, name: 'Lab Tester', dateOfBirth: '2000-02-29' }
  await post('/auth/register', again).expect(429)
  await clear()
  const receipt = data(await post('/auth/register', again).expect(201))
  expect(Object.keys(receipt).sort()).toEqual(Object.keys(data(r)).sort())
  expect(receipt.challengeId).not.toBe(challengeId)
  expect(await db.user.count({ where: { email } })).toBe(1)
  expect((await web('login', { email, password })).status).toBe(401)
  const code = await catcher(challengeId)
  for (let i = 0; i < 5; i++)
    await post('/auth/verification/confirm', { challengeId, code: '000000' }).expect(422)
  await post('/auth/verification/confirm', { challengeId, code }).expect(422)
  await post('/auth/verification', { email }).expect(429)
  await clear()
  const expired = data(await post('/auth/verification', { email }).expect(202)).challengeId
  await db.challenge.update({ where: { id: expired }, data: { expiresAt: new Date(0) } })
  await clear()
  await post('/auth/verification/confirm', { challengeId: expired, code }).expect(422)
  const id = data(await post('/auth/verification', { email }).expect(202)).challengeId
  const payload = { challengeId: id, code: await catcher(id) }
  await post('/auth/verification/confirm', payload).expect(200)
  await post('/auth/verification/confirm', payload).expect(422)
})
test('cookies, independent sessions, expiry, logout, bootstrap and replay', async () => {
  const x = await login(),
    y = await login(true)
  const me = (c) => send(c, 'get', '/me')
  expect(data(await send(x, 'get', '/sessions'))).toHaveLength(2)
  await me(x).expect(200)
  const before = await db.session.findUnique({ where: { id: y.sessionId } })
  expect(before.expiresAt - before.createdAt).toBeCloseTo(30 * 86400000, -4)
  expect(before.digest).not.toContain(y.cookie)
  await api
    .post(base + '/auth/refresh')
    .set('Cookie', x.cookie)
    .set('Origin', 'https://example.invalid')
    .expect(403)
  await me({
    accessToken: jwt.sign({ ...jwt.decode(x.accessToken), exp: 1 }, process.env.JWT_ACCESS_SECRET),
  }).expect(401)
  const re = await web('refresh', {}, x.cookie)
  expect(re.status).toBe(200)
  await me(data(re)).expect(200)
  expect((await web('refresh', {}, x.cookie)).status).toBe(401)
  await me(data(re)).expect(401)
  await me(y).expect(200)
  const z = await login()
  await send(z, 'delete', '/sessions/current').expect(200)
  await me(z).expect(401)
  expect((await web('refresh', {}, z.cookie)).status).toBe(401)
  await me(y).expect(200)
  const race = await Promise.all([web('refresh', {}, y.cookie), web('refresh', {}, y.cookie)])
  expect(race.map((x) => x.status).sort()).toEqual([200, 401])
  await me(data(race.find((x) => x.status === 200))).expect(401)
})
test('expiration, idle, logout all and account epoch', async () => {
  for (const update of [{ expiresAt: new Date(0) }, { lastActiveAt: new Date(0) }]) {
    const x = await login(true)
    await db.session.update({ where: { id: x.sessionId }, data: update })
    expect((await web('refresh', {}, x.cookie)).status).toBe(401)
  }
  const x = await login(),
    y = await login()
  await send(x, 'delete', '/sessions').expect(200)
  for (const c of [x, y]) await send(c, 'get', '/me').expect(401)
  for (const status of ['LOCKED', 'DISABLED']) {
    const c = await login()
    await db.user.update({ where: { email }, data: { status } })
    await send(c, 'get', '/me').expect(401)
    expect((await web('login', { email, password })).status).toBe(401)
    await db.user.update({ where: { email }, data: { status: 'ACTIVE' } })
    await send(c, 'get', '/me').expect(401)
  }
})
test('recovery expiry, single use and revoke all', async () => {
  const x = await login(),
    y = await login(true)
  for (const expired of [true, false]) {
    if (!expired) await clear()
    const id = data(await post('/auth/recovery', { email }).expect(202)).challengeId
    const token = await catcher(id)
    if (expired) await db.challenge.update({ where: { id }, data: { expiresAt: new Date(0) } })
    const payload = { token, newPassword: randomUUID() }
    await post('/auth/recovery/confirm', payload).expect(expired ? 422 : 200)
    await post('/auth/recovery/confirm', payload).expect(422)
  }
  for (const actor of [x, y]) await send(actor, 'get', '/me').expect(401)
})
test('O10 auth limit and probes', async () => {
  for (let i = 0; i < 10; i++) await post('/auth/login', {}).expect(400)
  await post('/auth/login', {}).expect(429).expect('Retry-After', '900')
  await api.get('/ready').expect(200)
  await api.get('/health').expect(200)
})
test('INV-14 DB-705/710/715 profile races, no-op, rollback, links and cooldown', async () => {
  const patch = (user, fields) => send(user, 'patch', '/api/users/me', fields)
  const handle = run.replaceAll('-', '').slice(0, 14)
  for (let i = 0; i < 3; i++) {
    const u = actors[i + 2]
    const out = await Promise.all([
      patch(u, { username: handle + i }),
      patch(u, { username: handle + i + 'b' }),
    ])
    expect(out.map((r) => r.status).sort()).toEqual([200, 409])
    const name = data(out.find((r) => r.status === 200)).username
    await patch(u, { username: name }).expect(200)
    await patch(u, { username: name + 'x', bio: 'lost' }).expect(409)
    expect(data(await send(u, 'get', '/me')).bio).toBeNull()
    await db.user.update({
      where: { id: u.id },
      data: { usernameUpdatedAt: new Date(Date.now() - 31 * 86400000) },
    })
    await patch(u, { username: name + 'x' }).expect(200)
  }
  const collision = await Promise.all([a, b].map((u) => patch(u, { username: handle })))
  expect(collision.map((x) => x.status).sort()).toEqual([200, 409])
  await patch(a, { bio: 'a'.repeat(501) }).expect(400)
  await patch(a, { links: Array(6).fill('https://example.invalid') }).expect(400)
  await patch(a, { links: ['http://example.invalid'] }).expect(400)
  await patch(a, { avatarUrl: 'https://example.invalid' }).expect(400)
  await patch(a, { bio: 'lost', coverAssetId: randomUUID() }).expect(404)
  expect(data(await send(a, 'get', '/me')).bio).toBeNull()
  const u = data(await send(a, 'get', '/me'))
  await send(a, 'patch', '/me/profile', {
    version: u.version,
    bio: 'bio',
    links: ['https://example.invalid'],
  }).expect(200)
  await send(a, 'patch', '/me/profile', { version: u.version, bio: 'lost' }).expect(409)
  expect(data(await send(b, 'get', '/profiles/' + a.id))).not.toHaveProperty('links')
})
test('v1 input, legacy compatibility, idempotent posts, comments and saved DTOs', async () => {
  for (const path of [
    '/posts/x',
    '/feed?sort=any',
    '/feed?limit=31',
    '/feed?limit=1x',
    '/feed?cursor=x',
    '/feed?unknown=1',
  ])
    await send(a, 'get', path).expect(400)
  await send(a, 'get', '/posts/' + randomUUID()).expect(404)
  const key = randomUUID(),
    body = { text: 'test', audience: 'PUBLIC' }
  const create = () => send(a, 'post', '/posts', body, key)
  const pair = await Promise.all([create(), create()])
  expect(pair.map((x) => x.status)).toEqual([201, 201])
  const id = data(pair[0]).id
  expect(data(pair[1]).id).toBe(id)
  await send(a, 'post', '/posts', { ...body, text: 'other' }, key).expect(409)
  const url = '/posts/' + id
  await send(b, 'patch', url, { text: 'x', version: 1 }).expect(403)
  const replyKey = randomUUID()
  const comment = () => send(b, 'post', url + '/comments', { text: 'comment' }, replyKey).expect(201)
  const cid = data(await comment()).id
  expect(data(await comment()).id).toBe(cid)
  for (const type of ['LIKE', 'LOVE', 'SUPPORT']) {
    const calls = [url + '/reaction', '/comments/' + cid + '/reaction'].flatMap((path) =>
      [1, 2].map(() => send(b, 'put', path, { type })),
    )
    expect((await Promise.all(calls)).every((x) => x.status === 200)).toBe(true)
  }
  const save = '/me/saved/' + id
  await Promise.all([1, 2].map(() => send(b, 'put', save).expect(200)))
  const detail = data(await send(b, 'get', url))
  expect(detail).toMatchObject({
    saved: true,
    liked: true,
    reaction: 'SUPPORT',
    likeCount: 1,
    commentCount: 1,
  })
  for (const path of ['/api/posts/' + id, '/api/v1/posts/' + id])
    expect(data(await send(b, 'get', path))).toMatchObject({
      id,
      saved: true,
      liked: true,
      author: { id: a.id },
    })
  for (const path of ['/me/saved', '/users/' + a.id + '/posts', '/api/posts/saved'])
    expect(data(await send(b, 'get', path))).toContainEqual(
      expect.objectContaining({ id, saved: true, liked: true }),
    )
  expect(data(await send(b, 'get', url + '/reactions'))).toMatchObject([{ userId: b.id, kind: 'SUPPORT' }])
  for (const path of [url + '/reaction', '/comments/' + cid + '/reaction', save])
    for (let i = 0; i < 2; i++) await send(b, 'delete', path).expect(200)
  expect(data(await send(b, 'get', url))).toMatchObject({ saved: false, liked: false, likeCount: 0 })
  const legacyKey = randomUUID()
  for (let i = 0; i < 2; i++)
    expect(data(await send(b, 'post', '/api' + url + '/like', undefined, legacyKey)).liked).toBe(true)
  await send(a, 'patch', url, { audience: 'PRIVATE', version: 1 }).expect(200)
  await send(b, 'post', url + '/comments', { text: 'comment' }, replyKey).expect(404)
  await send(b, 'put', save).expect(404)
})
const bytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'red' } })
  .png()
  .withMetadata()
  .toBuffer()
const meta = { size: bytes.length, mime: 'image/png', width: 4, height: 4 }
const reserve = (count, purpose = 'POST', draftId = randomUUID(), file = meta) =>
  send(a, 'post', '/uploads', {
    draftId,
    purpose,
    files: Array.from({ length: count }, () => ({ ...file, clientFileId: randomUUID() })),
  })
const confirm = (user, id, buf = bytes) =>
  api
    .post(base + '/assets/' + id + '/confirm')
    .set('Authorization', 'Bearer ' + user.accessToken)
    .type('application/octet-stream')
    .send(buf)
async function upload(count, purpose) {
  const { assets } = data(await reserve(count, purpose).expect(201))
  for (const { id } of assets) await confirm(a, id).expect(200)
  return assets.map((x) => x.id)
}
test('INV-12 reservation, owner, spoofed bytes, orphan sweep and provider failure', async () => {
  await reserve(11).expect(400)
  const draft = randomUUID()
  const id = data(await reserve(10, 'POST', draft).expect(201)).assets[0].id
  await reserve(1, 'POST', draft).expect(422)
  await confirm(b, id).expect(404)
  await confirm(a, id, Buffer.alloc(bytes.length)).expect(422)
  await send(a, 'post', '/posts', { assetIds: [id], audience: 'PRIVATE' }).expect(422)
  vi.spyOn(provider, 'put').mockRejectedValueOnce(Error('synthetic'))
  await confirm(a, id).expect(503)
  vi.restoreAllMocks()
  await db.asset.update({ where: { id }, data: { expiresAt: new Date(0) } })
  await confirm(a, id).expect(422)
  await reconcile()
  expect((await db.asset.findUnique({ where: { id } })).state).toBe('DETACHED')
  await cleanup(id)
  await cleanup(id)
})
test('POST-006/021/904 MEDIA ownership, edit rollback and cleanup retry', async () => {
  await send(a, 'post', '/posts', { text: '  ', audience: 'PUBLIC' }).expect(422)
  const [id] = await upload(1)
  const body = { assetIds: [id], audience: 'PRIVATE' }
  const before = await db.outbox.count({ where: { topic: 'post.created' } })
  await send(b, 'post', '/posts', body).expect(404)
  expect(await db.outbox.count({ where: { topic: 'post.created' } })).toBe(before)
  const row = data(await send(a, 'post', '/posts', body).expect(201))
  const url = '/posts/' + row.id,
    src = row.images[0]
  await send(b, 'get', src).expect(404)
  const read = await send(a, 'get', src).expect(200)
  await send(a, 'get', src).set('Range', 'bytes=0-5').expect(206).expect('Content-Length', '6')
  expect((await sharp(read.body).metadata()).exif).toBeUndefined()
  await send(a, 'patch', url, { assetIds: [], version: 1 }).expect(422)
  await send(a, 'patch', url, { assetIds: [randomUUID()], version: 1 }).expect(404)
  await send(a, 'get', src).expect(200)
  let version = 1
  for (const n of [4, 10, 0]) {
    const ids = await uploadOrEmpty(n)
    const r = data(
      await send(a, 'patch', url, {
        text: 'new',
        assetIds: ids,
        version: version++,
        audience: 'PUBLIC',
      }).expect(200),
    )
    expect(r.images.length).toBe(n)
    if (n) await send(b, 'get', r.images[0]).expect(200)
  }
  await send(a, 'get', src).expect(404)
  vi.spyOn(provider, 'remove').mockRejectedValueOnce(Error('retry'))
  await expect(cleanup(id)).rejects.toThrow()
  await cleanup(id)
  expect((await db.asset.findUnique({ where: { id } })).state).toBe('DELETED')
  vi.restoreAllMocks()
  const [avatar] = await upload(1, 'AVATAR')
  const profile = data(await send(a, 'get', '/me'))
  await send(a, 'put', '/me/avatar', { assetId: avatar, version: profile.version }).expect(200)
  await send(a, 'delete', '/me/avatar').expect(200)
})
function uploadOrEmpty(n) {
  return n ? upload(n) : []
}
test('outbox rollback, repeat delivery, abandoned lease, retry and dead letter', async () => {
  const topic = 'post.created',
    id = randomUUID(),
    uniqueKey = topic + ':' + id
  await expect(
    db.$transaction(async (tx) => {
      await enqueue(tx, topic, id, { id })
      throw Error('rollback')
    }),
  ).rejects.toThrow()
  expect(await db.outbox.count({ where: { uniqueKey } })).toBe(0)
  const event = await enqueue(db, topic, id, { id })
  await enqueue(db, topic, id, { id })
  const where = { id: event.id }
  const schedule = (extra) => db.outbox.update({ where, data: { availableAt: new Date(0), ...extra } })
  await schedule({ state: 'RUNNING', lease: randomUUID() })
  await dispatch(async () => {
    throw Error('interrupted')
  })
  expect(await db.outbox.findUnique({ where })).toMatchObject({ attempts: 1, state: 'WAITING' })
  await schedule({ attempts: 7 })
  await dispatch(async () => {
    throw Error('failure')
  })
  expect((await db.outbox.findUnique({ where })).state).toBe('DEAD')
  await schedule({ state: 'WAITING', attempts: 0 })
  await dispatch()
  await deliver(event)
  expect(await db.inbox.count({ where: { eventId: event.id } })).toBe(1)
  expect((await db.outbox.findUnique({ where })).state).toBe('DONE')
})

test('v1 legacy feed cursor integrity, owner fields and friendship request mapping', async () => {
  const [c, d] = actors.slice(2)
  const q = () => send(c, 'post', '/friend-requests', { userId: d.id })
  const first = data(await q().expect(201))
  await send(c, 'delete', '/friend-requests/' + first.id).expect(200)
  const second = data(await q().expect(201))
  await send(d, 'put', '/friend-requests/' + second.id + '/reject').expect(200)
  const third = data(await q().expect(201))
  await send(d, 'put', '/friend-requests/' + third.id + '/accept').expect(200)
  expect(data(await send(c, 'get', '/users/' + c.id + '/friends'))[0].id).toBe(d.id)
  for (let i = 0; i < 2; i++)
    await send(c, 'post', '/posts', { text: 'public' + i, audience: 'FRIENDS' }).expect(201)
  const page = await send(d, 'get', '/feed?limit=1').expect(200)
  const cursor = page.body.meta.nextCursor
  expect(cursor).toBeTruthy()
  const firstId = data(page)[0].id
  expect(data(page)[0].viewerState.canEdit).toBe(false)
  const next = '/feed?limit=1&cursor=' + cursor
  await send(c, 'get', next).expect(400)
  expect(data(await send(d, 'get', next).expect(200))[0].id).not.toBe(firstId)
  const legacy = data(await send(d, 'get', '/api/home')).feedPosts
  expect(legacy[0].id).toBe(firstId)
  expect(
    data(await send(d, 'get', '/api/posts/users/' + data(await send(c, 'get', '/me')).username + '/posts'))[0]
      .id,
  ).toBe(firstId)
  await send(c, 'put', '/me/blocks/' + d.id).expect(200)
  await send(d, 'get', '/posts/' + firstId).expect(404)
  await send(c, 'delete', '/me/blocks/' + d.id).expect(200)
  await send(d, 'get', '/posts/' + firstId).expect(404)
})
test('OpenAPI lists only active operations and unique IDs', async () => {
  const doc = (await api.get('/api/v1/openapi.json').expect(200)).body
  const operations = Object.values(doc.paths).flatMap((x) => Object.values(x))
  expect(new Set(operations.map((x) => x.operationId)).size).toBe(
    routes.filter((x) => x[2].startsWith('/api/v1/')).length,
  )
})
test('password change verifies credential, ends other sessions and cookie logout', async () => {
  const u = actors[4]
  const { default: bcrypt } = await import('bcryptjs')
  await db.user.update({ where: { id: u.id }, data: { password: await bcrypt.hash(password, 5) } })
  const creds = { email: run + '4@example.invalid', password }
  const grant = await web('login', creds)
  const cookie = cookies(grant, 'refreshToken')
  const pre = await api.get(base + '/auth/csrf').set('Cookie', cookie)
  await api
    .delete(base + '/sessions/current')
    .set('Cookie', cookie + '; ' + cookies(pre, 'preSession'))
    .set('Origin', origin)
    .set('X-CSRF-Token', data(pre).csrfToken)
    .expect(200)
  await send(data(grant), 'get', '/me').expect(401)
  const one = data(await web('login', creds)),
    two = data(await web('login', creds))
  await send(one, 'delete', '/sessions/' + two.sessionId).expect(200)
  await send(two, 'get', '/me').expect(401)
  const another = data(await web('login', creds))
  await send(one, 'put', '/me/password', { currentPassword: randomUUID(), newPassword: randomUUID() }).expect(
    401,
  )
  await send(one, 'put', '/me/password', { currentPassword: password, newPassword: randomUUID() }).expect(200)
  for (const client of [one, another]) await send(client, 'get', '/me').expect(401)
})

test('MEDIA-701–704 database fault preserves registry before and after attach', async () => {
  const [assetId] = await upload(1)
  const create = () => send(a, 'post', '/api/posts', { content: '', assetIds: [assetId] })
  async function fault(work) {
    await db.$executeRawUnsafe(
      "CREATE FUNCTION m2_asset_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic'; END; $$",
    )
    try {
      await db.$executeRawUnsafe(
        'CREATE TRIGGER m2_fail BEFORE UPDATE OF posts_count ON users FOR EACH ROW EXECUTE FUNCTION m2_asset_failure()',
      )
      await work()
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER IF EXISTS m2_fail ON users')
      await db.$executeRawUnsafe('DROP FUNCTION IF EXISTS m2_asset_failure()')
    }
  }
  const state = async () => (await db.asset.findUnique({ where: { id: assetId } })).state
  await fault(() => create().expect(500))
  expect(await state()).toBe('READY')
  const row = data(await create().expect(200))
  const remove = () => send(a, 'delete', '/api/posts/' + row.id)
  await fault(() => remove().expect(500))
  expect(await state()).toBe('ATTACHED')
  await send(a, 'get', row.images[0]).expect(200)
  await remove().expect(200)
  expect(await state()).toBe('DETACHED')
  vi.spyOn(provider, 'remove').mockRejectedValueOnce(Error('offline'))
  await expect(cleanup(assetId)).rejects.toThrow()
  await cleanup(assetId)
  vi.restoreAllMocks()
  expect(await state()).toBe('DELETED')
})
for (const field of ['avatar', 'cover']) {
  test('MEDIA-901/902 replace ' + field + ' safely', async () => {
    const put = async () => {
      const [assetId] = await upload(1, field.toUpperCase())
      await send(a, 'post', '/api/users/me/' + field, { assetId }).expect(200)
      return assetId
    }
    const first = await put(),
      second = await put()
    const url = (id) => '/api/v1/assets/' + id + '/content'
    await send(a, 'get', url(first)).expect(404)
    await send(a, 'get', url(second)).expect(200)
    await cleanup(first)
    expect(data(await send(a, 'get', '/me'))[field + 'Url']).toBe(url(second))
  })
}
test('AUTH-028/029/039/040 cookie rejection and global quota', async () => {
  for (const value of ['', 'refreshToken=invalid']) expect((await web('refresh', {}, value)).status).toBe(401)
  const keys = await redis.keys(run + ':rl:global:*')
  expect(keys).toHaveLength(1)
  await redis.set(keys[0], '299', { EX: 60 })
  await send(a, 'get', '/api/auth/me').expect(200)
  await send(a, 'get', '/api/auth/me').expect(429)
})

test('delivery quotas separate purposes and preserve the winning challenge', async () => {
  for (const address of [email, run + 'missing@example.invalid']) {
    await clear()
    const results = await Promise.all(
      [address, address.toUpperCase(), ' ' + address + ' '].map((value) =>
        post('/auth/recovery', { email: value }),
      ),
    )
    expect(results.map((x) => x.status).sort()).toEqual([202, 429, 429])
    const winner = data(results.find((x) => x.status === 202))
    expect(Date.parse(winner.resendAt) - Date.parse(winner.serverTime)).toBeGreaterThan(50000)
    for (const r of results.filter((x) => x.status === 429))
      expect(Number(r.headers['retry-after'])).toBeGreaterThan(0)
    await post('/auth/verification', { email: address }).expect(202)
    const [key] = await redis.keys(run + ':delivery:RESET:*')
    await redis.pExpire(key, 2500)
    const retry = await post('/auth/recovery', { email: address }).expect(429)
    expect(+retry.headers['retry-after']).toBeLessThanOrEqual(3)
    if (address === email)
      expect((await db.challenge.findUniqueOrThrow({ where: { id: winner.challengeId } })).usedAt).toBeNull()
    await redis.pExpire(key, 1)
    await new Promise((r) => setTimeout(r, 15))
    await post('/auth/recovery', { email: address }).expect(202)
  }
})
