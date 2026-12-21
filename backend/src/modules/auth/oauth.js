import { randomBytes, createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import db from '../../lib/prisma.js'
import redis from '../../lib/redis.js'
import { live, denied } from '../../middlewares/auth.middleware.js'
import { verifyGoogle, googleProfile } from './google.js'
import { quota } from '../../middlewares/rateLimit.middleware.js'
import { registerGoogle, identityLogin, checkOrigin, origin } from './auth.service.js'
import AppError from '../../utils/AppError.js'
const providers = {
  google: [
    'https://accounts.google.com/o/oauth2/v2/auth',
    'https://oauth2.googleapis.com/token',
    'https://openidconnect.googleapis.com/v1/userinfo',
    'openid email profile',
  ],
  github: [
    'https://github.com/login/oauth/authorize',
    'https://github.com/login/oauth/access_token',
    'https://api.github.com/user',
    'read:user',
  ],
}
const random = () => randomBytes(32).toString('base64url')
const hash = (s) => createHash('sha256').update(s).digest('base64url')
const cookie = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/api/v1/auth/oauth',
}
const load = async (url, options) => {
  const r = await fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: { Accept: 'application/json', ...options.headers },
  })
  if (!r.ok) throw denied()
  return r.json()
}
export async function oauth({ req, res, n, viewer: userId, data, query }) {
  const { provider } = req.params
  if (!Object.hasOwn(providers, provider)) throw denied()
  const link = data.intent === 'link' || n === 114
  if (n === 112) checkOrigin(req)
  if (link) {
    const user = userId && (await db.user.findUnique({ where: { id: userId } }))
    if (
      !user?.password ||
      !user.isEmailVerified ||
      !data.currentPassword ||
      !(await bcrypt.compare(data.currentPassword, user.password))
    )
      throw denied()
    // Only verified password accounts can link. A verified password remains on unlink.
    if (n === 114) {
      await db.identity.deleteMany({ where: { userId, provider } })
      return { ok: true }
    }
  }
  const [authorize, token, profile, scope] = providers[provider]
  const client_id = process.env[provider.toUpperCase() + '_CLIENT_ID'],
    client_secret = process.env[provider.toUpperCase() + '_CLIENT_SECRET']
  const api = process.env.API_PUBLIC_URL
  if (
    !client_id ||
    !client_secret ||
    !api ||
    !origin ||
    new URL(api).origin !== api ||
    (process.env.NODE_ENV === 'production' && !api.startsWith('https://'))
  )
    throw new AppError('Provider unavailable', 503)
  const redirect_uri = api + '/api/v1/auth/oauth/' + provider + '/callback'
  if (n === 112) {
    const state = random(),
      browser = random(),
      verifier = random(),
      nonce = provider === 'google' ? random() : undefined
    await redis.set(
      'oauth:' + hash(state),
      JSON.stringify({
        browser: hash(browser),
        provider,
        verifier,
        nonce,
        allowRegistration: provider === 'google' && !link && data.acceptTermsAndAge === true,
        ...(link ? { userId, sid: req.user.sid, epoch: req.user.epoch } : {}),
      }),
      { EX: 300, NX: true },
    )
    res.cookie('oauthBrowser', browser, { ...cookie, maxAge: 300000 })
    return {
      url:
        authorize +
        '?' +
        new URLSearchParams({
          client_id,
          redirect_uri,
          response_type: 'code',
          scope,
          ...(nonce ? { nonce } : {}),
          state,
          code_challenge: hash(verifier),
          code_challenge_method: 'S256',
        }),
    }
  }
  const flow = JSON.parse((await redis.getDel('oauth:' + hash(query.state))) || 'null')
  res.clearCookie('oauthBrowser', cookie)
  if (!flow || flow.browser !== hash(req.cookies.oauthBrowser || '') || flow.provider !== provider)
    throw denied()
  try {
    const credential = await load(token, {
      method: 'POST',
      body: new URLSearchParams({
        client_id,
        client_secret,
        code: query.code,
        redirect_uri,
        grant_type: 'authorization_code',
        code_verifier: flow.verifier,
      }),
    })
    if (!credential.access_token) throw denied()
    const info =
      provider === 'google'
        ? await verifyGoogle(credential.id_token, client_id, flow.nonce)
        : await load(profile, { headers: { Authorization: 'Bearer ' + credential.access_token } })
    const subject = provider === 'google' ? info.sub : info.id
    if (!subject || !/^\d{1,64}$/.test(String(subject))) throw denied()
    const key = { provider, subject: String(subject) }
    if (flow.userId) {
      await db.$transaction(
        async (tx) => {
          if (
            !(await tx.session.count({
              where: {
                ...live(),
                id: flow.sid,
                userId: flow.userId,
                epoch: flow.epoch,
                user: { status: 'ACTIVE', epoch: flow.epoch },
              },
            }))
          )
            throw denied()
          await tx.identity.create({ data: { ...key, userId: flow.userId } })
        },
        { isolationLevel: 'Serializable' },
      )
    } else if (
      provider === 'google' &&
      !(await db.identity.findUnique({ where: { provider_subject: key } }))
    ) {
      const profile = googleProfile(info)
      if (
        await db.user.findFirst({
          where: { email: { equals: profile.email, mode: 'insensitive' } },
          select: { id: true },
        })
      ) {
        res.redirect(303, origin + '/login?oauth=link')
        return
      }
      if (!flow.allowRegistration) throw denied()
      await quota(req, res, 'google-registration', req.ip, 10)
      await quota(req, res, 'email', profile.email, 10)
      const active = await registerGoogle(req, res, profile)
      res.redirect(303, origin + (active ? '/' : '/verify'))
      return
    } else {
      if (
        provider === 'google' &&
        (await db.identity.count({ where: { ...key, user: { status: 'PENDING_EMAIL' } } }))
      ) {
        res.redirect(303, origin + '/verify')
        return
      }
      await identityLogin(req, res, provider, key.subject)
    }
    res.redirect(303, origin + (flow.userId ? '/settings' : '/'))
  } catch {
    res.redirect(303, origin + '/login?oauth=failed')
  }
}
