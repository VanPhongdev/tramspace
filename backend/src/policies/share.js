import { memberScope, acceptedBy, missing, postScope } from './content.js'
export const shareFields = {
  id: true,
  actor: { select: { id: true, displayName: true, username: true, avatarUrl: true } },
  sourceId: true,
  createdAt: true,
  audience: true,
  note: true,
}
export function shareScope(u) {
  return {
    deletedAt: null,
    actor: memberScope(u),
    source: postScope(u),
    OR: [{ actorId: u }, { audience: 'PUBLIC' }, { audience: 'FRIENDS', actor: acceptedBy(u) }],
  }
}
export async function readShare(tx, u, id) {
  const row = await tx.share.findFirst({ where: { ...shareScope(u), id }, select: shareFields })
  if (!row) throw missing()
  return row
}
