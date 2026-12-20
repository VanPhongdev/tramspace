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
  const other = (await get(a, '/suggestions'))[0]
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
    for (let i = 0; i < 2; i++) {
      const s = io('http://127.0.0.1:' + server.address().port, {
        auth: { token: b.accessToken },
        forceNew: true,
        reconnection: false,
      })
      sockets.push(s)
      await once(s, 'connect')
      const ready = once(s, 'sync')
      s.emit('subscribe', 0)
      await ready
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
    expect((await get(b, '/realtime/sync?after=' + signal.throughSeq)).throughSeq).toBeGreaterThan(
      signal.throughSeq,
    )
    await send(a, 'put', '/me/blocks/' + b.id).expect(200)
    await send(b, 'get', path).expect(404)
    await send(a, 'post', path, { text: 'Hello' }, key).expect(404)
    const disconnected = once(sockets[1], 'disconnect')
    await db.session.updateMany({ where: { userId: b.id }, data: { revokedAt: new Date() } })
    await disconnected
  } finally {
    for (const s of sockets) s.disconnect()
    hub.close()
  }
}, 20000)

test('AC31 mocked providers, one time state and explicit identity binding',async()=>{
 const {vi}=await import('vitest')
 vi.stubEnv('API_PUBLIC_URL','http://localhost:3000')
 try{
 for(const provider of ['google','github']){
 for(const suffix of ['_CLIENT_ID','_CLIENT_SECRET'])vi.stubEnv(provider.toUpperCase()+suffix,randomUUID())
 const url='/auth/oauth/'+provider
 const subject=String(Date.now())
 vi.stubGlobal('fetch',async (url,options)=>Response.json(options.method?{access_token:randomUUID()}:{sub:subject,id:Number(subject)}))
 async function runFlow(intent){
 const csrf=await api.get(base+'/auth/csrf')
 const start=await send(intent==='link'?r2:null,'post',url+'/start',{intent,...intent==='link'?{currentPassword}:{}}).set('Origin',origin).set('Cookie',csrf.headers['set-cookie'][0].split(';')[0]).set('X-CSRF-Token',data(csrf).csrfToken).expect(200)
 const params=new URL(data(start).url).searchParams
 expect(params.get('code_challenge_method')).toBe('S256')
 const callback=()=>api.get(base+url+'/callback').query({state:params.get('state'),code:randomUUID()}).set('Cookie',start.headers['set-cookie'][0].split(';')[0])
 const res=await callback().expect(303)
 await callback().expect(401)
 return res.headers.location
 }
 expect(await runFlow('login')).toBe(origin+'/login?oauth=failed')
 expect(await runFlow('link')).toBe(origin+'/settings')
 expect(await runFlow('login')).toBe(origin+'/')
 await send(r2,'delete','/me/identities/'+provider,{currentPassword}).expect(200)
 }
 }finally{vi.unstubAllGlobals();vi.unstubAllEnvs()}
})