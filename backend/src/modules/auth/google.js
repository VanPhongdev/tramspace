import { createRemoteJWKSet, jwtVerify } from 'jose'
import { z } from 'zod'
import { denied } from '../../middlewares/auth.middleware.js'
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), {
  timeoutDuration: 8000,
})
export async function verifyGoogle(token, audience, nonce, key = keys) {
  const { payload: p } = await jwtVerify(token, key, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience,
    algorithms: ['RS256'],
    requiredClaims: ['exp', 'iat', 'sub', 'nonce'],
    maxTokenAge: '5m',
    clockTolerance: 5,
  })
  if (
    !nonce ||
    p.nonce !== nonce ||
    (p.azp !== undefined && p.azp !== audience) ||
    p.aud !== audience ||
    typeof p.sub !== 'string' ||
    !/^\d{1,64}$/.test(p.sub)
  )
    throw denied()
  return p
}
export function googleProfile(p) {
  const email = z.email().max(255).toLowerCase().parse(p.email)
  const managed = email.endsWith('@gmail.com') || (typeof p.hd === 'string' && p.hd.trim().length > 0)
  return {
    email,
    subject: p.sub,
    name:
      (typeof p.name === 'string'
        ? Array.from(
            p.name
              .normalize()
              .replace(/[\p{Cc}\p{Cf}]/gu, '')
              .trim(),
          )
            .slice(0, 50)
            .join('')
        : '') || 'Thành viên',
    verified: p.email_verified === true && managed,
  }
}
