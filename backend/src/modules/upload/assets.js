import { randomUUID } from 'node:crypto'
import { mediaFolder } from './folders.js'
import sharp from 'sharp'
import { v2 as cloud } from 'cloudinary'
import db from '../../lib/prisma.js'
import AppError from '../../utils/AppError.js'
import { acceptedBy, atomic, missing, memberScope, postScope } from '../../policies/content.js'
import { enqueue } from '../../outbox.js'

const testStore = new Map()
const lab = process.env.NODE_ENV === 'test'
const options = { type: 'authenticated', resource_type: 'image' }
export const provider = {
  async put(ref, bytes, purpose) {
    if (lab) {
      testStore.set(ref, bytes)
      return
    }
    const result = await new Promise((resolve, reject) =>
      cloud.uploader
        .upload_stream(
          { ...options, asset_folder: mediaFolder(purpose), public_id: ref, overwrite: false },
          (err, value) => (err ? reject(err) : resolve(value)),
        )
        .end(bytes),
    )
    if (result.public_id !== ref || result.type !== 'authenticated' || result.existing) throw Error('upload')
  },
  async read(ref) {
    if (lab) return testStore.get(ref)
    const url = cloud.url(ref, { ...options, secure: true, sign_url: true })
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw Error('download')
    return Buffer.from(await r.arrayBuffer())
  },
  async remove(ref) {
    if (lab) {
      testStore.delete(ref)
      return
    }
    const r = await cloud.uploader.destroy(ref, { ...options, invalidate: true })
    if (!['ok', 'not found'].includes(r.result)) throw Error('cleanup')
  },
}
const invalid = () => new AppError('Ảnh không hợp lệ', 422)
const unavailable = () => new AppError('Dịch vụ ảnh tạm ngừng', 503)
export const path = (id) => '/api/v1/assets/' + id + '/content'
export function reserve(ownerId, { draftId, purpose, files }) {
  return atomic(async (tx) => {
    const count = await tx.asset.count({
      where: { ownerId, draftId, state: { in: ['RESERVED', 'READY', 'ATTACHED'] } },
    })
    if (count + files.length > (purpose === 'POST' ? 10 : 1)) throw invalid()
    const expiresAt = new Date(Date.now() + 1800000)
    const assets = []
    for (const { clientFileId, ...meta } of files) {
      const { id } = await tx.asset.create({
        data: {
          ...meta,
          ownerId,
          draftId,
          purpose,
          expiresAt,
          providerRef: 'tramspace/protected/' + randomUUID(),
        },
      })
      assets.push({ id, clientFileId, expiresAt })
    }
    return { assets }
  })
}
export async function confirm(ownerId, id, bytes) {
  const a = await db.asset.findFirst({ where: { ownerId, id } })
  if (!a) throw missing()
  if (a.state === 'READY') return { id, state: a.state, dimensions: { width: a.width, height: a.height } }
  if (
    a.state !== 'RESERVED' ||
    a.expiresAt <= new Date() ||
    !Buffer.isBuffer(bytes) ||
    bytes.length !== a.size
  )
    throw invalid()
  let clean
  try {
    const image = sharp(bytes, { limitInputPixels: 4096 ** 2, failOn: 'warning' })
    const m = await image.metadata()
    if (m.width !== a.width || m.height !== a.height || 'image/' + m.format !== a.mime || m.pages > 1)
      throw invalid()
    clean = await image.rotate().webp().toBuffer()
    if (clean.length > 8388608) throw invalid()
  } catch {
    throw invalid()
  }
  try {
    await provider.put(a.providerRef, clean, a.purpose)
  } catch {
    throw unavailable()
  }
  const result = await db.asset.updateMany({
    where: { id, state: 'RESERVED', expiresAt: { gt: new Date() } },
    data: { state: 'READY' },
  })
  if (!result.count) throw invalid()
  return { id, state: 'READY', dimensions: { width: a.width, height: a.height } }
}
export async function attach(tx, ownerId, id, purpose) {
  const a = await tx.asset.findFirst({ where: { ownerId, id, purpose } })
  if (!a) throw missing()
  if (a.state !== 'READY') throw invalid()
  await tx.asset.update({ where: { id, state: 'READY' }, data: { state: 'ATTACHED' } })
  return { assetId: id, imageUrl: path(id), cloudinaryPublicId: a.providerRef }
}
export async function detach(tx, id) {
  if (!id) return
  await tx.asset.update({ where: { id }, data: { state: 'DETACHED' } })
  await enqueue(tx, 'asset.cleanup', id, { id })
}
export async function cleanup(id) {
  const a = await db.asset.findUnique({ where: { id } })
  if (!a || a.state === 'DELETED') return
  if (
    !['DETACHED', 'DELETING'].includes(a.state) ||
    (await db.media.count({ where: { assetId: id } })) ||
    (await db.user.count({ where: { OR: [{ avatarUrl: path(id) }, { coverUrl: path(id) }] } }))
  )
    throw invalid()
  await db.asset.update({ where: { id }, data: { state: 'DELETING' } })
  await provider.remove(a.providerRef)
  await db.asset.update({ where: { id }, data: { state: 'DELETED' } })
}
export async function reconcile() {
  await db.receipt.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  const expired = await db.asset.findMany({
    where: { state: { in: ['RESERVED', 'READY'] }, expiresAt: { lt: new Date(Date.now() - 86400000) } },
    take: 50,
  })
  for (const row of expired)
    await atomic(async (tx) => {
      const a = await tx.asset.findUnique({ where: { id: row.id } })
      if (['RESERVED', 'READY'].includes(a.state)) await detach(tx, row.id)
    })
}
async function accessibleAsset(viewer, id) {
  const a = await db.asset.findFirst({
    where: {
      id,
      state: 'ATTACHED',
      OR: [
        {
          story: {
            expiresAt: { gt: new Date() },
            owner: memberScope(viewer),
            OR: [
              { ownerId: viewer },
              { audience: 'PUBLIC' },
              { audience: 'FRIENDS', owner: acceptedBy(viewer) },
            ],
          },
        },
        { media: { is: { post: postScope(viewer) } } },
        { owner: { ...memberScope(viewer), OR: [{ avatarUrl: path(id) }, { coverUrl: path(id) }] } },
      ],
    },
  })
  if (!a) throw missing()
  return a
}
export async function content(viewer, id) {
  const a = await accessibleAsset(viewer, id)
  const bytes = await provider.read(a.providerRef).catch(() => null)
  // A slow upstream download can outlive the audience or even the attachment.
  if ((await accessibleAsset(viewer, id)).providerRef !== a.providerRef) throw missing()
  if (!bytes) throw unavailable()
  return bytes
}
