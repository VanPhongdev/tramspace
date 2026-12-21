import { randomUUID, randomInt, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import db from '../../lib/prisma.js'
import AppError from '../../utils/AppError.js'
import { mac, signAccessToken, refreshGrant, verifyGrant } from '../../utils/jwt.js'
import { denied, live } from '../../middlewares/auth.middleware.js'
import { enqueue, seal } from '../../outbox.js'

const lookup = (email) => ({ email: { equals: email, mode: 'insensitive' } })
const cookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/',
}
export const origin =
  process.env.CLIENT_URL || (process.env.NODE_ENV === 'production' ? null : 'http://localhost:5173')
function csrfValue(req, nonce) {
  return mac('csrf:' + nonce + ':' + (req.cookies.refreshToken || ''))
}
export function csrf(req, res) {
  const nonce = req.cookies.preSession || randomUUID()
  res.cookie('preSession', nonce, cookie)
  return {
    csrfToken: csrfValue(req, nonce),
    providers: ['google', 'github'].filter(
      (p) =>
        process.env.API_PUBLIC_URL &&
        process.env[p.toUpperCase() + '_CLIENT_ID'] &&
        process.env[p.toUpperCase() + '_CLIENT_SECRET'],
    ),
  }
}
export function checkOrigin(req) {
  if (
    !origin ||
    req.get('Origin') !== origin ||
    !req.cookies.preSession ||
    req.get('X-CSRF-Token') !== csrfValue(req, req.cookies.preSession)
  )
    throw new AppError('Phiên trình duyệt không hợp lệ', 403)
}
async function lock(tx, id) {
  await tx.$queryRaw`SELECT id FROM users WHERE id=${id}::uuid FOR UPDATE`
  return tx.user.findUniqueOrThrow({ where: { id } })
}
async function issue(tx, user, purpose) {
  const id = randomUUID(),
    reset = purpose === 'RESET'
  const secret = reset ? randomBytes(32).toString('base64url') : String(randomInt(100000, 1000000))
  await tx.challenge.updateMany({
    where: { userId: user.id, purpose, usedAt: null },
    data: { usedAt: new Date() },
  })
  await tx.challenge.create({
    data: {
      id,
      userId: user.id,
      purpose,
      digest: mac(id + ':' + secret),
      expiresAt: new Date(Date.now() + (reset ? 15 : 10) * 60000),
    },
  })
  await enqueue(tx, 'mail', id, { id, box: seal(reset ? id + '.' + secret : secret) })
  return id
}
export async function register({ email, password, displayName, gender, dateOfBirth, username }) {
  const hash = await bcrypt.hash(password, 12)
  return db.$transaction(async (tx) => {
    // A registration receipt never confirms a registered address. Never
    // mutate an existing account or invalidate its outstanding challenge here.
    if (await tx.user.findFirst({ where: lookup(email), select: { id: true } }))
      return { id: randomUUID(), status: 'PENDING_EMAIL', challengeId: randomUUID() }
    const user = await tx.user.create({
      data: { email, password: hash, displayName, gender, dateOfBirth, username, status: 'PENDING_EMAIL' },
    })
    return { id: user.id, status: user.status, challengeId: await issue(tx, user, 'VERIFY') }
  })
}
export async function requestCode(email, purpose) {
  return db.$transaction(async (tx) => {
    const row = await tx.user.findFirst({ where: lookup(email) })
    const user = row && (await lock(tx, row.id))
    const ok = user && (user.status === 'PENDING_EMAIL' || (purpose === 'RESET' && user.status === 'ACTIVE'))
    return { challengeId: ok ? await issue(tx, user, purpose) : randomUUID() }
  })
}
export async function confirm({ code, challengeId, token, newPassword }) {
  const [id, secret] = token ? token.split('.') : [challengeId, code]
  const purpose = token ? 'RESET' : 'VERIFY'
  const hash = token ? await bcrypt.hash(newPassword, 12) : undefined
  const result = await db.$transaction(async (tx) => {
    const row = await tx.challenge.findUnique({ where: { id } })
    if (!row) return
    const user = await lock(tx, row.userId)
    const current = await tx.challenge.findUnique({ where: { id } })
    if (
      !['ACTIVE', 'PENDING_EMAIL'].includes(user.status) ||
      current.purpose !== purpose ||
      current.usedAt ||
      current.attempts >= 5 ||
      current.expiresAt <= new Date()
    )
      return
    if (mac(id + ':' + secret) !== current.digest) {
      await tx.challenge.update({ where: { id }, data: { attempts: { increment: 1 } } })
      return
    }
    await tx.challenge.update({ where: { id }, data: { usedAt: new Date() } })
    return tx.user.update({
      where: { id: user.id },
      data: token ? { password: hash } : { status: 'ACTIVE', isEmailVerified: true },
      select: { status: true },
    })
  })
  if (!result) throw new AppError('Mã không hợp lệ hoặc hết hạn', 422)
  return result
}
function grant(res, s, token) {
  res.cookie('refreshToken', token, {
    ...cookie,
    ...(s.remember ? { maxAge: Math.max(1, s.expiresAt - Date.now()) } : {}),
  })
  return { accessToken: signAccessToken(s.userId, s.id, s.epoch), sessionId: s.id }
}
export async function login(req, res, { email, password, remember = false }) {
  checkOrigin(req)
  const row = await db.user.findFirst({ where: lookup(email) })
  if (!row?.password || !(await bcrypt.compare(password, row.password))) throw denied()
  const result = await db.$transaction(async (tx) => {
    const u = await lock(tx, row.id)
    if (u.status !== 'ACTIVE' || !u.isEmailVerified || u.password !== row.password) throw denied()
    return createSession(tx, u, req, remember)
  })
  return { ...grant(res, result.s, result.token), user: result.user }
}
export async function registerGoogle(req, res, { email, subject, verified, name }) {
  const result = await db.$transaction(
    async (tx) => {
      if (await tx.user.findFirst({ where: lookup(email), select: { id: true } }))
        throw new AppError('Account exists', 409)
      const user = await tx.user.create({
        data: {
          email,
          displayName: name,
          status: verified ? 'ACTIVE' : 'PENDING_EMAIL',
          isEmailVerified: verified,
          identities: { create: { provider: 'google', subject } },
        },
      })
      if (!verified) return null
      return createSession(tx, user, req, false)
    },
    { isolationLevel: 'Serializable' },
  )
  if (!result) return false
  grant(res, result.s, result.token)
  return true
}
export async function identityLogin(req, res, provider, subject) {
  const result = await db.$transaction(async (tx) => {
    const identity = await tx.identity.findUnique({ where: { provider_subject: { provider, subject } } })
    if (!identity) throw denied()
    const u = await lock(tx, identity.userId)
    if (
      u.status !== 'ACTIVE' ||
      !u.isEmailVerified ||
      !(await tx.identity.count({ where: { id: identity.id } }))
    )
      throw denied()
    return createSession(tx, u, req, false)
  })
  grant(res, result.s, result.token)
}
async function createSession(tx, u, req, remember) {
  const data = {
    id: randomUUID(),
    userId: u.id,
    epoch: u.epoch,
    generation: 0,
    device: (req.get('User-Agent') || 'Web').slice(0, 120),
    remember,
    expiresAt: new Date(Date.now() + (remember ? 720 : 12) * 3600000),
  }
  const token = refreshGrant(data)
  await tx.session.create({ data: { ...data, digest: mac(token) } })
  return { s: data, token, user: { id: u.id, email: u.email, displayName: u.displayName } }
}
export async function rotate(req, res, logout = false) {
  checkOrigin(req)
  const raw = req.cookies.refreshToken
  let claim
  try {
    claim = verifyGrant(raw)
  } catch {
    throw denied()
  }
  const result = await db.$transaction(async (tx) => {
    const id = claim.sid
    await tx.$queryRaw`SELECT id FROM "Session" WHERE id=${id}::uuid FOR UPDATE`
    const s = await tx.session.findFirst({
      where: { id, ...live() },
      include: { user: { select: { epoch: true, status: true } } },
    })
    if (!s || s.user.status !== 'ACTIVE' || s.epoch !== s.user.epoch) return
    if (s.digest !== mac(raw) || logout) {
      await tx.session.update({ where: { id }, data: { revokedAt: new Date() } })
      return logout && s.digest === mac(raw) ? { logout: true } : null
    }
    const generation = s.generation + 1
    const token = refreshGrant({ ...s, generation })
    await tx.session.update({
      where: { id },
      data: { generation, digest: mac(token), lastActiveAt: new Date() },
    })
    return { s, token }
  })
  if (!result) throw denied()
  if (logout) {
    res.clearCookie('refreshToken', cookie)
    return { success: true }
  }
  return grant(res, result.s, result.token)
}
export async function revoke(req, res, id) {
  const { userId, sid } = req.user
  await db.session.updateMany({ where: { userId, id, revokedAt: null }, data: { revokedAt: new Date() } })
  if (!id || id === sid) res.clearCookie('refreshToken', cookie)
  return { success: true }
}

export async function changePassword(id, { currentPassword, newPassword }) {
  const user = await db.user.findUniqueOrThrow({ where: { id } })
  if (!user.password || !(await bcrypt.compare(currentPassword, user.password))) throw denied()
  const password = await bcrypt.hash(newPassword, 12)
  await db.user.update({ where: { id, password: user.password, status: 'ACTIVE' }, data: { password } })
  return { ok: true }
}
