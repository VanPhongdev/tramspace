import 'dotenv/config'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { v2 as cloud } from 'cloudinary'
import db from '../src/lib/prisma.js'
import { mediaFolder } from '../src/modules/upload/folders.js'
import { attach, content, path, provider } from '../src/modules/upload/assets.js'

const image = { resource_type: 'image', type: 'authenticated' }
function requireMatch(ok) {
  if (!ok) throw Error('Media mismatch')
}
export function sourceId(url, cloudName, purpose) {
  const u = new URL(url)
  const m = u.pathname.match(
    /^\/([\w-]+)\/image\/upload\/v\d+\/(tramspace\/[a-z]+\/[\w-]+)\.(jpg|jpeg|png|webp)$/,
  )
  requireMatch(
    m &&
      u.origin === 'https://res.cloudinary.com' &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      m[1] === cloudName &&
      m[2].startsWith(mediaFolder(purpose) + '/'),
  )
  return m[2]
}
// A retry after upload but before SQL commit must address the same object.
export function destination(owner, slot, assetId) {
  const h = createHash('sha256')
    .update(JSON.stringify([owner, slot, assetId]))
    .digest('hex')
  return (
    'tramspace/protected/' +
    [h.slice(0, 8), h.slice(8, 12), '8' + h.slice(13, 16), 'a' + h.slice(17, 20), h.slice(20, 32)].join('-')
  )
}
async function inventory(ownerId) {
  const rows = []
  for (const u of await db.user.findMany({
    where: { id: ownerId },
    select: { id: true, avatarUrl: true, coverUrl: true },
  })) {
    for (const [field, purpose] of [
      ['avatarUrl', 'AVATAR'],
      ['coverUrl', 'COVER'],
    ])
      if (u[field]) rows.push({ ownerId: u.id, field, purpose, url: u[field] })
  }
  for (const m of await db.media.findMany({
    where: { post: { userId: ownerId } },
    include: { post: { select: { userId: true } } },
  }))
    rows.push({ ownerId: m.post.userId, field: m.id, purpose: 'POST', url: m.imageUrl, media: m })
  for (const story of await db.story.findMany({ where: { ownerId, assetId: { not: null } } }))
    rows.push({ ownerId: story.ownerId, field: story.id, purpose: 'STORY', url: path(story.assetId) })
  const attached = await db.asset.findMany({ where: { ownerId, state: 'ATTACHED' } })
  const index = new Map(attached.map((a) => [path(a.id), a]))
  for (const r of rows) {
    r.folder = mediaFolder(r.purpose)
    const a = index.get(r.url)
    if (a) {
      requireMatch(
        a.ownerId === r.ownerId &&
          a.purpose === r.purpose &&
          /^tramspace\/protected\/[\da-f-]{36}$/.test(a.providerRef),
      )
      if (r.media) requireMatch(r.media.assetId === a.id && r.media.cloudinaryPublicId === a.providerRef)
      r.id = a.id
      r.ref = a.providerRef
      index.delete(r.url)
    } else {
      r.ref = sourceId(r.url, cloud.config().cloud_name, r.purpose)
      if (r.media) requireMatch(!r.media.assetId && r.media.cloudinaryPublicId === r.ref)
    }
  }
  requireMatch(!index.size)
  return rows
}
function backup(dir, file, bytes) {
  const dest = join(dir, file)
  if (existsSync(dest)) requireMatch(readFileSync(dest).equals(bytes))
  else writeFileSync(dest, bytes, { flag: 'wx', mode: 0o600 })
}
// Storage verification never grants an inactive account application access.
async function verifyRead(r) {
  const owner = await db.user.findUniqueOrThrow({ where: { id: r.ownerId }, select: { status: true } })
  if (owner.status === 'ACTIVE') return content(r.ownerId, r.id)
  const denied = await content(r.ownerId, r.id).then(
    () => false,
    (e) => e.statusCode === 404,
  )
  requireMatch(denied)
  console.log(r.purpose, 'inactive owner: access denied as expected')
  return provider.read(r.target || r.ref)
}
async function inspect(r, dir) {
  const type = r.id ? 'authenticated' : 'upload'
  const info = await cloud.api.resource(r.ref, { ...image, type })
  requireMatch(
    info.type === type &&
      info.resource_type === 'image' &&
      info.public_id === r.ref &&
      /^[\da-f]{32}$/.test(info.asset_id),
  )
  console.log(r.purpose, r.id || 'legacy', r.ref, info.asset_id, type, info.asset_folder || 'root')
  r.remote = info.asset_id
  r.from = info.asset_folder || ''
  if (r.id) {
    requireMatch(info.format === 'webp' && (!r.from || r.from === r.folder))
    r.bytes = await verifyRead(r)
  } else {
    requireMatch(
      info.secure_url === r.url && info.bytes <= 8388608 && Math.max(info.width, info.height) <= 4096,
    )
    const response = await fetch(r.url, { redirect: 'error', signal: AbortSignal.timeout(15000) })
    requireMatch(response.ok)
    r.bytes = Buffer.from(await response.arrayBuffer())
    const input = sharp(r.bytes, { limitInputPixels: 4096 ** 2, failOn: 'warning' })
    const meta = await input.metadata()
    requireMatch(meta.width === info.width && meta.height === info.height && !(meta.pages > 1))
    r.clean = await input.rotate().webp().toBuffer()
    requireMatch(r.clean.length <= 8388608)
    r.target = destination(r.ownerId, r.field, r.remote)
  }
  requireMatch(info.bytes === r.bytes.length)
  if (dir) {
    backup(dir, r.remote + '.bin', r.bytes)
    backup(
      dir,
      r.remote + '-' + (r.from ? 'folder' : 'root') + '.json',
      Buffer.from(
        JSON.stringify({
          owner: r.ownerId,
          slot: r.field,
          url: r.url,
          ref: r.ref,
          folder: r.from,
          target: r.target,
          type,
          version: info.version,
        }),
      ),
    )
  }
}
async function convert(r) {
  const ref = r.target
  const existing = await cloud.api.resource(ref, image).catch((e) => {
    if (e.error?.http_code !== 404 && e.http_code !== 404) throw e
  })
  if (!existing) await provider.put(ref, r.clean, r.purpose)
  const target = existing || (await cloud.api.resource(ref, image))
  requireMatch(
    target.public_id === ref &&
      target.type === image.type &&
      target.asset_folder === r.folder &&
      target.format === 'webp',
  )
  requireMatch((await provider.read(ref)).equals(r.clean))
  const source = await cloud.api.resource(r.ref, { type: 'upload' })
  requireMatch(source.asset_id === r.remote && source.secure_url === r.url)
  const { width, height } = await sharp(r.clean).metadata()
  return db.$transaction(
    async (tx) => {
      const { id } = await tx.asset.create({
        data: {
          ownerId: r.ownerId,
          draftId: randomUUID(),
          purpose: r.purpose,
          providerRef: ref,
          state: 'READY',
          mime: 'image/webp',
          size: r.clean.length,
          width,
          height,
          expiresAt: new Date(Date.now() + 1800000),
        },
      })
      const link = await attach(tx, r.ownerId, id, r.purpose)
      const changed = r.media
        ? await tx.media.updateMany({
            where: {
              id: r.field,
              post: { userId: r.ownerId },
              imageUrl: r.url,
              assetId: null,
              cloudinaryPublicId: r.ref,
            },
            data: link,
          })
        : await tx.user.updateMany({
            where: { id: r.ownerId, [r.field]: r.url },
            data: { [r.field]: link.imageUrl },
          })
      requireMatch(changed.count === 1)
      return id
    },
    { isolationLevel: 'Serializable' },
  )
}
export async function migrate({ apply = false, dir, ownerId } = {}) {
  requireMatch(process.env.NODE_ENV !== 'test' && (!apply || dir))
  const config = await cloud.api.config({ settings: true })
  requireMatch(config.settings.folder_mode === 'dynamic')
  const rows = await inventory(ownerId)
  for (const row of rows) await inspect(row, dir)
  if (!apply) return
  for (const r of rows) {
    if (!r.id) r.id = await convert(r)
    else if (r.from !== r.folder) {
      const result = await cloud.api.update(r.ref, { ...image, asset_folder: r.folder })
      requireMatch(result.asset_id === r.remote && result.public_id === r.ref && result.type === image.type)
    }
    requireMatch((await verifyRead(r)).equals(r.clean || r.bytes))
    const after = await cloud.api.resource(r.target || r.ref, image)
    requireMatch(
      after.asset_folder === r.folder &&
        after.type === image.type &&
        after.public_id === (r.target || r.ref) &&
        (r.target || after.asset_id === r.remote),
    )
  }
  const final = await inventory(ownerId)
  requireMatch(final.length === rows.length && final.every((r) => r.id))
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  cloud.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  })
  migrate({ apply: process.argv.includes('--apply'), dir: process.env.MEDIA_BACKUP_DIR })
    .catch((e) => {
      console.error(
        'Migration stopped. Check backup and rerun dry-run.',
        e.code || e.statusCode || e.error?.http_code || e.name,
      )
      process.exitCode = 1
    })
    .finally(() => db.$disconnect())
}
