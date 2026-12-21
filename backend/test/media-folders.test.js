import { test, expect } from 'vitest'
import { mediaFolder, clipPurpose } from '../src/modules/upload/folders.js'
import { sourceId, destination } from '../scripts/migrate-media.js'
test('purpose and delivery paths are independent', () => {
  for (const [purpose, folder] of Object.entries({
    AVATAR: 'avatars',
    COVER: 'covers',
    POST: 'posts',
    STORY: 'stories',
  }))
    expect(mediaFolder(purpose)).toBe('tramspace/' + folder)
  for (const p of ['STORY', 'REEL'])
    expect(mediaFolder(clipPurpose('tramspace/video/' + p + '/id'), 'video')).toBe(
      'tramspace/' + (p === 'REEL' ? 'reels' : 'stories'),
    )
  expect(mediaFolder(undefined, 'video')).toBe('tramspace/videos')
  expect(() => mediaFolder('REEL')).toThrow()
  expect(() => mediaFolder('POST', 'video')).toThrow()
})
test('legacy migration verifies account, resource, folder and stable per-owner destination', () => {
  const url = 'https://res.cloudinary.com/lab/image/upload/v12/tramspace/avatars/picture.jpg'
  expect(sourceId(url, 'lab', 'AVATAR')).toBe('tramspace/avatars/picture')
  for (const invalid of [
    url + '?x',
    url.replace('lab', 'unknown'),
    url.replace('avatars', 'covers'),
    url.replace('.com', '.com.example'),
    url.replace('upload', 'authenticated'),
  ])
    expect(() => sourceId(invalid, 'lab', 'AVATAR')).toThrow()
  const ref = destination('user', 'avatar', 'id')
  expect(ref).toBe(destination('user', 'avatar', 'id'))
  expect(ref).not.toBe(destination('other', 'avatar', 'id'))
})
