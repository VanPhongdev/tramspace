import { beforeAll, afterAll, expect, test, vi } from 'vitest'
import request from 'supertest'
import { randomUUID } from 'node:crypto'
import manifest from './fixtures/historical.json'

const url = new URL(process.env.DATABASE_URL)
if (!['127.0.0.1','localhost'].includes(url.hostname) || url.username !== 'm1lab'
    || url.pathname !== '/m1_fresh' || url.port !== '55581'
    || process.env.REDIS_URL !== 'redis://127.0.0.1:56581/12' || process.env.NODE_ENV !== 'test')
  throw new Error('Use the isolated M1 test containers only')

const run = randomUUID()
process.env.JWT_ACCESS_SECRET = randomUUID()
process.env.JWT_REFRESH_SECRET = randomUUID()
process.env.TEST_LIMIT_NAMESPACE = run
const {default:db} = await import('../src/lib/prisma.js')
const {default:redis} = await import('../src/lib/redis.js')
const {default:app} = await import('../src/app.js')
const {signAccessToken} = await import('../src/utils/jwt.js')
const api = request(app)
const sessions={}
const users = {}
const items = {}
const matrix = manifest.filter(row=>row.operation)
const fixture = name => ({displayName:'Lab User',email:run+name+'@example.invalid',password:randomUUID()})
function as(actor,method,path) {
  const call = api[method]('/api'+path)
  return actor === 'guest' ? call : call.set('Authorization','Bearer '+signAccessToken(users[actor[0]],sessions[actor[0]],0))
}
async function createItem(scope) {
  const post = await db.post.create({data:{userId:users.A,content:run+scope,visibility:['changed','deleted'].includes(scope)?'PUBLIC':scope}})
  const root = await db.comment.create({data:{postId:post.id,userId:users.A,content:'root'}})
  const reply = await db.comment.create({data:{postId:post.id,userId:users.A,parentCommentId:root.id,content:'child'}})
  await db.comment.update({where:{id:root.id},data:{replyCount:1}})
  if (['changed','deleted'].includes(scope)) {
    await db.savedPost.createMany({data:'ABCDEFGHI'.split('').map(k=>({userId:users[k],postId:post.id}))})
  }
  await db.post.update({where:{id:post.id},data:{
    commentCount:2,isDeleted:scope==='deleted',visibility:scope==='changed'?'PRIVATE':post.visibility
  }})
  return {p:post.id,c:root.id,r:reply.id}
}
beforeAll(async()=>{
  for(const k of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
 users[k]=(await db.user.create({data:{...fixture(k),status:'ACTIVE',isEmailVerified:true}})).id
 sessions[k]=(await db.session.create({data:{userId:users[k],epoch:0,device:'fixture',digest:randomUUID(),remember:false,expiresAt:new Date(Date.now()+3600000)}})).id
 }
  for(const [a,b] of ['CA','AD','AE','EA','AG','GA'])
    await db.follow.create({data:{followerId:users[a],followingId:users[b],source:'EXPLICIT'}})
  for(const [a,b] of ['FA','AI','GA','HA'])
    await db.friendRequest.create({data:{senderId:users[a],receiverId:users[b],status:['G','H'].includes(a)?'ACCEPTED':'PENDING'}})
  await as('H','delete','/friends/'+users.A).expect(200)
  for(const scope of ['PUBLIC','PRIVATE','FRIENDS','deleted','changed']) items[scope]=await createItem(scope)
  items.supplement=await createItem('changed')
  await db.user.update({where:{id:users.A},data:{postsCount:4}})
},30000)

async function clearQuota() {
  const keys=await redis.keys(run+':*')
  if(keys.length) await redis.del(keys)
}
afterAll(async()=>{
  await db.user.deleteMany({where:{email:{startsWith:run,endsWith:'@example.invalid'}}})
  await clearQuota()
  await db.$disconnect()
  await redis.quit()
},20000)

const operations = ({p,c})=>({
  12:['get','/friends/user/'+users.A],29:['get','/users/'+users.A],
  18:['get','/home'],19:['get','/posts/users/'+users.A+'/posts'],
  21:['get','/posts/'+p],6:['get','/comments/post/'+p],8:['get','/comments/'+c+'/replies'],
  23:['post','/posts/'+p+'/like'],24:['post','/posts/'+p+'/save'],20:['get','/posts/saved'],
  7:['post','/comments/post/'+p],9:['post','/comments/'+c+'/replies'],
  25:['patch','/posts/'+p],26:['delete','/posts/'+p]
})
function fieldsSafe(data) {
  expect(JSON.stringify(data)).not.toMatch(/"(password|email|dateOfBirth|refreshToken|accessToken|stack|token|cloudinaryPublicId|statusEpoch)":/)
}
async function snapshot(id) {
  return db.post.findUnique({where:{id},select:{
    version:true,content:true,isDeleted:true,likeCount:true,commentCount:true,visibility:true,
    likes:{select:{userId:true},orderBy:{userId:'asc'}},
    savedBy:{select:{userId:true},orderBy:{userId:'asc'}},
    _count:{select:{comments:true}}
  }})
}

const v1=process.env.V1_MATRIX==='1'
function versioned(actor,op,{p,c},method,prior){
 const post='/v1/posts/'+p
 const path={
  12:'/v1/users/'+users.A+'/friends',29:'/v1/profiles/'+users.A,18:'/v1/feed',
  19:'/v1/users/'+users.A+'/posts',20:'/v1/me/saved',21:post,25:post,26:post,
  6:post+'/comments',7:post+'/comments',8:'/v1/comments/'+c+'/replies',9:'/v1/comments/'+c+'/replies',
  23:post+'/reaction',24:'/v1/me/saved/'+p
 }[op]
 if(op===23)method='put'
 if(op===24)method=prior.savedBy.some(x=>x.userId===users[actor])?'delete':'put'
 const payload=op===23?{type:'LIKE'}:op===25?{text:'synthetic',version:prior.version}:[7,9].includes(op)?{text:'synthetic'}:undefined
 return as(actor,method,path).set('Idempotency-Key',randomUUID()).send(payload)
}
// IDs match the historical sequence. Each group exercises its mutations in order.
for (const [index,row] of matrix.entries()) {
  test((v1?"V1 ":"")+row.id,async()=>{
    if(index%180===0) await clearQuota()
    if(row.id==='PRIVACY-951') await as('A','post','/friends/accept/'+users.F).expect(200)
    const {actor,scope,operation:op}=row
    const owner=actor==='A'
    const item=scope==='changed' && index>=620 ? items.supplement : items[scope]??{}
    const {p,c,r}=item
    const [method,path]=operations(item)[op]
    const allowed=scope!=='deleted' && (owner || scope==='PUBLIC' || (scope==='FRIENDS' && actor==='G'))
    const modifying=method!=='get'
    const prior=modifying && await snapshot(p)
    const res=v1?await versioned(actor,op,item,method,prior):await as(actor,method,path).send([7,9,25].includes(op)?{content:'synthetic'}:undefined)
    if(!(owner&&op===29)) fieldsSafe(res.body)
    const saved=op===20 && actor!=='guest' && await db.savedPost.count({where:{postId:p,userId:users[actor[0]]}})
    let status=200
    if(actor==='guest') status=401
    else if(scope==='profile') status=op===12&&!owner?404:200
    else if (![18,19,20].includes(op) && !allowed) status=404
    else if([25,26].includes(op)&&!owner) status=403
    if(modifying && status!==200) expect(await snapshot(p)).toEqual(prior)
    expect(res.status,'HTTP status').toBe(v1&&status===200&&[7,9].includes(op)?201:status)
    if(status!==200) {
      expect(res.body.data).toBeUndefined()
      expect(JSON.stringify(res.body)).not.toContain(run)
      return
    }
    const data=res.body.data
    if(op===29) {
      if(!owner) expect(Object.keys(data).sort()).toEqual(['avatarUrl','bio','coverUrl','displayName','friendshipStatus','id','isFollowing','username',...(v1?['avatarRef','coverRef','handle','name']:[])].sort())
      else expect(data.id).toBe(users.A)
    } else if(op===12) expect(data.map(x=>x.id)).toEqual([users.G])
    else if([18,19,20].includes(op)) {
      const list=op===18&&!v1?data.feedPosts:data
      const inFeed=op!==18||['A','C','E','G'].includes(actor)
      expect(list.some(x=>x.id===p)).toBe(Boolean(allowed && inFeed && (op!==20||saved)))
    } else if(op===21) expect(data.id).toBe(p)
    else if([6,8].includes(op)) expect(data.some(x=>x.id===(op===6?c:r))).toBe(true)
    else {
      const after=await snapshot(p)
      if(op===25) expect(after.content).toBe('synthetic')
      if(op===26) expect(after.isDeleted).toBe(true)
      if(op===23) expect(after.likeCount).toBe(prior.likeCount+1)
      if(op===24) expect(after.savedBy.length).toBe(prior.savedBy.length+(prior.savedBy.some(x=>x.userId===users[actor])?-1:1))
      if([7,9].includes(op)) expect(after.commentCount).toBe(prior.commentCount+1)
    }
  })
}

test('SEC-02 credentials stay out of logs and server errors',async()=>{
  const marker='Aa9!'+randomUUID()
  const form={email:run+'new@example.invalid',displayName:'Test User',password:marker,
    confirmPassword:marker,gender:'MALE',dateOfBirth:'2000-01-01'}
  const writes=[]
  const spies=['error','log','warn','info'].map(k=>vi.spyOn(console,k).mockImplementation((...a)=>writes.push(a)))
  try {
    for(const status of [201,409]){
      const res=await api.post('/api/auth/register').send(form)
      expect(res.status).toBe(status)
      expect(JSON.stringify(res.body).includes(marker)).toBe(false)
    }
    const invalid=await api.post('/api/auth/register').send({...form,gender:marker})
    expect(invalid.status).toBe(400)
    const {errorHandler}=await import('../src/middlewares/error.middleware.js')
    const sink={status(){return this},json(payload){writes.push(payload)}}
    errorHandler(new Error(marker),{method:'POST',body:form},sink)
    expect([marker,form.email].some(v=>JSON.stringify(writes).includes(v))).toBe(false)
  } finally {
    spies.forEach(s=>s.mockRestore())
  }
})

test('DB-001/002 saved catalog and unique key',async()=>{
  expect(await db.savedPost.count()).toBeGreaterThanOrEqual(0)
  const rows=await db.$queryRaw`SELECT contype::text AS kind FROM pg_constraint
    WHERE conrelid='saved_posts'::regclass AND contype IN ('f','p')`
  expect(rows.map(x=>x.kind).sort()).toEqual(['f','f','p'])
})

const friendsUrl = (op,k)=>'/friends/'+op+'/'+users[k]
const followUrl = k=>'/users/'+users[k]+'/follow'
const blockUrl = k=>'/users/'+users[k]+'/block'
async function pairCounts(a,b) {
  for(const k of [a,b]){
    const id=users[k]
    const u=await db.user.findUnique({where:{id}})
    expect(u.followingCount).toBe(await db.follow.count({where:{followerId:id,suppressed:false}}))
    expect(u.followersCount).toBe(await db.follow.count({where:{followingId:id,suppressed:false}}))
    expect(u.friendsCount).toBe(await db.friendRequest.count({where:{status:'ACCEPTED',OR:[{senderId:id},{receiverId:id}]}}))
  }
}

for (const [i,a,b] of [[701,'S','T'],[706,'U','V'],[711,'W','X']]) {
  test('DB-'+i+'–'+(i+3)+' INV-7–10 duplicate follow, opposite invites, accept race',async()=>{
    const follow=()=>as(a,'post',followUrl(b)).expect(200)
    await Promise.all([follow(),follow()])
    await pairCounts(a,b)
    await Promise.all([follow(),as(a,'delete',followUrl(b)).expect(200)])
    await follow()
    const results=await Promise.all([as(a,'post',friendsUrl('request',b)),as(b,'post',friendsUrl('request',a))])
    expect(results.map(r=>r.status).sort()).toEqual([200,409])
    const [from,to]=results[0].status===200?[a,b]:[b,a]
    await as(from,'post',friendsUrl('request',to)).expect(200)
    const accept=()=>as(to,'post',friendsUrl('accept',from)).expect(200)
    await Promise.all([accept(),accept()])
    await pairCounts(a,b)
    expect((await db.user.findUnique({where:{id:users[a]}})).friendsCount).toBe(1)
    await as(a,'delete','/friends/'+users[b]).expect(200)
    await pairCounts(a,b)
    const edges=await db.follow.findMany({where:{followerId:{in:[users[a],users[b]]}}})
    expect(edges.map(e=>[e.followerId,e.source])).toEqual([[users[a],'EXPLICIT']])
  })
}

test('DB-721–722 counter failure rolls back follow and retry writes once',async()=>{
  const target=users.Y
  await db.$executeRawUnsafe("CREATE FUNCTION m1_test_counter_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic'; END; $$")
  try {
    // The only interpolated value is the UUID of this synthetic fixture.
    if(!/^[0-9a-f-]{36}$/.test(target)) throw new Error('fixture UUID')
    await db.$executeRawUnsafe("CREATE TRIGGER m1_fail BEFORE UPDATE ON users FOR EACH ROW WHEN (NEW.id='"+target+"') EXECUTE FUNCTION m1_test_counter_failure()")
    await as('Z','post',followUrl('Y')).expect(500)
    expect(await db.follow.count({where:{followerId:users.Z}})).toBe(0)
  } finally {
    await db.$executeRawUnsafe('DROP TRIGGER IF EXISTS m1_fail ON users')
    await db.$executeRawUnsafe('DROP FUNCTION m1_test_counter_failure()')
  }
  await as('Z','post',followUrl('Y')).expect(200)
  await pairCounts('Z','Y')
})

test('COMMENT-022–025 INV-4–6 tombstone, depth, concurrent deletion and rollback',async()=>{
  const {p,c,r}=await createItem('PUBLIC')
  const reply=body=>as('B','post','/comments/'+c+'/replies').send(body)
  await reply({content:'wrong',postId:items.PRIVATE.p}).expect(400)
  await as('B','post','/comments/'+r+'/replies').send({content:'deep'}).expect(400)
  const results=await Promise.all([reply({content:'two'}),reply({content:'three'})])
  expect(results.map(x=>x.status)).toEqual([200,200])
  expect((await snapshot(p)).commentCount).toBe(4)
  const del=()=>as('A','delete','/comments/'+c)
  const deleted=await Promise.all([del(),del()])
  expect(deleted.map(x=>x.status).sort()).toEqual([200,404])
  const page=await as('C','get','/comments/post/'+p).expect(200)
  expect(page.body.data[0]).toMatchObject({isDeleted:true,replyCount:3})
  expect(page.body.data[0].author).toBeUndefined()
  expect((await as('C','get','/comments/'+c+'/replies')).body.data.length).toBe(3)
  await as('A','delete','/comments/'+r).expect(200)
  for(const out of results) await as('B','delete','/comments/'+out.body.data.id).expect(200)
  expect((await snapshot(p)).commentCount).toBe(0)
  expect((await db.comment.findUnique({where:{id:c}})).replyCount).toBe(0)
  await del().expect(404)
  await expect(db.comment.create({data:{postId:p,parentCommentId:r,userId:users.A,content:'nested'}})).rejects.toThrow()
  await expect(db.$transaction(async tx=>{
    await tx.comment.create({data:{postId:p,userId:users.A,content:'never'}})
    throw new Error('rollback')
  })).rejects.toThrow('rollback')
  expect((await snapshot(p))._count.comments).toBe(4)
})

test('block in both directions, no reconnection, personal erasure without source disclosure',async()=>{
  const {p,c}=await createItem('PUBLIC')
  const reply=await as('G','post','/comments/'+c+'/replies').send({content:'owned'}).expect(200)
  await as('A','patch','/users/me').send({friendListVisibility:'FRIENDS'}).expect(200)
  await as('G','get','/friends/user/'+users.A).expect(200)
  await as('C','get','/friends/user/'+users.A).expect(404)
  await as('G','put',blockUrl('A')).expect(200)
  for(const [a,b] of ['AG','GA']) {
    await as(a,'get','/users/'+users[b]).expect(404)
    await as(a,'post',followUrl(b)).expect(404)
    await as(a,'post',friendsUrl('request',b)).expect(404)
  }
  for(const path of ['/posts/'+p,'/comments/post/'+p,'/comments/'+c+'/replies']) await as('G','get',path).expect(404)
  await as('G','post','/comments/'+c+'/like').expect(404)
  await as('G','post','/posts/'+p+'/save').expect(404)
  const erased=await as('G','delete','/comments/'+reply.body.data.id).expect(200)
  expect(erased.body).toEqual({success:true,data:{success:true}})
  await as('G','delete',blockUrl('A')).expect(200)
  const profile=await as('G','get','/users/'+users.A).expect(200)
  expect(profile.body.data).toMatchObject({friendshipStatus:'NONE',isFollowing:false})
  await pairCounts('G','A')
})

test('status, default audience, reaction kinds, revoked access and DTO',async()=>{
  await as('J','post',followUrl('J')).expect(400)
  const post=await as('J','post','/posts').send({content:'default'}).expect(200)
  expect(post.body.data.visibility).toBe('FRIENDS')
  const path='/posts/'+post.body.data.id
  await as('K','post',friendsUrl('request','J')).expect(200)
  await as('J','post',friendsUrl('accept','K')).expect(200)
  for(const kind of ['LIKE','LOVE','SUPPORT']){
    await as('K','post',path+'/like').send({kind}).expect(200)
  }
  expect((await snapshot(post.body.data.id)).likeCount).toBe(1)
  await as('K','post',path+'/save').expect(200)
  await as('J','delete','/friends/'+users.K).expect(200)
  await as('K','get',path).expect(404)
  expect((await as('K','get','/posts/saved')).body.data).toEqual([])
  await db.user.update({where:{id:users.K},data:{status:'LOCKED'}})
  await as('K','get','/home').expect(401)
})

test('INV-1/2/3/11 actor snapshots and counters under contention',async()=>{
  const posted=await as('L','post','/posts').send({content:'synthetic',visibility:'PUBLIC'}).expect(200)
  const id=posted.body.data.id
  expect(Object.keys(posted.body.data.author).sort()).toEqual(['avatarUrl','badge','id','name','username'])
  const post='/posts/'+id
  const comment=await as('M','post','/comments/post/'+id).send({content:'ok'}).expect(200)
  expect(Object.keys(comment.body.data.author).sort()).toEqual(['avatarUrl','badge','badgeColor','color','id','initials','name','username'])
  const cid=comment.body.data.id
  for(const path of [post+'/like',post+'/save','/comments/'+cid+'/like']){
    await Promise.all(['N','N'].map(k=>as(k,'post',path).expect(200)))
  }
  const current=await snapshot(id)
  expect(current.likes.length).toBe(current.likeCount)
  expect(current.savedBy.length).toBeLessThanOrEqual(1)
  const child=await db.comment.findUnique({where:{id:cid},include:{likes:true}})
  expect(child.likeCount).toBe(child.likes.length)
  await as('M','post',post+'/save').expect(200)
  fieldsSafe((await as('M','get','/posts/saved')).body)
  await as('L','patch',post).send({visibility:'PRIVATE'}).expect(200)
  expect((await as('M','get','/posts/saved')).body.data).toEqual([])
  await as('M','post','/comments/'+cid+'/like').expect(404)
  await as('L','delete',post).expect(200)
  await as('L','get',post).expect(404)
  expect((await db.user.findUnique({where:{id:users.L}})).postsCount).toBe(0)
},20000)

test('unknown legacy follows survive unfriend, constraints reject invalid edges',async()=>{
  const a=users.O,b=users.P
  await db.follow.create({data:{followerId:a,followingId:b}})
  await as('O','post',friendsUrl('request','P')).expect(200)
  await as('P','post',friendsUrl('accept','O')).expect(200)
  await as('P','delete','/friends/'+a).expect(200)
  expect(await db.follow.findFirst({where:{followerId:a,followingId:b}})).toMatchObject({source:'UNKNOWN',suppressed:false})
  await expect(db.friendRequest.create({data:{senderId:a,receiverId:a,status:'ACCEPTED'}})).rejects.toThrow()
  await expect(db.friendRequest.create({data:{senderId:a,receiverId:b,status:'INVALID'}})).rejects.toThrow()
  await pairCounts('O','P')
})

test('comment creation rolls back on post counter failure',async()=>{
  const {p}=await createItem('PUBLIC')
  if (!/^[0-9a-f-]{36}$/.test(p)) throw new Error('fixture UUID')
  const before=await snapshot(p)
  await db.$executeRawUnsafe("CREATE FUNCTION m1_post_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic'; END; $$")
  try {
    await db.$executeRawUnsafe("CREATE TRIGGER m1_fail BEFORE UPDATE ON posts FOR EACH ROW WHEN (NEW.id='"+p+"') EXECUTE FUNCTION m1_post_failure()")
    await as('B','post','/comments/post/'+p).send({content:'must roll back'}).expect(500)
    expect(await snapshot(p)).toEqual(before)
  } finally {
    await db.$executeRawUnsafe('DROP TRIGGER IF EXISTS m1_fail ON posts')
    await db.$executeRawUnsafe('DROP FUNCTION m1_post_failure()')
  }
})

test('DB-716 INV-13 concurrent disjoint updates retain both fields', async()=>{
  const created=await as('Q','post','/posts').send({content:'old',visibility:'PUBLIC'}).expect(200)
  const id=created.body.data.id
  const patch=data=>as('Q','patch','/posts/'+id).send(data).expect(200)
  await Promise.all([patch({content:'new'}),patch({visibility:'FRIENDS'})])
  expect(await snapshot(id)).toMatchObject({content:'new',visibility:'FRIENDS'})
})

test('DB-717 two comment authors commit without counter drift',async()=>{
  const {p}=await createItem('PUBLIC')
  const post = user => as(user,'post','/comments/post/'+p).send({content:'concurrent'}).expect(200)
  await Promise.all([post('X'),post('Y')])
  expect((await snapshot(p)).commentCount).toBe(4)
})
