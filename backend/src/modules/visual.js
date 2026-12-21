import { mediaFolder, clipPurpose } from './upload/folders.js'
import { randomUUID } from 'node:crypto'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { v2 as cloud } from 'cloudinary'
import db from '../lib/prisma.js'
import { windowed } from '../pagination.js'
import { memberScope, acceptedBy, actorFields, postScope, atomic, missing } from '../policies/content.js'
import { tags, includeFor, buildPostResponse, readPostPage } from './posts/posts.service.js'
import { attach, detach } from './upload/assets.js'
import AppError from '../utils/AppError.js'

const options = { resource_type: 'video', type: 'authenticated' }
const invalid = () => new AppError('Invalid media', 422)
const unavailable = () => new AppError('Media unavailable', 503)
const status = { id: true, state: true, mime: true }
const stories = (u) => ({
  expiresAt: { gt: new Date() },
  owner: memberScope(u),
  OR: [{ ownerId: u }, { audience: 'PUBLIC' }, { audience: 'FRIENDS', owner: acceptedBy(u) }],
})
const include = { owner: { select: actorFields } }
const orderBy = [{ createdAt: 'desc' }, { id: 'desc' }]

export async function complete(row, info) {
  if (
    !row ||
    row.state !== 'PROCESSING' ||
    info.public_id !== row.ref ||
    info.type !== 'authenticated' ||
    info.resource_type !== 'video'
  )
    throw invalid()
  const { duration, width, height, format, video, bytes } = info
  const valid =
    bytes === row.size &&
    Number.isFinite(duration) &&
    duration > 0 &&
    duration <= 300 &&
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    Math.min(width, height) > 0 &&
    Math.min(width, height) <= 1080 &&
    Math.max(width, height) <= 1920 &&
    (row.mime === 'video/mp4'
      ? format === 'mp4' && video?.codec === 'h264'
      : format === 'webm' && video?.codec === 'vp9')
  return db.clip.updateMany({
    where: { id: row.id, state: 'PROCESSING', ref: row.ref },
    data: valid ? { state: 'READY', duration, width, height } : { state: 'FAILED' },
  })
}
async function callback(req) {
  const ts = req.get('X-Cld-Timestamp'),
    sig = req.get('X-Cld-Signature')
  if (
    !req.raw ||
    !sig ||
    !/^\d{10}$/.test(ts) ||
    Math.abs(Date.now() / 1000 - Number(ts)) > 300 ||
    !cloud.config().api_secret ||
    !cloud.utils.verifyNotificationSignature(req.raw, ts, sig, 300)
  )
    throw new AppError('Unauthorized', 401)
  const ref = req.body?.public_id
  if (typeof ref !== 'string' || !ref.startsWith('tramspace/video/')) throw invalid()
  const row = await db.clip.findUnique({ where: { ref } })
  if (row?.state === 'PROCESSING') await complete(row, req.body)
  return { ok: true }
}
async function upload(req, row) {
  if (
    row.state !== 'RESERVED' ||
    Number(req.get('content-length')) !== row.size ||
    req.get('content-type') !== row.mime
  )
    throw invalid()
  if (!cloud.config().api_secret) throw unavailable()
  const claim = await db.clip.updateMany({
    where: { id: row.id, state: 'RESERVED' },
    data: { state: 'PROCESSING' },
  })
  if (!claim.count) throw invalid()
  let head = Buffer.alloc(0),
    size = 0
  const check = new Transform({
    transform(chunk, encoding, done) {
      size += chunk.length
      if (size > row.size) return done(invalid())
      if (head.length < 12) {
        head = Buffer.concat([head, chunk])
        if (head.length < 12) return done()
        if (
          row.mime === 'video/mp4'
            ? head.toString('ascii', 4, 8) !== 'ftyp'
            : head.readUInt32BE(0) !== 0x1a45dfa3
        )
          return done(invalid())
        return done(null, head)
      }
      done(null, chunk)
    },
  })
  try {
    const url = process.env.API_PUBLIC_URL
    const uploadOptions = {
      ...options,
      public_id: row.ref,
      asset_folder: mediaFolder(clipPurpose(row.ref), 'video'),
      overwrite: false,
      chunk_size: 6000000,
      ...(url?.startsWith('https://') ? { notification_url: url + '/api/v1/integrations/media/events' } : {}),
    }
    let sink
    const result = new Promise((resolve, reject) => {
      sink = cloud.uploader.upload_chunked_stream(uploadOptions, (err, info) =>
        err ? reject(unavailable()) : info.done !== false && resolve(info),
      )
    })
    req.pipe(check)
    const [info] = await Promise.all([result, pipeline(check, sink)])
    if (size !== row.size) throw invalid()
    if (info.video) await complete({ ...row, state: 'PROCESSING' }, info)
    return db.clip.findUnique({ where: { id: row.id }, select: status })
  } catch (error) {
    await db.clip.updateMany({ where: { id: row.id, state: 'PROCESSING' }, data: { state: 'FAILED' } })
    throw error instanceof AppError ? error : unavailable()
  }
}
async function stream(req, res, id, u) {
  const scope = () => ({ id, state: 'READY', OR: [{ story: stories(u) }, { post: postScope(u) }] })
  const row = await db.clip.findFirst({ where: scope() })
  if (!row) throw missing()
  const url = cloud.url(row.ref, { ...options, secure: true, sign_url: true, format: row.mime.split('/')[1] })
  const headers = {}
  if (req.get('range')) {
    const ranges = req.range(row.size)
    if (!Array.isArray(ranges) || ranges.length !== 1 || ranges.type !== 'bytes')
      throw new AppError('Range', 416)
    headers.Range = 'bytes=' + ranges[0].start + '-' + ranges[0].end
  }
  const cancel = new AbortController()
  res.once('close', () => cancel.abort())
  if (res.destroyed) return
  const remote = await fetch(url, {
    headers,
    signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(180000)]),
  })
  if (!remote.ok || !remote.body) throw unavailable()
  const allowed = () => db.clip.count({ where: { ...scope(), ref: row.ref } })
  if (!(await allowed())) {
    cancel.abort()
    throw missing()
  }
  // Stop forwarding buffered segments after revocation. Already delivered bytes cannot be recalled.
  async function* guarded() {
    let checked = 0,
      bytes = 0
    for await (const chunk of Readable.fromWeb(remote.body)) {
      if (!checked || bytes >= 262144 || Date.now() - checked >= 250) {
        if (!(await allowed())) throw missing()
        checked = Date.now()
        bytes = 0
      }
      bytes += chunk.length
      yield chunk
    }
  }
  res
    .status(remote.status)
    .type(row.mime)
    .set({ 'Accept-Ranges': 'bytes', 'Cross-Origin-Resource-Policy': 'same-site' })
  for (const h of ['content-length', 'content-range'])
    if (remote.headers.get(h)) res.set(h, remote.headers.get(h))
  try {
    await pipeline(guarded(), res)
  } catch (error) {
    if (res.destroyed) return
    if (!req.aborted && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw error
  }
}
async function removeStory(tx, row) {
  await tx.story.delete({ where: { id: row.id } })
  if (row.assetId) await detach(tx, row.assetId)
  if (row.clipId) await tx.clip.update({ where: { id: row.clipId }, data: { state: 'DELETING' } })
}
export async function sweepMedia() {
  for (const row of await db.story.findMany({ where: { expiresAt: { lte: new Date() } }, take: 40 }))
    await atomic((tx) => removeStory(tx, row))
  const stale = new Date(Date.now() - 86400000)
  await db.clip.updateMany({
    where: {
      OR: [{ post: { isDeleted: true } }, { createdAt: { lt: stale }, postId: null, story: null }],
      state: { in: ['READY', 'FAILED', 'PROCESSING', 'RESERVED'] },
    },
    data: { state: 'DELETING' },
  })
  for (const clip of await db.clip.findMany({ where: { state: 'DELETING' }, take: 10 })) {
    const result = await cloud.uploader.destroy(clip.ref, { ...options, invalidate: true })
    if (['ok', 'not found'].includes(result.result))
      await db.clip.update({ where: { id: clip.id }, data: { state: 'DELETED' } })
  }
}
const videoRef = (purpose) => 'tramspace/video/' + (purpose ? purpose + '/' : '') + randomUUID()
export async function visual({ n, id, viewer: u, req, res, data: d, take }) {
  if (n === 83) {
    d.clipId = d.clipId || d.assetId
    d.caption = d.caption ?? d.text ?? ''
  }
  if (n === 82) return callback(req)
  if (n === 132) return stream(req, res, id, u)
  if (n === 130)
    return db.clip.create({
      data: { size: d.size, mime: d.mime, ownerId: u, state: 'RESERVED', ref: videoRef(d.purpose) },
      select: status,
    })
  if ([80, 81, 131].includes(n)) {
    const row = await db.clip.findFirst({ where: { id, ownerId: u } })
    if (!row) {
      if (n === 80) {
        const image = await db.asset.findFirst({ where: { id, ownerId: u }, select: status })
        if (image) return image
      }
      throw missing()
    }
    if (n === 131) return upload(req, row)
    if (n === 81) {
      if (row.state !== 'FAILED') throw invalid()
      return db.clip.create({
        data: {
          mime: row.mime,
          size: row.size,
          ownerId: u,
          state: 'RESERVED',
          ref: videoRef(clipPurpose(row.ref)),
        },
        select: status,
      })
    }
    return { id, state: row.state, mime: row.mime }
  }
  return atomic(async (tx) => {
    if (n === 77) return tx.story.findMany(windowed({ where: stories(u), orderBy, take, include }))
    if (n === 78 || n === 79) {
      const row = await tx.story.findFirst({ where: { ...stories(u), id }, include })
      if (!row || (n === 79 && row.ownerId !== u)) throw missing()
      if (n === 78) return row
      await removeStory(tx, row)
      return { ok: true }
    }
    if (n === 84)
      return readPostPage(
        tx,
        u,
        windowed({
          where: { ...postScope(u), reel: { state: 'READY' } },
          orderBy,
          take,
        }),
      )
    if (
      d.clipId &&
      !(await tx.clip.count({
        where: {
          id: d.clipId,
          NOT: { ref: { startsWith: 'tramspace/video/' + (n === 76 ? 'REEL' : 'STORY') + '/' } },
          ownerId: u,
          postId: null,
          story: null,
          state: 'READY',
          duration: { lte: n === 76 ? 30 : 90 },
        },
      }))
    )
      throw invalid()
    if (n === 134) {
      const post = await tx.post.findFirst({
        where: { ...postScope(u), id, userId: u, reel: { state: 'READY' } },
        select: { version: true, reel: { select: { id: true } } },
      })
      if (!post) throw missing()
      if (post.version !== d.version) throw new AppError('Version conflict', 409)
      await tx.clip.update({ where: { id: post.reel.id }, data: { postId: null, state: 'DELETING' } })
      return buildPostResponse(
        await tx.post.update({
          where: { id },
          data: { version: { increment: 1 }, reel: { connect: { id: d.clipId } } },
          include: includeFor(u),
        }),
      )
    }
    if (n === 76) {
      if (d.assetId) await attach(tx, u, d.assetId, 'STORY')
      return tx.story.create({
        data: { ...d, ownerId: u, expiresAt: new Date(Date.now() + 86400000) },
        include,
      })
    }
    const post = await tx.post.create({
      data: {
        userId: u,
        visibility: d.audience,
        content: d.caption,
        tags: tags(d.caption),
        reel: { connect: { id: d.clipId } },
      },
      include: includeFor(u),
    })
    await tx.user.update({ where: { id: u }, data: { postsCount: { increment: 1 } } })
    return buildPostResponse(post)
  })
}
