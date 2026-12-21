const folders = new Map([
  ['AVATAR', 'avatars'],
  ['COVER', 'covers'],
  ['POST', 'posts'],
  ['STORY', 'stories'],
  ['REEL', 'reels'],
])
export function mediaFolder(purpose, type = 'image') {
  if (type === 'video' && !purpose) return 'tramspace/videos'
  if (
    !folders.has(purpose) ||
    !(type === 'video' ? ['REEL', 'STORY'].includes(purpose) : type === 'image' && purpose !== 'REEL')
  )
    throw Error('Invalid media purpose')
  return 'tramspace/' + folders.get(purpose)
}
export function clipPurpose(ref) {
  return /^tramspace\/video\/(STORY|REEL)\//.exec(ref)?.[1]
}
