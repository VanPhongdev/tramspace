import { randomBytes, randomUUID, createCipheriv, createDecipheriv, createHash } from 'node:crypto'
import nodemailer from 'nodemailer'
import db from './lib/prisma.js'

const key = () =>
  createHash('sha256')
    .update('mail:' + process.env.JWT_REFRESH_SECRET)
    .digest()
export function seal(value) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([cipher.update(value), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
}
function open(box) {
  const b = Buffer.from(box, 'base64')
  const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString()
}
export function enqueue(tx, topic, id, payload) {
  const uniqueKey = topic + ':' + id
  return tx.outbox.upsert({ where: { uniqueKey }, create: { uniqueKey, topic, payload }, update: {} })
}
export async function deliver(event, transport) {
  const { id, topic, payload, version } = event
  if (version !== 1) throw Error('event_version')
  if (await db.inbox.findUnique({ where: { eventId: id } })) return
  if (topic === 'mail') {
    const c = await db.challenge.findUnique({ where: { id: payload.id }, include: { user: true } })
    if (c && !c.usedAt && c.expiresAt > new Date() && ['PENDING_EMAIL', 'ACTIVE'].includes(c.user.status)) {
      if (!transport && !process.env.SMTP_URL) throw Error('mail_unavailable')
      const reset = c.purpose === 'RESET'
      const secret = open(payload.box)
      await (transport || nodemailer.createTransport(process.env.SMTP_URL)).sendMail({
        from: process.env.MAIL_FROM || 'TramSpace <noreply@example.invalid>',
        to: c.user.email,
        messageId: '<' + id + '@tramspace.local>',
        subject: reset ? 'Đặt lại mật khẩu' : 'Xác minh email',
        text:
          (reset ? 'Mã đặt lại mật khẩu (15 phút)' : 'Mã xác minh (10 phút) ' + c.id) +
          '\n' +
          secret +
          (reset ? '\n' + new URL('/reset#' + secret, process.env.CLIENT_URL).href : ''),
      })
    }
  } else if (topic === 'asset.cleanup') {
    const { cleanup } = await import('./modules/upload/assets.js')
    await cleanup(payload.id)
  } else if (
    [
      'comment.created',
      'friend.requested',
      'friend.accepted',
      'reaction.created',
      'follow.created',
      'share.created',
    ].includes(topic)
  ) {
    const { consume } = await import('./modules/notifications.js')
    await consume(event)
  } else if (topic !== 'post.created') throw Error('topic')
  // Durable handoff. Notification consumers are separate from this inbox.
  await db.inbox.upsert({ where: { eventId: id }, create: { eventId: id, topic }, update: {} })
}
export async function dispatch(send = deliver) {
  const now = new Date(),
    lease = randomUUID()
  const filter = { state: { in: ['WAITING', 'RUNNING'] }, availableAt: { lte: now } }
  const event = await db.outbox.findFirst({ where: filter, orderBy: { availableAt: 'asc' } })
  if (!event) return false
  const where = { id: event.id, lease }
  const claim = await db.outbox.updateMany({
    where: { ...filter, id: event.id },
    data: { lease, state: 'RUNNING', availableAt: new Date(+now + 120000) },
  })
  if (!claim.count) return true
  try {
    await send(event)
    await db.outbox.updateMany({
      where,
      data: { state: 'DONE', lease: null, ...(event.topic === 'mail' ? { payload: {} } : {}) },
    })
  } catch {
    const attempts = event.attempts + 1
    await db.outbox.updateMany({
      where,
      data: {
        lease: null,
        state: attempts >= 8 ? 'DEAD' : 'WAITING',
        attempts,
        availableAt: new Date(Date.now() + 1000 * 2 ** attempts),
      },
    })
  }
  return true
}
