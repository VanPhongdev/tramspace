import { test, expect, afterAll, vi } from 'vitest'
import { randomUUID, createHash } from 'node:crypto'
import request from 'supertest'
import { generateKeyPair, SignJWT } from 'jose'
import { assertTestTargets } from './targets.js'
assertTestTargets(process.env)
const origin = 'http://localhost:5173'
Object.assign(process.env, {
  CLIENT_URL: origin,
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
  TEST_LIMIT_NAMESPACE: randomUUID(),
})
const { default: app } = await import('../src/app.js')
const { default: db } = await import('../src/lib/prisma.js')
const { default: redis } = await import('../src/lib/redis.js')
const { googleProfile, verifyGoogle } = await import('../src/modules/auth/google.js')
const { identityLogin, registerGoogle } = await import('../src/modules/auth/auth.service.js')
afterAll(async () => {
  await redis.quit()
  await db.$disconnect()
})
const api = request(app),
  base = '/api/v1/auth/',
  path = 'oauth/google/start'
const profile = () => ({
  subject: String(Date.now()) + String(Math.floor(Math.random() * 100000)),
  email: randomUUID() + '@example.invalid',
  verified: true,
  name: 'Test User',
})
test('claims: issuer, audience, expiry, nonce and signature', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const token = await new SignJWT({ nonce: 'expected' })
    .setSubject('123')
    .setProtectedHeader({ alg: 'RS256' })
    .setAudience('app')
    .setIssuer('accounts.google.com')
    .setIssuedAt()
    .setExpirationTime('1m')
    .sign(privateKey)
  expect((await verifyGoogle(token, 'app', 'expected', publicKey)).sub).toBe('123')
  for (const args of [
    [token, 'wrong', 'expected'],
    [token, 'app', 'other'],
    ['broken', 'app', 'expected'],
  ])
    await expect(verifyGoogle(...args, publicKey)).rejects.toThrow()
  for (const [iss, exp] of [
    ['https://example.invalid', '1m'],
    ['accounts.google.com', '-1m'],
  ]) {
    const invalid = await new SignJWT({ nonce: 'expected' })
      .setSubject('123')
      .setProtectedHeader({ alg: 'RS256' })
      .setAudience('app')
      .setIssuer(iss)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(privateKey)
    await expect(verifyGoogle(invalid, 'app', 'expected', publicKey)).rejects.toThrow()
  }
  const other = await generateKeyPair('RS256')
  await expect(verifyGoogle(token, 'app', 'expected', other.publicKey)).rejects.toThrow()
  expect(googleProfile({ email: 'x@gmail.com', email_verified: false }).verified).toBe(false)
  expect(googleProfile({ email: 'x@example.org', email_verified: true }).verified).toBe(false)
  expect(googleProfile({ email: 'x@gmail.com', email_verified: true }).verified).toBe(true)
})
test('single use Google callback creates a session without a password or fabricated profile fields', async () => {
  const p = profile()
  const keys = await generateKeyPair('RS256')
  const google = await import('../src/modules/auth/google.js')
  vi.spyOn(google, 'verifyGoogle').mockImplementation((token, aud, nonce) =>
    verifyGoogle(token, aud, nonce, keys.publicKey),
  )
  vi.stubEnv('GOOGLE_CLIENT_ID', 'app')
  vi.stubEnv('GOOGLE_CLIENT_SECRET', randomUUID())
  vi.stubEnv('API_PUBLIC_URL', 'http://localhost:3000')
  let nonce
  vi.stubGlobal('fetch', async () =>
    Response.json({
      access_token: randomUUID(),
      id_token: await new SignJWT({
        nonce,
        email: p.email,
        name: p.name,
        hd: 'example.invalid',
        email_verified: true,
      })
        .setSubject(p.subject)
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuer('accounts.google.com')
        .setAudience('app')
        .setIssuedAt()
        .setExpirationTime('2m')
        .sign(keys.privateKey),
    }),
  )
  try {
    const pre = await api.get(base + 'csrf')
    const send = (data, url = path) =>
      api
        .post(base + url)
        .set('Origin', origin)
        .set('Cookie', pre.headers['set-cookie'][0].split(';')[0])
        .set('X-CSRF-Token', pre.body.data.csrfToken)
        .send(data)
    for (const patch of [{ acceptTermsAndAge: false }, { email: p.email }, { role: 'ADMIN' }])
      await send({ intent: 'login', ...patch }).expect(400)
    async function start(consent = true, expired = false) {
      const start = await send({ intent: 'login', acceptTermsAndAge: consent || undefined }).expect(200)
      const params = new URL(start.body.data.url).searchParams
      nonce = params.get('nonce')
      const state = params.get('state')
      if (expired) await redis.expire('oauth:' + createHash('sha256').update(state).digest('base64url'), 0)
      return () =>
        api
          .get(base + 'oauth/google/callback')
          .query({ state, code: randomUUID() })
          .set('Cookie', start.headers['set-cookie'][0].split(';')[0])
    }
    await (await start(true, true))().expect(401)
    await (
      await start(false)
    )()
      .expect(303)
      .expect('Location', origin + '/login?oauth=failed')
    const callback = await start()
    const response = await callback()
      .expect(303)
      .expect('Location', origin + '/')
    await callback().expect(401)
    await (
      await start()
    )()
      .expect(303)
      .expect('Location', origin + '/')
    const user = await db.user.findUnique({ where: { email: p.email }, include: { identities: true } })
    expect(user.password).toBeNull()
    expect(user.identities).toHaveLength(1)
    await send({ email: p.email, password: randomUUID() }, 'login').expect(401)
    expect(user.dateOfBirth).toBeNull()
    expect(user.gender).toBeNull()
    expect(user.displayName).toBe(p.name)
    const session = response.headers['set-cookie'].find((x) => x.startsWith('refreshToken=')).split(';')[0]
    const csrf = await api.get(base + 'csrf').set('Cookie', session)
    const refreshed = await api
      .post(base + 'refresh')
      .set('Origin', origin)
      .set('Cookie', [session, csrf.headers['set-cookie'][0].split(';')[0]])
      .set('X-CSRF-Token', csrf.body.data.csrfToken)
      .expect(200)
    const auth = 'Bearer ' + refreshed.body.data.accessToken
    await api
      .delete('/api/v1/me/identities/google')
      .set('Authorization', auth)
      .send({ currentPassword: randomUUID() })
      .expect(401)
    await api.delete('/api/v1/sessions/current').set('Authorization', auth).expect(200)
    await db.user.update({ where: { id: user.id }, data: { status: 'LOCKED' } })
    await expect(identityLogin({}, {}, 'google', p.subject)).rejects.toThrow()
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})
test('racing tickets and duplicate subjects roll back, untrusted email needs OTP', async () => {
  const p = { ...profile(), verified: false }
  const create = (x) => registerGoogle({}, {}, x)
  const results = await Promise.allSettled([create(p), create(p)])
  expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
  expect((await db.user.findUnique({ where: { email: p.email } })).status).toBe('PENDING_EMAIL')
  await expect(create({ ...p, subject: profile().subject })).rejects.toThrow()
  const other = { ...p, email: profile().email }
  await expect(create(other)).rejects.toThrow()
  expect(await db.user.count({ where: { email: other.email } })).toBe(0)
  await expect(identityLogin({}, {}, 'google', p.subject)).rejects.toThrow()
})
