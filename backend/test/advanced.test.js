import { assertTestTargets } from './targets.js'
import { test, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { randomUUID } from 'node:crypto'

const run = randomUUID()
assertTestTargets(process.env)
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
  ;[a, b, c, r, r2] = actors
})
afterAll(async () => {
  await db.$disconnect()
  await redis.quit()
})
import { spec } from '../src/contract.js'

// Compare actual responses with the documented projection, including nullable fields.
function matches(n, value) {
  const operation = Object.values(spec.paths)
    .flatMap(Object.values)
    .find((op) => op.operationId === 'V' + String(n).padStart(3, '0'))
  const success = operation.responses[200] ?? operation.responses[201]
  const schema = success.content['application/json'].schema.properties.data
  const check = (rule, item) => {
    if (rule.$ref) return check(spec.components.schemas[rule.$ref.split('/').at(-1)], item)
    const type =
      item === null
        ? 'null'
        : Array.isArray(item)
          ? 'array'
          : Number.isInteger(item)
            ? 'integer'
            : typeof item
    expect([rule.type].flat()).toContain(type)
    if (rule.minimum !== undefined) expect(item).toBeGreaterThanOrEqual(rule.minimum)
    if (type === 'array' && rule.items) for (const child of item) check(rule.items, child)
    if (type !== 'object') return
    for (const key of rule.required ?? []) expect(item).toHaveProperty(key)
    for (const [key, child] of Object.entries(item)) {
      if (rule.properties?.[key]) check(rule.properties[key], child)
      else expect(rule.additionalProperties).not.toBe(false)
    }
  }
  check(schema, value)
  return value
}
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
  for (const [n, route] of [
    [119, 'decisions'],
    [121, 'audit'],
  ]) {
    const rows = matches(n, await get(r2, '/review/' + route))
    expect(rows.some((row) => row.id === decision.id)).toBe(true)
  }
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

test('AC24–27 distinct public authors and dismissal', async () => {
  const tag = 'a' + run.replaceAll('-', '')
  for (const user of actors.slice(0, 5)) await publish(user, '#' + tag + ' #' + tag.toUpperCase())
  await publish(a, '#' + tag, 'PRIVATE')
  const topic = (await get(c, '/topics?q=' + tag))[0]
  expect(await get(c, '/topics/' + topic.id + '/posts')).toHaveLength(5)
  expect(await get(c, '/trends?period=7d')).toContainEqual(
    expect.objectContaining({ name: tag, authors: 5, posts: 5 }),
  )
  expect((await get(a, '/explore')).some((x) => x.visibility !== 'PUBLIC')).toBe(false)
  const other = matches(95, await get(a, '/suggestions'))[0]
  await send(a, 'put', '/suggestions/' + other.id + '/dismiss').expect(200)
  expect((await get(a, '/suggestions')).some((x) => x.id === other.id)).toBe(false)
})
test('AC29 approval, scope and immediate revocation', async () => {
  const g = data(
    await send(a, 'post', '/communities', { name: 'Hiking', description: 'Walks', mode: 'APPROVAL' }).expect(
      201,
    ),
  )
  const path = '/communities/' + g.id
  await send(b, 'put', path + '/members/me').expect(200)
  await send(b, 'get', path + '/posts').expect(404)
  await send(a, 'patch', path + '/members/' + b.id, { action: 'APPROVE' }).expect(200)
  const p = data(
    await send(a, 'post', '/posts', { groupId: g.id, text: 'Morning', audience: 'PUBLIC' }).expect(201),
  )
  expect((await get(b, path + '/posts'))[0].id).toBe(p.id)
  await send(c, 'get', '/posts/' + p.id).expect(404)
  const second = data(
    await send(b, 'post', '/posts', { groupId: g.id, text: 'Group rule', audience: 'PRIVATE' }).expect(201),
  )
  const restrict = path + '/posts/' + second.id + '/restrict'
  const decision = { version: second.version, reason: 'Group moderation' }
  await send(c, 'post', restrict, decision).expect(404)
  await send(a, 'post', restrict, decision).expect(200)
  await send(b, 'get', '/posts/' + second.id).expect(404)
  await send(a, 'get', '/admin/users').expect(403)
  await send(b, 'delete', path + '/members/me').expect(200)
  await send(b, 'get', '/posts/' + p.id).expect(404)
})
test('AC30 unique attendance and cancellation', async () => {
  const fields = {
    name: 'Community',
    location: 'Ha Noi',
    startsAt: new Date(Date.now() + 3600000).toISOString(),
    endsAt: new Date(Date.now() + 7200000).toISOString(),
    zone: 'Asia/Ho_Chi_Minh',
    audience: 'PUBLIC',
  }
  const e = data(await send(a, 'post', '/events', fields).expect(201))
  const path = '/events/' + e.id
  for (const state of ['INTERESTED', 'GOING'])
    await send(b, 'put', path + '/attendance', { state }).expect(200)
  expect((await get(b, path))._count.attendees).toBe(1)
  await send(a, 'patch', path, { ...fields, version: e.version, cancelled: true }).expect(200)
  await send(b, 'put', path + '/attendance', { state: 'GOING' }).expect(409)
})
test('AC22 AC23 AC28 one pair, two sockets, replay and revocation', async () => {
  const { openStream } = await import('../src/stream.js')
  const { io } = await import('socket.io-client')
  const { once } = await import('node:events')
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const hub = openStream(server)
  const sockets = []
  try {
    await db.friendRequest.create({ data: { senderId: a.id, receiverId: b.id, status: 'ACCEPTED' } })
    const start = (x, y) => send(x, 'post', '/conversations', { userId: y.id })
    const pair = await Promise.all([start(a, b), start(b, a)])
    expect(pair.map((x) => x.status)).toEqual([200, 200])
    const id = data(pair[0]).id
    expect(data(pair[1]).id).toBe(id)
    const path = '/conversations/' + id + '/messages'
    await send(c, 'get', path).expect(404)
    await db.user.update({ where: { id: b.id }, data: { presenceEnabled: true } })
    const second = await db.session.create({
      data: {
        userId: b.id,
        epoch: 0,
        device: 'second',
        digest: randomUUID(),
        remember: false,
        expiresAt: new Date(Date.now() + 3600000),
      },
    })
    const device = { ...b, accessToken: signAccessToken(b.id, second.id, 0) }
    for (let i = 0; i < 2; i++) {
      const s = io('http://127.0.0.1:' + server.address().port, {
        auth: { token: i ? device.accessToken : b.accessToken },
        forceNew: true,
        reconnection: false,
      })
      sockets.push(s)
      await once(s, 'connect')
      const ready = once(s, 'sync')
      s.emit('subscribe', 0)
      await ready
    }
    for (const presence of [false, true]) {
      const { version } = await get(b, '/me/privacy')
      const changed = once(sockets[1], 'sync')
      await send(b, 'patch', '/me/privacy', { version, presence }).expect(200)
      await changed
      expect((await get(device, '/me/privacy')).presence).toBe(presence)
      expect((await get(a, '/presence')).some((x) => x.id === b.id && x.online)).toBe(presence)
    }
    sockets[0].disconnect()
    const online = await get(a, '/presence')
    expect(online.some((x) => x.id === b.id && x.online)).toBe(true)
    const updated = once(sockets[1], 'sync')
    const key = randomUUID()
    const msg = () => send(a, 'post', path, { text: 'Hello' }, key).expect(201)
    const sent = data(await msg())
    expect(data(await msg()).id).toBe(sent.id)
    const [signal] = await updated
    expect(Object.keys(signal).sort()).toEqual(['reset', 'throughSeq'])
    expect((await get(b, '/conversations'))[0].unread).toBe(1)
    await send(b, 'put', '/conversations/' + id + '/read', { throughSeq: sent.seq }).expect(200)
    expect(matches(97, await get(b, '/realtime/sync?after=' + signal.throughSeq)).throughSeq).toBeGreaterThan(
      signal.throughSeq,
    )
    const group = data(
      await send(a, 'post', '/communities', { name: 'Walking', mode: 'OPEN', description: 'Walk' }).expect(
        201,
      ),
    )
    const url = '/communities/' + group.id
    await send(b, 'put', url + '/members/me').expect(200)
    const groupPost = data(
      await send(a, 'post', '/posts', { groupId: group.id, audience: 'PRIVATE', text: 'Trail' }).expect(201),
    )
    const shared = data(
      await send(b, 'post', '/posts/' + groupPost.id + '/shares', { audience: 'PUBLIC' }).expect(201),
    )
    await send(a, 'get', '/shares/' + shared.id).expect(200)
    await send(c, 'get', '/shares/' + shared.id).expect(404)
    await send(b, 'post', '/posts/' + shared.id + '/shares', { audience: 'PUBLIC' }).expect(404)
    await send(a, 'post', path, { resourceRef: groupPost.id }).expect(201)
    await send(a, 'patch', url + '/members/' + b.id, { action: 'REMOVE' }).expect(200)
    await send(b, 'get', '/shares/' + shared.id).expect(404)
    await send(b, 'get', '/posts/' + groupPost.id).expect(404)
    expect((await get(b, path))[0].unavailable).toBe(true)
    await send(b, 'get', url).expect(404)
    const reference = await publish(a, 'Link')
    await send(a, 'post', path, { resourceRef: reference.id, clientId: randomUUID() }).expect(201)
    expect((await get(b, path))[0].resourceRef).toBe(reference.id)
    await db.post.update({ where: { id: reference.id }, data: { visibility: 'PRIVATE' } })
    expect((await get(b, path))[0]).toMatchObject({ unavailable: true })
    expect((await get(b, path))[0].resourceRef).toBeUndefined()
    await send(a, 'put', '/me/blocks/' + b.id).expect(200)
    await send(b, 'get', path).expect(404)
    await send(a, 'post', path, { text: 'Hello' }, key).expect(404)
    sockets[1].disconnect()
    const again = once(sockets[1], 'connect')
    sockets[1].connect()
    await again
    const replay = once(sockets[1], 'sync')
    sockets[1].emit('subscribe', signal.throughSeq)
    const [latest] = await replay
    expect(latest.throughSeq).toBeGreaterThan(signal.throughSeq)
    const disconnected = once(sockets[1], 'disconnect')
    await db.session.updateMany({ where: { userId: b.id }, data: { revokedAt: new Date() } })
    await disconnected
  } finally {
    for (const s of sockets) s.disconnect()
    hub.close()
  }
}, 20000)

test('AC31 mocked providers, one time state and explicit identity binding', async () => {
  const { vi } = await import('vitest')
  const verifier = await import('../src/modules/auth/google.js')
  const { generateKeyPair, SignJWT } = await import('jose')
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const verify = verifier.verifyGoogle
  vi.spyOn(verifier, 'verifyGoogle').mockImplementation((token, aud, nonce) =>
    verify(token, aud, nonce, publicKey),
  )
  vi.stubEnv('API_PUBLIC_URL', 'http://localhost:3000')
  try {
    for (const provider of ['google', 'github']) {
      for (const suffix of ['_CLIENT_ID', '_CLIENT_SECRET'])
        vi.stubEnv(provider.toUpperCase() + suffix, randomUUID())
      const url = '/auth/oauth/' + provider
      const subject = String(Date.now())
      let nonce
      vi.stubGlobal('fetch', async (url, options) =>
        Response.json(
          options.method
            ? {
                access_token: randomUUID(),
                id_token: await new SignJWT({ nonce, email: run + '0@example.invalid', email_verified: true })
                  .setProtectedHeader({ alg: 'RS256' })
                  .setIssuer('https://accounts.google.com')
                  .setSubject(subject)
                  .setAudience(process.env.GOOGLE_CLIENT_ID)
                  .setIssuedAt()
                  .setExpirationTime('2m')
                  .sign(privateKey),
              }
            : { sub: subject, id: Number(subject) },
        ),
      )
      async function runFlow(intent) {
        const csrf = await api.get(base + '/auth/csrf')
        const start = await send(intent === 'link' ? r2 : null, 'post', url + '/start', {
          intent,
          ...(intent === 'link' ? { currentPassword } : {}),
        })
          .set('Origin', origin)
          .set('Cookie', csrf.headers['set-cookie'][0].split(';')[0])
          .set('X-CSRF-Token', data(csrf).csrfToken)
          .expect(200)
        const params = new URL(matches(112, data(start)).url).searchParams
        expect(params.get('code_challenge_method')).toBe('S256')
        nonce = params.get('nonce')
        const callback = () =>
          api
            .get(base + url + '/callback')
            .query({ state: params.get('state'), code: randomUUID() })
            .set('Cookie', start.headers['set-cookie'][0].split(';')[0])
        const res = await callback().expect(303)
        expect(
          spec.paths['/api/v1/auth/oauth/{provider}/callback'].get.responses[303].headers.Location.required,
        ).toBe(true)
        await callback().expect(401)
        return res.headers.location
      }
      expect(await runFlow('login')).toBe(
        origin + (provider === 'google' ? '/login?oauth=link' : '/login?oauth=failed'),
      )
      expect(await runFlow('link')).toBe(origin + '/settings')
      expect(await runFlow('login')).toBe(origin + '/')
      await send(r2, 'delete', '/me/identities/' + provider, { currentPassword }).expect(200)
    }
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})
test('AC19 story expiry and owner controls', async () => {
  const { default: sharp } = await import('sharp')
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } })
    .png()
    .toBuffer()
  const upload = data(
    await send(a, 'post', '/uploads', {
      draftId: randomUUID(),
      purpose: 'STORY',
      files: [{ clientFileId: randomUUID(), width: 8, height: 8, mime: 'image/png', size: bytes.length }],
    }).expect(201),
  )
  const assetId = upload.assets[0].id
  await send(a, 'post', '/assets/' + assetId + '/confirm', bytes)
    .set('Content-Type', 'application/octet-stream')
    .expect(200)
  const body = { assetId, audience: 'PRIVATE', caption: 'Morning' }
  await send(c, 'post', '/stories', body).expect(404)
  const story = data(await send(a, 'post', '/stories', body).expect(201))
  const path = '/stories/' + story.id
  await send(c, 'get', path).expect(404)
  await send(c, 'get', '/assets/' + assetId + '/content').expect(404)
  await send(a, 'get', '/assets/' + assetId + '/content').expect(200)
  await db.story.update({ where: { id: story.id }, data: { expiresAt: new Date(0) } })
  await send(a, 'get', path).expect(404)
  await send(a, 'get', '/assets/' + assetId + '/content').expect(404)
})
test('AC20 AC21 signed metadata callback, replay, ownership and reels', async () => {
  const { v2: cloud } = await import('cloudinary')
  const old = cloud.config().api_secret
  cloud.config({ api_secret: randomUUID() })
  try {
    const url = '/integrations/media/events'
    const create = async () => {
      const row = data(await send(a, 'post', '/clips', { mime: 'video/mp4', size: 1024 }).expect(201))
      return db.clip.update({ where: { id: row.id }, data: { state: 'PROCESSING' } })
    }
    await send(a, 'post', '/clips', { mime: 'video/webm', size: 209715201 }).expect(400)
    const webm = data(await send(a, 'post', '/clips', { mime: 'video/webm', size: 1024 }).expect(201))
    const webRow = await db.clip.update({ where: { id: webm.id }, data: { state: 'PROCESSING' } })
    const { complete } = await import('../src/modules/visual.js')
    await complete(webRow, {
      type: 'authenticated',
      resource_type: 'video',
      public_id: webRow.ref,
      format: 'webm',
      video: { codec: 'vp9' },
      width: 1080,
      height: 1920,
      bytes: 1024,
      duration: 90,
    })
    expect(matches(80, await get(a, '/assets/' + webm.id)).state).toBe('READY')
    const clip = await create()
    const body = { clipId: clip.id, audience: 'PUBLIC', caption: 'Ocean' }
    await send(a, 'post', '/reels', body).expect(422)
    const event = (row, duration, age = 0) => {
      const ts = String(Math.floor(Date.now() / 1000) - age)
      const info = {
        public_id: row.ref,
        type: 'authenticated',
        resource_type: 'video',
        format: 'mp4',
        video: { codec: 'h264' },
        duration,
        width: 720,
        height: 1280,
        bytes: 1024,
      }
      const sig = cloud.utils.webhook_signature(JSON.stringify(info), ts, {
        api_secret: cloud.config().api_secret,
        signature_algorithm: cloud.config().signature_algorithm,
      })
      return send(null, 'post', url, info).set('X-Cld-Timestamp', ts).set('X-Cld-Signature', sig)
    }
    await event(clip, 12).set('X-Cld-Signature', 'invalid').expect(401)
    await event(clip, 12, 601).expect(401)
    await event(clip, 12).expect(200)
    await event(clip, 12).expect(200)
    await send(c, 'post', '/reels', body).expect(422)
    const reel = data(await send(a, 'post', '/reels', body).expect(201))
    expect((await get(c, '/reels')).some((x) => x.id === reel.id)).toBe(true)
    const savedFetch = globalThis.fetch
    const config = cloud.config()
    const prior = { cloud_name: config.cloud_name, api_key: config.api_key }
    cloud.config({ cloud_name: 'lab', api_key: 'lab' })
    const endpoint = '/clips/' + clip.id + '/content'
    const audience = (visibility) => db.post.update({ where: { id: reel.id }, data: { visibility } })
    try {
      let calls = 0
      globalThis.fetch = async () => {
        calls++
        await audience('PRIVATE')
        return new Response(new Uint8Array(1024))
      }
      await send(c, 'get', endpoint).expect(404)
      await send(c, 'get', endpoint).set('Range', 'bytes=0-99').expect(404)
      expect(calls).toBe(1)
      expect((await get(c, '/reels')).some((x) => x.id === reel.id)).toBe(false)
      await audience('PUBLIC')
      globalThis.fetch = async () =>
        new Response(
          new ReadableStream({
            async start(controller) {
              controller.enqueue(new Uint8Array(512))
              await new Promise((resolve) => setTimeout(resolve, 400))
              await audience('PRIVATE')
              controller.enqueue(new Uint8Array(512))
              controller.close()
            },
          }),
          { headers: { 'Content-Length': '1024' } },
        )
      await expect(
        send(c, 'get', endpoint)
          .buffer(true)
          .then((x) => x.status),
      ).rejects.toMatchObject({ code: 'ECONNRESET' })
      await send(c, 'get', endpoint).expect(404)
      await audience('PUBLIC')
    } finally {
      globalThis.fetch = savedFetch
      cloud.config(prior)
    }
    const bad = await create()
    await event(bad, 301).expect(200)
    expect((await get(a, '/assets/' + bad.id)).state).toBe('FAILED')
    const path = '/reels/' + reel.id + '/clip'
    const replace = (actor, row, version = reel.version) =>
      send(actor, 'put', path, { clipId: row.id, version })
    await replace(a, bad).expect(422)
    expect((await get(a, '/posts/' + reel.id)).clipId).toBe(clip.id)
    const fresh = await create()
    await event(fresh, 23).expect(200)
    await replace(a, fresh, reel.version + 1).expect(409)
    expect((await replace(a, fresh).expect(200)).body.data.clipId).toBe(fresh.id)
    await event(clip, 10).expect(200)
    expect((await db.clip.findUnique({ where: { id: clip.id } })).state).toBe('DELETING')
    matches(81, data(await send(a, 'post', '/assets/' + bad.id + '/retry').expect(200)))
  } finally {
    cloud.config({ api_secret: old })
  }
})

test('AC32 AC34 separate grants, account history and old session rejection', async () => {
  const admin = actors[5],
    target = actors[6]
  await send(admin, 'get', '/admin/users').expect(403)
  await grant(admin, 'USER_ADMIN')
  await db.user.update({ where: { id: admin.id }, data: { password: await bcrypt.hash(currentPassword, 4) } })
  const { epoch } = await db.user.findUnique({ where: { id: admin.id } })
  const s = await db.session.create({
    data: {
      userId: admin.id,
      device: 'lab',
      epoch,
      digest: randomUUID(),
      expiresAt: new Date(Date.now() + 3600000),
      remember: false,
    },
  })
  admin.accessToken = signAccessToken(admin.id, s.id, epoch)
  expect(matches(115, await get(admin, '/admin/users')).length).toBeGreaterThan(0)
  const path = '/admin/users/' + target.id
  for (const status of ['LOCKED', 'ACTIVE']) {
    const { version } = matches(116, await get(admin, path))
    const changed = await send(admin, 'patch', path + '/status', {
      currentPassword,
      status,
      reason: 'Independent check',
      version,
    }).expect(200)
    matches(117, data(changed))
    await send(target, 'get', '/me').expect(401)
  }
  expect(matches(118, await get(admin, path + '/history'))).toHaveLength(2)
  await send(admin, 'get', '/admin/metrics').expect(403)
  const grantRow = await grant(c, 'ANALYST')
  expect(await get(c, '/admin/metrics?to=2000-01-01T00:00:00.000Z')).toEqual({})
  expect((await get(c, '/admin/metrics?from=2000-01-01T00:00:00.000Z')).active).toBe(
    await db.user.count({ where: { status: 'ACTIVE', createdAt: { gte: new Date('2000-01-01') } } }),
  )
  const stats = matches(122, await get(c, '/admin/metrics'))
  expect(stats.active).toBe(await db.user.count({ where: { status: 'ACTIVE' } }))
  expect(Object.keys(stats).every((x) => ['active', 'posts', 'reports'].includes(x))).toBe(true)
  await db.roleGrant.update({ where: { id: grantRow.id }, data: { revokedAt: new Date() } })
  await send(c, 'get', '/admin/metrics').expect(403)
})

test('AC33 two independent officers, time bound scope, immediate withdrawal and immutable audit', async () => {
  const [one, two, target] = actors.slice(7)
  for (const actor of [one, two]) {
    await grant(actor, 'GRANT_ADMIN')
    const user = await db.user.update({
      where: { id: actor.id },
      data: { password: await bcrypt.hash(currentPassword, 4) },
    })
    const s = await db.session.create({
      data: {
        userId: actor.id,
        epoch: user.epoch,
        device: 'lab',
        digest: randomUUID(),
        expiresAt: new Date(Date.now() + 3600000),
        remember: false,
      },
    })
    actor.accessToken = signAccessToken(actor.id, s.id, user.epoch)
  }
  const url = '/admin/grants',
    proof = { reason: 'Time limited access', currentPassword }
  const ask = {
    ...proof,
    targetId: target.id,
    role: 'ANALYST',
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  }
  await send(target, 'get', url).expect(403)
  await send(one, 'post', url, { ...ask, targetId: one.id }).expect(403)
  const { requestId } = data(await send(one, 'post', url, ask).expect(201))
  const act = (actor, action) => send(actor, 'post', url + '/' + requestId + '/actions', { ...proof, action })
  await act(one, 'APPROVE').expect(403)
  await act(two, 'APPROVE').expect(201)
  await get(target, '/admin/metrics')
  await send(target, 'get', '/admin/users').expect(403)
  await act(two, 'REVOKE').expect(201)
  await send(target, 'get', '/admin/metrics').expect(403)
  await act(two, 'APPROVE').expect(409)
  expect((await get(one, url)).filter((x) => x.requestId === requestId)).toHaveLength(3)
  await expect(db.grantEvent.deleteMany({ where: { requestId } })).rejects.toThrow()
})

test('AC29 AC30 owner transfer, DST instant, race and removal', async () => {
  const group = data(
    await send(a, 'post', '/communities', {
      name: 'Europe',
      description: 'Summer walks',
      mode: 'OPEN',
    }).expect(201),
  )
  const url = '/communities/' + group.id
  await send(c, 'put', url + '/members/me').expect(200)
  for (const action of ['PROMOTE', 'DEMOTE'])
    await send(a, 'patch', url + '/members/' + c.id, { action }).expect(200)
  await send(a, 'patch', url, { ownerId: c.id, version: group.version }).expect(200)
  await send(c, 'delete', url + '/members/me').expect(403)
  expect(await db.membership.count({ where: { groupId: group.id, state: 'ACTIVE', role: 'OWNER' } })).toBe(1)
  const e = data(
    await send(c, 'post', '/events', {
      name: 'Spring walk',
      location: 'Paris',
      startsAt: '2035-03-25T00:30:00.000Z',
      endsAt: '2035-03-25T01:30:00.000Z',
      zone: 'Europe/Paris',
      communityId: group.id,
      audience: 'PUBLIC',
    }).expect(201),
  )
  const path = '/events/' + e.id
  expect(new Date(e.endsAt) - new Date(e.startsAt)).toBe(3600000)
  const row = data(
    await send(c, 'patch', path, { version: e.version, endsAt: '2035-03-25T02:30:00.000Z' }).expect(200),
  )
  expect(row.zone).toBe('Europe/Paris')
  await Promise.all(
    ['GOING', 'INTERESTED'].map((state) => send(a, 'put', path + '/attendance', { state }).expect(200)),
  )
  const answers = await db.attendance.findMany({ where: { eventId: e.id, userId: a.id } })
  expect(answers).toHaveLength(1)
  expect(['GOING', 'INTERESTED']).toContain(answers[0].state)
  expect((await get(c, path))._count.attendees).toBe(Number(answers[0].state === 'GOING'))
  await send(a, 'delete', url + '/members/me').expect(200)
  await send(a, 'get', path).expect(404)
})
