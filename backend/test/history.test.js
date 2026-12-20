import { test, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import { randomUUID } from 'node:crypto'

const run = randomUUID()
const dbUrl = new URL(process.env.DATABASE_URL)
if (
  dbUrl.username !== 'm1lab' ||
  dbUrl.host !== '127.0.0.1:55581' ||
  dbUrl.pathname !== '/m1_fresh' ||
  process.env.NODE_ENV !== 'test' ||
  process.env.REDIS_URL !== 'redis://127.0.0.1:56581/12'
)
  throw Error('test lab only')
const origin = 'http://localhost:5173'
Object.assign(process.env, {
  CLIENT_URL: origin,
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
  TEST_LIMIT_NAMESPACE: run,
})
const { default: app } = await import('../src/app.js')
const { default: db } = await import('../src/lib/prisma.js')
const { default: redis } = await import('../src/lib/redis.js')
const { signAccessToken } = await import('../src/utils/jwt.js')

const api = request(app)
const base = '/api/v1'
const actors = []
const send = (actor, method, url, data, key = randomUUID()) => {
  const r = api[method](url.startsWith('/api/') ? url : base + url).set('Idempotency-Key', key)
  if (actor) r.set('Authorization', 'Bearer ' + actor.accessToken)
  return data === undefined ? r : r.send(data)
}
const data = (r) => r.body.data
let a, b, c
beforeAll(async () => {
  for (let i = 0; i < 10; i++) {
    const { id } = await db.user.create({
      data: {
        email: run + i + '@example.invalid',
        displayName: 'Lab Test',
        password: randomUUID(),
        status: 'ACTIVE',
        isEmailVerified: true,
      },
    })
    const session = await db.session.create({
      data: {
        userId: id,
        device: 'lab',
        epoch: 0,
        digest: randomUUID(),
        expiresAt: new Date(Date.now() + 3600000),
        remember: false,
      },
    })
    actors.push({ id, accessToken: signAccessToken(id, session.id, 0) })
  }
  ;[a, b, c] = actors
  await db.user.update({ where: { id: a.id }, data: { username: 'user_' + run.slice(0, 8) } })
})
afterAll(async () => {
  await db.$disconnect()
  await redis.quit()
})
const publish = async (u, text, audience = 'PUBLIC') =>
  data(await send(u, 'post', '/posts', { text, audience }).expect(201))

import routes from '../src/routes.js'
const legacy = routes.filter((x) => /^E\d/.test(x[3]))
const call = (actor, op, id, body, query = '') => {
  const [, verb, path] = legacy.find((x) => x[3] === 'E' + String(op + 1).padStart(2, '0'))
  return send(actor, verb.toLowerCase(), path.replace(/:\w+/, id) + query, body)
}
const paths = [
  ['AUTH-601', 3, 'guest', [401]],
  ['AUTH-602', 4, 'guest', [401]],
  ['COMMENT-601', 6, 'guest', [401]],
  ['COMMENT-602', 8, 'guest', [401]],
  ['COMMENT-603', 9, 'guest', [401]],
  ['COMMENT-604', 10, 'guest', [401]],
  ['FRIEND-601', 12, 'guest', [401]],
  ['FRIEND-602', 13, 'guest', [401]],
  ['FRIEND-603', 14, 'guest', [401]],
  ['FRIEND-604', 15, 'guest', [401]],
  ['FRIEND-605', 16, 'guest', [401]],
  ['FEED-601', 17, 'guest', [401]],
  ['POST-601', 19, 'guest', [401]],
  ['POST-602', 21, 'guest', [401]],
  ['POST-603', 22, 'guest', [401]],
  ['POST-604', 23, 'guest', [401]],
  ['POST-605', 24, 'guest', [401]],
  ['POST-606', 25, 'guest', [401]],
  ['MEDIA-601', 26, 'guest', [401]],
  ['USER-601', 27, 'guest', [401]],
  ['USER-602', 29, 'guest', [401]],
  ['USER-603', 30, 'guest', [401]],
  ['USER-604', 31, 'guest', [401]],
  ['USER-605', 32, 'guest', [401]],
  ['FRIEND-606', 33, 'guest', [401]],
  ['FRIEND-607', 34, 'guest', [401]],
  ['COMMENT-605', 5, 'absent', [400, 404, 200]],
  ['COMMENT-606', 5, 'invalid', [400, 404, 200]],
  ['COMMENT-607', 6, 'absent', [400, 404]],
  ['COMMENT-608', 6, 'invalid', [400, 404]],
  ['COMMENT-609', 7, 'absent', [400, 404, 200]],
  ['COMMENT-610', 7, 'invalid', [400, 404, 200]],
  ['COMMENT-611', 8, 'absent', [400, 404]],
  ['COMMENT-612', 8, 'invalid', [400, 404]],
  ['COMMENT-613', 9, 'absent', [400, 404]],
  ['COMMENT-614', 9, 'invalid', [400, 404]],
  ['COMMENT-615', 10, 'absent', [400, 404]],
  ['COMMENT-616', 10, 'invalid', [400, 404]],
  ['FRIEND-608', 11, 'absent', [400, 404, 200]],
  ['FRIEND-609', 11, 'invalid', [400, 404, 200]],
  ['FRIEND-610', 12, 'absent', [400, 404]],
  ['FRIEND-611', 12, 'invalid', [400, 404]],
  ['FRIEND-612', 13, 'absent', [400, 404]],
  ['FRIEND-613', 13, 'invalid', [400, 404]],
  ['FRIEND-614', 14, 'absent', [400, 404]],
  ['FRIEND-615', 14, 'invalid', [400, 404]],
  ['FRIEND-616', 15, 'absent', [400, 404]],
  ['FRIEND-617', 15, 'invalid', [400, 404]],
  ['FRIEND-618', 16, 'absent', [400, 404]],
  ['FRIEND-619', 16, 'invalid', [400, 404]],
  ['POST-607', 18, 'absent', [400, 404, 200]],
  ['POST-608', 18, 'invalid', [400, 404, 200]],
  ['POST-609', 20, 'absent', [400, 404]],
  ['POST-610', 20, 'invalid', [400, 404]],
  ['POST-611', 22, 'absent', [400, 404]],
  ['POST-612', 22, 'invalid', [400, 404]],
  ['POST-613', 23, 'absent', [400, 404]],
  ['POST-614', 23, 'invalid', [400, 404]],
  ['POST-615', 24, 'absent', [400, 404]],
  ['POST-616', 24, 'invalid', [400, 404]],
  ['POST-617', 25, 'absent', [400, 404]],
  ['POST-618', 25, 'invalid', [400, 404]],
  ['FRIEND-620', 33, 'absent', [400, 404]],
  ['FRIEND-621', 33, 'invalid', [400, 404]],
  ['FRIEND-622', 34, 'absent', [400, 404, 200]],
  ['FRIEND-623', 34, 'invalid', [400, 404, 200]],
]
for (const [id, op, kind, status] of paths)
  test(id + ' ' + kind, async () => {
    const value = kind === 'invalid' ? '!' : randomUUID()
    const body = [6, 8, 24].includes(op) ? { content: 'sample' } : undefined
    const res = await call(kind === 'guest' ? null : c, op, value, body)
    // Anonymous cookie logout requires a CSRF pair before session evaluation.
    if (id === 'AUTH-601') expect(res.status).toBe(403)
    else expect(status).toContain(res.status)
  })
for (const [i, folder] of ['tramspace/avatars', 'tramspace/covers', 'tramspace/posts', 'bad', ''].entries())
  test('MEDIA-' + (501 + i) + ' registry handoff', async () => {
    const q = await call(a, 26, null, undefined, '?folder=' + folder).expect(i < 3 ? 200 : 400)
    if (i < 3) expect(data(q).endpoint).toBe('/api/v1/uploads')
  })
test('ENV-001 liveness', async () => {
  expect((await api.get('/health').expect(200)).body.status).toBe('ok')
})
test('FEED-602 FEED-603 empty', async () => {
  for (const actor of [a, b]) expect(data(await call(actor, 17).expect(200)).feedPosts).toEqual([])
})
test('FEED-002 A04-007 Vietnamese hashtag NFC, case, distinct posts and latest twelve', async () => {
  for (let i = 0; i < 13; i++) await publish(a, '#ĐàNẵng #ĐÀNẴNG'.normalize(i % 2 ? 'NFC' : 'NFD'))
  const home = data(await call(a, 17).expect(200))
  expect(home.feedPosts).toHaveLength(12)
  expect(home.trendingTopics).toMatchObject([{ tag: '#đànẵng', postCount: 12 }])
})
test('POST-016 idempotent receipt', async () => {
  const key = randomUUID()
  const create = () => send(a, 'post', '/api/posts', { content: 'Receipt' }, key).expect(200)
  expect(data(await create()).id).toEqual(data(await create()).id)
  expect(await db.post.count({ where: { userId: a.id, content: 'Receipt' } })).toBe(1)
})
for (const [num, body, status] of [
  [1, { content: 'Text' }, 200],
  [5, { assetIds: Array.from({ length: 11 }, () => randomUUID()) }, 400],
  [7, {}, 422],
  [8, { content: '  ' }, 422],
  [9, { content: null }, 400],
  [10, { content: 42 }, 400],
  [11, { content: 'a'.repeat(2001) }, 200],
  [12, { content: 'a'.repeat(2000) }, 200],
  [13, { visibility: 'bad' }, 400],
  [14, { media: [{ imageUrl: 'invalid' }] }, 400],
  [15, { media: [{ imageUrl: 'https://example.invalid/p' }] }, 400],
  ['max', { content: 'a'.repeat(5000) }, 200],
  ['over', { content: 'a'.repeat(5001) }, 400],
])
  test('POST-' + String(num).padStart(3, '0') + ' create ' + status, async () => {
    await call(a, 21, null, body).expect(status)
  })
for (const [num, body, status] of [
  [17, {}, 400],
  [18, { content: 'Updated' }, 200],
  [19, { visibility: 'FRIENDS' }, 200],
  [20, { visibility: 'PUBLIC' }, 200],
  [901, { content: null }, 400],
  [902, { content: 5 }, 400],
  [904, { content: ' ' }, 422],
])
  test('POST-' + String(num).padStart(3, '0') + ' edit ' + status, async () => {
    const p = await publish(a, 'Post', 'PRIVATE')
    await call(a, 24, p.id, body).expect(status)
    const updated = await db.post.findUnique({ where: { id: p.id } })
    expect(updated.content).toBe(status === 200 && body.content ? body.content : 'Post')
    expect(updated.visibility).toBe(status === 200 && body.visibility ? body.visibility : 'PRIVATE')
  })
test('POST-022 through 031 FEED-001 author and viewer flags', async () => {
  const p = await publish(a, 'saved')
  await call(b, 33, a.id).expect(200)
  for (const op of [22, 23])
    for (const on of [true, false, true]) {
      const r = data(await call(b, op, p.id).expect(200))
      expect(op === 22 ? r.liked : r.saved).toBe(on)
    }
  const profile = data(await call(b, 18, a.id).expect(200))
  const home = data(await call(b, 17).expect(200))
  const saved = data(await call(b, 19).expect(200))
  expect(data(await call(c, 19).expect(200)).some((x) => x.id === p.id)).toBe(false)
  for (const item of [
    data(await call(b, 20, p.id).expect(200)),
    profile.find((x) => x.id === p.id),
    home.feedPosts.find((x) => x.id === p.id),
    saved.find((x) => x.id === p.id),
  ])
    expect(item).toMatchObject({
      liked: true,
      saved: true,
      author: { id: a.id, username: 'user_' + run.slice(0, 8) },
    })
  await call(b, 34, a.id).expect(200)
  expect(data(await call(b, 19).expect(200)).some((x) => x.id === p.id)).toBe(true)
  await call(a, 24, p.id, { visibility: 'PRIVATE' }).expect(200)
  expect(data(await call(b, 19).expect(200)).some((x) => x.id === p.id)).toBe(false)
})
for (const [i, body] of [
  {},
  { content: 42 },
  { content: '' },
  { content: '  ' },
  { content: null },
].entries())
  test('COMMENT-00' + (i + 1) + ' invalid input', async () => {
    await call(a, 6, (await publish(a, 'root')).id, body).expect(400)
  })
test('COMMENT-006 to 013 and 901 to 903 nested replies and permissions', async () => {
  const p = await publish(a, 'Discussion')
  const parent = data(await call(a, 6, p.id, { content: 'abc' }).expect(200))
  for (const body of [{ content: '' }, { content: 4 }, {}]) await call(a, 8, parent.id, body).expect(400)
  const reply = data(await call(b, 8, parent.id, { content: 'child' }).expect(200))
  await call(a, 8, parent.id, { content: 'again' }).expect(200)
  for (const id of [parent.id, reply.id])
    for (const on of [true, false]) expect(data(await call(b, 10, id).expect(200)).liked).toBe(on)
  await call(c, 9, parent.id).expect(404) // non-owner receives no existence disclosure
})
test('COMMENT-026 2001 characters rejected by current contract', async () => {
  await call(a, 6, (await publish(a, 'root')).id, { content: 'a'.repeat(2001) }).expect(400)
})
test('COMMENT-027 deleted parent', async () => {
  const p = await publish(a, 'Deleted')
  await call(a, 25, p.id).expect(200)
  await call(a, 6, p.id, { content: 'abc' }).expect(404)
})
for (const [start, op] of [
  [14, 5],
  [18, 7],
  [32, 18],
  [36, 19],
])
  test((op < 10 ? 'COMMENT-' : 'POST-') + '0' + start + ' to ' + (start + 3) + ' pagination', async () => {
    const p = await publish(a, 'page')
    const parent = data(await call(a, 6, p.id, { content: 'a' }).expect(200))
    for (let i = 0; i < 2; i++) {
      await call(a, 6, p.id, { content: 'more' }).expect(200)
      await call(a, 8, parent.id, { content: 'reply' }).expect(200)
      await call(a, 23, (await publish(a, 'bookmark')).id).expect(200)
    }
    const list = (q) => call(a, op, op === 5 ? p.id : op === 7 ? parent.id : a.id, undefined, '?limit=' + q)
    const first = data(await list('1&offset=0').expect(200)),
      second = data(await list('1&offset=1').expect(200))
    expect(first).toHaveLength(1)
    expect(second).toHaveLength(1)
    expect(first[0].id).not.toBe(second[0].id)
    await list('-2&offset=-1').expect(400)
    await list('abc').expect(400)
  })
test('USER-001, 501 to 519, 901 to 909 identity, atomic profile and cooldown', async () => {
  const username = 'user_' + run.slice(0, 8)
  const next = 'next_' + run.slice(0, 8)
  expect(data(await call(a, 27).expect(200)).id).toBe(a.id)
  for (const key of [username, a.id]) {
    const p = data(await call(b, 28, key).expect(200))
    expect(p.id).toBe(a.id)
    expect(p).not.toHaveProperty('email')
    expect(p).not.toHaveProperty('dateOfBirth')
  }
  await call(b, 28, randomUUID()).expect(404)
  const patch = (x) => call(a, 29, null, x)
  const fields = {
    displayName: 'Hà Anh',
    bio: 'bio',
    gender: 1,
    hometown: 'HN',
    currentLocation: 'HN',
    occupation: 'Design',
    major: 'UX',
    dateOfBirth: '2000-02-29',
  }
  await patch(fields).expect(200)
  expect(data(await call(a, 27))).toMatchObject({ bio: 'bio', major: 'UX', displayName: 'Hà Anh' })
  await patch({ bio: '' }).expect(200)
  for (const body of [
    { bio: 'a'.repeat(501) },
    { bio: 42 },
    { bio: null },
    { preferences: {} },
    { displayName: 1 },
  ])
    await patch(body).expect(400)
  const change = (x) => call(a, 30, null, x)
  for (const body of [{}, { username: null }, { username: 1 }, { username: '?' }])
    await change(body).expect(400)
  await call(b, 30, null, { username }).expect(409)
  await change({ username }).expect(200)
  await change({ username: next }).expect(200)
  await patch({ bio: 5 }).expect(400)
  await call(b, 28, next).expect(200)
  await call(b, 28, username).expect(404)
  const again = () => change({ username: 'again_' + run.slice(0, 8) })
  await again().expect(409)
  for (const delta of [7 * 86400 - 60, 7 * 86400 + 1, 30 * 86400 - 60, 30 * 86400 + 1]) {
    await db.user.update({
      where: { id: a.id },
      data: { usernameUpdatedAt: new Date(Date.now() - delta * 1000) },
    })
    await again().expect(delta < 30 * 86400 ? 409 : 200)
  }
  for (const op of [31, 32]) await call(a, op, null, {}).expect(400)
})
for (const [op, field] of [
  [31, 'avatarUrl'],
  [32, 'coverUrl'],
])
  for (const [i, value] of [
    null,
    123,
    'abc',
    'https://example.invalid/a',
    'https://example.invalid/b',
  ].entries())
    test('USER-' + ((op === 31 ? 520 : 525) + i) + ' raw profile media rejected', async () => {
      await call(a, op, null, { [field]: value }).expect(400)
    })
test('FRIEND-501 to 525 directed graph and idempotent operations', async () => {
  const from = (op, status = 200, target = b.id) => call(a, op, target).expect(status)
  const back = (op, status = 200) => call(b, op, a.id).expect(status)
  await from(33, 400, a.id)
  await from(33, 404, randomUUID())
  await from(34)
  await from(33)
  await from(33)
  await from(34)
  await from(12, 400, a.id)
  await from(12, 404, randomUUID())
  await from(16, 400, a.id)
  await from(12)
  await from(12)
  await back(12, 409)
  await back(13)
  expect(
    await db.friendRequest.count({ where: { senderId: a.id, receiverId: b.id, status: 'PENDING' } }),
  ).toBe(1)
  await from(13)
  await back(14, 404)
  await from(12)
  await back(15)
  await from(12)
  await from(33)
  await back(14)
  await back(14)
  await back(15)
  await from(11, 404)
  await db.user.update({ where: { id: b.id }, data: { friendListVisibility: 'FRIENDS' } })
  expect(data(await from(11)).some((x) => x.id === a.id)).toBe(true)
  await from(16)
  expect(await db.follow.count({ where: { followerId: a.id, followingId: b.id, suppressed: false } })).toBe(1)
  await from(34)
  for (const id of [a.id, b.id]) {
    const row = await db.user.findUnique({ where: { id } })
    expect(row.friendsCount).toBe(0)
    expect(row.followersCount).toBe(await db.follow.count({ where: { followingId: id, suppressed: false } }))
    expect(row.followingCount).toBe(await db.follow.count({ where: { followerId: id, suppressed: false } }))
  }
})
test('DB-718 DB-719 DB-720 concurrent toggle pairs', async () => {
  const p = await publish(a, 'Content')
  const comment = data(await call(a, 6, p.id, { content: 'root' }).expect(200))
  for (const [op, id, model, where] of [
    [22, p.id, 'postLike', { postId: p.id }],
    [10, comment.id, 'commentLike', { commentId: comment.id }],
    [23, p.id, 'savedPost', { postId: p.id }],
  ]) {
    await Promise.all([call(b, op, id).expect(200), call(b, op, id).expect(200)])
    expect(await db[model].count({ where })).toBe(0)
  }
  expect((await db.post.findUnique({ where: { id: p.id } })).likeCount).toBe(0)
  expect((await db.comment.findUnique({ where: { id: comment.id } })).likeCount).toBe(0)
})
test('DB-001 DB-002 DB-901..913 DB-951 POST-042..055 isolated counter and catalog fixture', async () => {
  const [author, viewer] = actors.slice(7)
  for (const actor of [author, viewer])
    expect(await db.savedPost.count({ where: { userId: actor.id } })).toBe(0)
  const posts = []
  for (let i = 0; i < 24; i++) {
    const res = await call(author, 21, null, { content: 'entry ' + i, visibility: 'PUBLIC' }).expect(200)
    posts.unshift(data(res).id)
    if (i >= 10) {
      const feed = data(await call(author, 17).expect(200)).feedPosts
      expect(feed.map((x) => x.id)).toEqual(posts.slice(0, 12))
    }
  }
  const postId = posts[0]
  for (const id of posts.slice(0, 2)) await call(viewer, 23, id).expect(200)
  await call(viewer, 33, author.id).expect(200)
  await call(viewer, 12, author.id).expect(200)
  await call(author, 14, viewer.id).expect(200)
  const root = data(await call(author, 6, postId, { content: 'root' }).expect(200))
  await call(viewer, 8, root.id, { content: 'child' }).expect(200)
  await call(viewer, 22, postId).expect(200)
  await call(viewer, 10, root.id).expect(200)
  const owner = await db.user.findUnique({ where: { id: author.id } })
  expect(owner.postsCount).toBe(24)
  expect(await db.post.count({ where: { userId: author.id, isDeleted: false } })).toBe(24)
  const post = await db.post.findUnique({ where: { id: postId } })
  const parent = await db.comment.findUnique({ where: { id: root.id } })
  expect(post.likeCount).toBe(await db.postLike.count({ where: { postId } }))
  expect(parent.likeCount).toBe(await db.commentLike.count({ where: { commentId: root.id } }))
  expect(post.commentCount).toBe(2)
  expect(post.commentCount).toBe(await db.comment.count({ where: { postId, isDeleted: false } }))
  expect(parent.replyCount).toBe(
    await db.comment.count({ where: { parentCommentId: root.id, isDeleted: false } }),
  )
  expect(await db.comment.count({ where: { parentCommentId: root.id, postId: { not: postId } } })).toBe(0)
  for (const id of [author.id, viewer.id]) {
    const u = await db.user.findUnique({ where: { id } })
    expect(u.followersCount).toBe(await db.follow.count({ where: { followingId: id, suppressed: false } }))
    expect(u.followingCount).toBe(await db.follow.count({ where: { followerId: id, suppressed: false } }))
    expect(u.friendsCount).toBe(1)
  }
  expect(
    await db.friendRequest.count({
      where: {
        status: 'ACCEPTED',
        OR: [
          { senderId: author.id, receiverId: viewer.id },
          { senderId: viewer.id, receiverId: author.id },
        ],
      },
    }),
  ).toBe(1)
  const saved = await db.savedPost.findMany({ where: { userId: viewer.id } })
  expect(saved).toHaveLength(2)
  expect(new Set(saved.map((x) => x.postId))).toEqual(new Set(posts.slice(0, 2)))
  expect(
    await db.$queryRaw`SELECT m.id FROM media m LEFT JOIN posts p ON p.id=m.post_id WHERE p.id IS NULL`,
  ).toEqual([])
  // The legacy root-only hypothesis DB-913 is incompatible with DB-904 on nested threads.
  expect(await db.comment.count({ where: { postId, parentCommentId: null } })).toBe(1)
}, 45000)
test('POST-040 POST-041 POST-905 soft removal hides bookmarks and discussion', async () => {
  const post = data(await call(a, 21, null, { content: 'Cascade', visibility: 'PUBLIC' }).expect(200))
  await call(b, 23, post.id).expect(200)
  await call(b, 22, post.id).expect(200)
  const parent = data(await call(b, 6, post.id, { content: 'hello' }).expect(200))
  await call(a, 25, post.id).expect(200)
  expect((await db.post.findUnique({ where: { id: post.id } })).isDeleted).toBe(true)
  await call(b, 20, post.id).expect(404)
  await call(b, 5, post.id).expect(404)
  await call(b, 7, parent.id).expect(404)
  expect(data(await call(b, 19).expect(200)).some((x) => x.id === post.id)).toBe(false)
})

test('AUTH-501 cookie logout without a session requires CSRF then denies guest', async () => {
  const pre = await send(null, 'get', '/auth/csrf')
  await call(null, 3).expect(403)
  await call(null, 3)
    .set('Origin', origin)
    .set('X-CSRF-Token', data(pre).csrfToken)
    .set('Cookie', pre.headers['set-cookie'][0].split(';')[0])
    .expect(401)
})
test('POST-951 POST-952 empty profiles', async () => {
  for (const actor of actors.slice(5, 7)) expect(data(await call(a, 18, actor.id).expect(200))).toEqual([])
})
test('AUTH-001 to 016 legacy registration fields, rate and calendar', async () => {
  const password = randomUUID()
  const form = {
    email: randomUUID() + '@example.invalid',
    password,
    confirmPassword: password,
    gender: 'MALE',
    dateOfBirth: '2000-01-01',
    displayName: 'Test User',
  }
  const reg = (extra, status = 400) => call(null, 0, null, { ...form, ...extra }).expect(status)
  await reg({}, 201)
  await reg({}, 429)
  for (const extra of [
    { email: 'bad' },
    { password: 'bad' },
    { confirmPassword: 'mismatch' },
    { gender: 'INVALID' },
    { dateOfBirth: 'invalid' },
    { displayName: '' },
    { displayName: 'x' },
    { email: 42 },
  ])
    await reg(extra)
  await reg({ email: 'invalid' }, 429)
  expect(await db.user.count({ where: { email: form.email } })).toBe(1)
  // Separate cohort, still going through the same Redis middleware.
  process.env.TEST_LIMIT_NAMESPACE = randomUUID()
  await reg({ displayName: '1' })
  await reg({ gender: 1 })
  await reg({ dateOfBirth: '2001-02-29' })
  await reg({ email: randomUUID() + '@example.invalid', displayName: 'Nguyễn Hà' }, 201)
  await reg({ dateOfBirth: '3000-01-01' })
})
test('AUTH-017 to 024 invalid credentials and active session', async () => {
  process.env.TEST_LIMIT_NAMESPACE = randomUUID()
  const { default: bcrypt } = await import('bcryptjs')
  const password = randomUUID()
  const { email } = await db.user.update({
    where: { id: b.id },
    data: { password: await bcrypt.hash(password, 4) },
  })
  const login = async (body, status) => {
    const pre = await send(null, 'get', '/auth/csrf')
    return call(null, 1, null, body)
      .set('Origin', origin)
      .set('X-CSRF-Token', data(pre).csrfToken)
      .set('Cookie', pre.headers['set-cookie'][0].split(';')[0])
      .expect(status)
  }
  await login({ email, password: 'wrong' }, 401)
  await login({ email: randomUUID() + '@example.invalid', password }, 401)
  for (const body of [{ email }, { email, password: 3 }, { email, password: '' }]) await login(body, 400)
  await db.user.update({ where: { id: b.id }, data: { status: 'LOCKED' } })
  await login({ email, password }, 401)
  await db.user.update({ where: { id: b.id }, data: { status: 'ACTIVE' } })
  const x = data(await login({ email, password }, 200))
  expect(data(await call(x, 4).expect(200)).id).toBe(b.id)
})
