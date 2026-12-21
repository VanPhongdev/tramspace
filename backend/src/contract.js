import { z } from 'zod'
import routes from './routes.js'

const uuid = z.uuid(),
  name = z
    .string()
    .trim()
    .min(2)
    .normalize()
    .max(50)
    .regex(/^[\p{L}\p{M}]+(?: [\p{L}\p{M}]+)*$/u)
const username = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_]{3,30}$/)
  .toLowerCase()
const email = z.string().trim().pipe(z.email().max(255).toLowerCase())
const password = z
  .string()
  .refine(
    (v) => [...v].length >= 12 && [...v].length <= 64 && Buffer.byteLength(v) <= 72,
    'Mật khẩu 12–64 ký tự, tối đa 72 byte',
  )
const birth = z.iso.date().refine((v) => {
  const now = new Date()
  return (
    Number(v.slice(0, 4)) >= 1900 && v <= String(now.getUTCFullYear() - 13) + now.toISOString().slice(4, 10)
  )
}, 'Ngày sinh không hợp lệ hoặc chưa đủ 13 tuổi')
const audience = z.enum(['PRIVATE', 'PUBLIC', 'FRIENDS'])
const kind = z.enum(['LIKE', 'LOVE', 'SUPPORT'])
const text = z.string().trim().normalize().max(5000),
  comment = z.string().trim().min(1).max(2000)
const version = z.int().positive()
const assetIds = z
  .array(uuid)
  .max(10)
  .refine((ids) => new Set(ids).size === ids.length)
const image = z.strictObject({
  clientFileId: z.string().min(1).max(100),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  size: z.int().min(1).max(8388608),
  width: z.int().min(1).max(4096),
  height: z.int().min(1).max(4096),
})
const schema = z.strictObject
const patch = (shape) => schema(shape).refine((d) => Object.keys(d).some((k) => k !== 'version'))
export const lists = [
  77, 84, 86, 87, 90, 91, 92, 93, 94, 95, 99, 104, 106, 108, 115, 118, 119, 121, 135, 6, 21, 27, 35, 36, 38,
  45, 48, 54, 57, 60, 66, 68, 69, 73, 126, 128,
]
export const keyed = [136, 137, 88, 22, 23, 37, 39, 49, 42, 67, 72]
export function body(n, legacy) {
  const title = z.string().trim().min(2).max(100)
  const group = { name: title, description: z.string().trim().max(1000), mode: z.enum(['OPEN', 'APPROVAL']) }
  const event = {
    communityId: uuid.optional(),
    name: title,
    location: title,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    zone: z
      .string()
      .max(80)
      .refine((x) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: x })
          return true
        } catch {
          return false
        }
      }),
    audience,
  }
  const ver = legacy ? version.optional() : version
  const post = {
    assetIds: assetIds.optional(),
    ...(legacy
      ? { content: text.optional(), visibility: audience.optional() }
      : { text: text.optional(), audience: audience.optional() }),
  }
  const photo = schema({ assetId: uuid, version: ver })
  const toggle = schema({ kind: kind.optional() })
  const reaction = schema({ type: kind })
  const profile = {
    ...(legacy ? { displayName: name.optional() } : { name: name.optional() }),
    username: username.optional(),
    version: ver,
    bio: z.string().trim().max(500).optional(),
    links: z
      .array(z.url({ protocol: /^https$/ }).max(2048))
      .max(5)
      .optional(),
    linksPublic: z.boolean().optional(),
    friendListVisibility: audience.optional(),
    defaultAudience: audience.optional(),
    presenceEnabled: z.boolean().optional(),
    gender: z.int().min(0).max(2).nullable().optional(),
    dateOfBirth: birth.optional(),
    avatarAssetId: uuid.nullable().optional(),
    coverAssetId: uuid.nullable().optional(),
    ...Object.fromEntries(
      ['hometown', 'currentLocation', 'occupation', 'major'].map((k) => [
        k,
        z
          .string()
          .trim()
          .max(['occupation', 'major'].includes(k) ? 100 : 150)
          .optional(),
      ]),
    ),
  }
  return (
    {
      1: schema({
        email,
        password,
        username: username.optional(),
        ...(legacy
          ? { displayName: name, confirmPassword: z.string(), dateOfBirth: birth }
          : { name, dateOfBirth: birth.optional() }),
        gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
      }).refine((v) => !legacy || v.password === v.confirmPassword, {
        path: ['confirmPassword'],
        message: 'Mật khẩu không khớp',
      }),
      2: schema({
        email,
        password: z
          .string()
          .min(1)
          .refine((v) => Buffer.byteLength(v) <= 72),
        remember: z.boolean().optional(),
      }),
      10: schema({ email }),
      11: schema({ challengeId: uuid, code: z.string().regex(/^\d{6}$/) }),
      12: schema({ email }),
      13: schema({
        token: z
          .string()
          .regex(/^[\da-f-]{36}\.[\w-]{43}$/)
          .refine((t) => uuid.safeParse(t.split('.')[0]).success),
        newPassword: password,
      }),
      15: patch(profile),
      16: schema({ ...(legacy ? { username } : { handle: username }), version: ver }),
      17: photo,
      18: photo,
      22: schema({ ...post, ...(legacy ? {} : { audience, groupId: uuid.optional() }) }),
      23: legacy
        ? schema({})
        : schema({
            draftId: uuid,
            purpose: z.enum(['POST', 'STORY', 'AVATAR', 'COVER']),
            files: z.array(image).min(1).max(10),
          }),
      29: patch({ ...post, version: ver }),
      31: reaction,
      32: legacy ? toggle : schema({}),
      33: reaction,
      34: legacy ? toggle : schema({}),
      37: schema(legacy ? { content: comment } : { text: comment }),
      39: schema(legacy ? { content: comment, postId: uuid.optional() } : { text: comment }),
      41: schema({ text: comment, version }),
      42: schema({ audience, note: z.string().trim().max(500).optional() }),
      59: patch({
        presence: z.boolean().optional(),
        friendList: audience.optional(),
        defaultAudience: audience.optional(),
        version,
      }),
      62: patch({ locale: z.enum(['vi', 'en']).optional(), notifications: z.boolean().optional(), version }),
      67: schema({
        targetType: z.enum(['USER', 'COMMENT', 'POST', 'SHARE']),
        targetId: uuid,
        reason: z.enum(['SPAM', 'ABUSE', 'FRAUD', 'OTHER']),
        note: z.string().trim().max(500).optional(),
      }),
      112: schema({
        intent: z.enum(['login', 'link']),
        acceptTermsAndAge: z.literal(true).optional(),
        currentPassword: z.string().min(1).max(128).optional(),
      }),
      114: schema({ currentPassword: z.string().min(1).max(128) }),
      76: schema({
        audience,
        caption: z.string().trim().max(250).default(''),
        assetId: uuid.optional(),
        clipId: uuid.optional(),
      }).refine((x) => !!x.assetId !== !!x.clipId),
      81: schema({ version: version.optional() }),
      83: schema({
        audience,
        caption: z.string().trim().max(250).optional(),
        text: z.string().trim().max(250).optional(),
        assetId: uuid.optional(),
        clipId: uuid.optional(),
      }).refine((x) => !!x.clipId !== !!x.assetId),
      130: schema({
        purpose: z.enum(['STORY', 'REEL']).optional(),
        mime: z.enum(['video/mp4', 'video/webm']),
        size: z.int().min(12).max(209715200),
      }),
      85: schema({ userId: uuid }),
      88: schema({
        clientId: uuid.optional(),
        resourceRef: uuid.optional(),
        text: z.string().trim().min(1).max(4000).optional(),
      }).refine((x) => !!x.text || !!x.resourceRef),
      89: schema({ throughSeq: z.int().positive() }),
      98: schema(group),
      101: schema({
        ...schema(group).partial().shape,
        ownerId: uuid.optional(),
        version,
        closed: z.boolean().optional(),
      }),
      105: schema({
        version: version.optional(),
        action: z.enum(['APPROVE', 'REMOVE', 'PROMOTE', 'DEMOTE']),
      }),
      107: schema(event),
      110: schema({ ...schema(event).partial().shape, version, cancelled: z.boolean().optional() }),
      111: schema({ state: z.enum(['GOING', 'INTERESTED', 'DECLINED']) }),
      117: schema({
        version,
        currentPassword: z.string().min(1).max(128),
        reason: z.string().trim().min(3).max(500),
        status: z.enum(['ACTIVE', 'LOCKED', 'DISABLED']),
      }),
      136: schema({
        targetId: uuid,
        role: z.enum(['USER_ADMIN', 'MODERATOR', 'ANALYST', 'REVIEWER']),
        expiresAt: z.iso.datetime(),
        reason: z.string().trim().min(3).max(500),
        currentPassword: z.string().min(1).max(128),
      }),
      137: schema({
        action: z.enum(['APPROVE', 'REVOKE']),
        reason: z.string().trim().min(3).max(500),
        currentPassword: z.string().min(1).max(128),
      }),
      134: schema({ clipId: uuid, version }),
      133: schema({ reason: z.string().trim().min(3).max(500), version }),
      120: schema({
        action: z.literal('RESTORE').optional(),
        version,
        currentPassword: z.string().min(1).max(128),
        reason: z.string().trim().min(3).max(500),
      }),
      71: schema({ version }),
      72: schema({
        action: z.enum(['DISMISS', 'DUPLICATE', 'RESTRICT', 'ESCALATE']),
        reason: z.string().trim().min(3).max(500),
        version,
        assigneeId: uuid.optional(),
        duplicateId: uuid.optional(),
      }),
      75: schema({ throughSeq: z.int().positive() }),
      63: schema({
        currentPassword: z
          .string()
          .min(1)
          .refine((x) => Buffer.byteLength(x) <= 72),
        newPassword: password,
      }),
      49: schema(legacy ? {} : { userId: uuid }),
    }[n] || schema({})
  )
}
export function query(n, legacy) {
  if (n === 113)
    return schema({
      state: z.string().min(40).max(100),
      code: z.string().min(1).max(4096),
      scope: z.string().optional(),
      authuser: z.string().optional(),
      prompt: z.string().optional(),
      hd: z.string().optional(),
      iss: z.string().optional(),
    })
  if (n === 122)
    return schema({
      from: z.iso.datetime().optional(),
      to: z.iso.datetime().optional(),
      zone: z
        .string()
        .max(80)
        .refine((x) => {
          try {
            new Intl.DateTimeFormat('en', { timeZone: x })
            return true
          } catch {
            return false
          }
        })
        .optional(),
    })
  if (n === 97)
    return schema({
      stream: z.literal('viewer').optional(),
      afterSeq: z
        .string()
        .regex(/^\d{1,10}$/)
        .optional(),
      after: z
        .string()
        .regex(/^\d{1,10}$/)
        .optional(),
    })
  const num = z.string().regex(/^\d{1,7}$/)
  if (n === 23 && legacy)
    return schema({ folder: z.enum(['tramspace/avatars', 'tramspace/covers', 'tramspace/posts']).optional() })
  return schema(
    lists.includes(n)
      ? {
          ...{
            87: {
              afterSeq: z
                .string()
                .regex(/^\d{1,10}$/)
                .optional(),
            },
            93: { topicId: uuid.optional() },
            104: { status: z.enum(['PENDING', 'ACTIVE']).optional() },
            108: { from: z.iso.datetime().optional(), to: z.iso.datetime().optional() },
            91: { q: z.string().trim().max(64).optional() },
            94: { window: z.enum(['24h', '7d']).optional(), period: z.enum(['24h', '7d']).optional() },
            115: {
              q: z.string().trim().max(50).optional(),
              status: z.enum(['ACTIVE', 'LOCKED', 'DISABLED', 'PENDING_EMAIL']).optional(),
            },
            54: { direction: z.enum(['incoming', 'outgoing']), userId: uuid.optional() },
            57: { direction: z.enum(['followers', 'following']) },
            60: { q: z.string().trim().min(1).max(100), type: z.enum(['people', 'posts']) },
            69: { status: z.enum(['OPEN', 'CLAIMED', 'ESCALATED', 'CLOSED']).optional() },
            73: { after: num.optional() },
          }[n],
          limit: num.refine((x) => +x >= 1 && +x <= 30).optional(),
          ...(legacy
            ? { offset: num.optional() }
            : { cursor: z.string().max(2048).optional(), sort: z.literal('newest').optional() }),
        }
      : {},
  )
}
export const publicIds = [82, 112, 113, 1, 2, 3, 9, 10, 11, 12, 13]
export const success = (n, legacy) =>
  n === 1 || (!legacy && [22, 23, 37, 39, 49, 42, 67, 72, 76, 83, 130, 136, 137, 88, 98, 107].includes(n))
    ? 201
    : [10, 12].includes(n)
      ? 202
      : 200
const json = (s) => z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' })
export const spec = {
  openapi: '3.1.0',
  info: { title: 'TramSpace', version: '1.3.0' },
  components: {
    securitySchemes: {
      access: { type: 'http', scheme: 'bearer' },
      refresh: { type: 'apiKey', in: 'cookie', name: 'refreshToken' },
    },
  },
  paths: {},
}
const fields = {
  Conversation: 'id peer unread readThrough',
  GrantEvent: 'id requestId actorId targetId role action reason expiresAt? createdAt',
  Message: 'id senderId conversationId seq text createdAt resourceRef? unavailable?',
  Presence: 'id online',
  Sync: 'throughSeq reset changes hasMore?',
  OAuthStart: 'url',
  Story: 'id owner caption audience expiresAt assetId? clipId?',
  AssetStatus: 'id state mime',
  Topic: 'id name',
  Trend: 'id name authors posts',
  Candidate: 'id displayName username avatarUrl',
  Community: 'id name mode description ownerId version closed',
  Membership: 'id userId role state',
  Event: 'id ownerId name location startsAt endsAt zone version audience cancelled communityId?',
  Attendance: 'id state',
  ManagedUser: 'id status version createdAt displayName username',
  Change: 'id actorId targetId reason previous status createdAt',
  ReviewItem: 'id action version createdAt reportId reviewerId reason report',
  Metrics: 'active? posts? reports?',
  Share: 'id actor sourceId audience note? createdAt',
  ReportReceipt: 'id state createdAt',
  Report: 'id state version targetType targetId reason createdAt assigneeId? note? actions?',
  Decision: 'id action version createdAt',
  Notification: 'id kind seq actor read createdAt postId? shareId?',
  Block: 'id name',
  SearchResult: 'id name? handle? avatarRef? actor? snippet?',
  Settings: 'locale notifications version canReview roles? identities?',
  Privacy: 'presence friendList defaultAudience version',
  AccountState: 'state nextAction challengeId? resendAt? serverTime?',
  SessionGrant: 'accessToken expiresAt sessionId self',
  Session: 'id deviceLabel lastActiveAt expiresAt current',
  Self: 'id name email handle verified profile settings version',
  Profile: 'id handle name avatarRef coverRef bio links?',
  Actor: 'id handle name avatarRef',
  Post: 'id author text assets audience createdAt counts viewerState version groupId? clipId?',
  Comment: 'id postId parentId state author? text? replyCount version',
  Ack: 'ok',
  Csrf: 'csrfToken',
  Receipt: 'accepted opaqueRequestId nextAction resendAt serverTime',
  Asset: 'id kind state dimensions version',
  UploadGrant: 'draftId reservations',
  Request: 'id from to state version actor?',
  Relationship: 'userId friendshipState following explicitFollow',
  ReactionSummary: 'byType total mine',
}
const typeOf = (k) =>
  [
    'unavailable',
    'presence',
    'hasMore',
    'reset',
    'online',
    'closed',
    'cancelled',
    'read',
    'notifications',
    'canReview',
    'ok',
    'current',
    'verified',
    'accepted',
    'following',
    'explicitFollow',
  ].includes(k)
    ? 'boolean'
    : [
          'actor',
          'profile',
          'settings',
          'author',
          'counts',
          'viewerState',
          'dimensions',
          'owner',
          'peer',
          'byType',
          'report',
          'self',
        ].includes(k)
      ? 'object'
      : ['changes', 'roles', 'identities', 'links', 'assets', 'reservations', 'actions'].includes(k)
        ? 'array'
        : [
              'seq',
              'total',
              'version',
              'replyCount',
              'readThrough',
              'throughSeq',
              'unread',
              'active',
              'authors',
              'posts',
              'reports',
            ].includes(k)
          ? 'integer'
          : [
                'clipId',
                'groupId',
                'communityId',
                'assetId',
                'expiresAt',
                'postId',
                'shareId',
                'assigneeId',
                'note',
                'handle',
                'avatarRef',
                'displayName',
                'username',
                'avatarUrl',
                'coverRef',
                'parentId',
                'bio',
                'mine',
              ].includes(k)
            ? ['string', 'null']
            : 'string'
spec.components.schemas = Object.fromEntries(
  Object.entries(fields).map(([name, value]) => {
    const keys = value.split(' ')
    return [
      name,
      {
        type: 'object',
        required: keys.filter((k) => !k.endsWith('?')),
        properties: Object.fromEntries(
          keys.map((raw) => {
            const k = raw.replace('?', '')
            return [k, { type: typeOf(k) }]
          }),
        ),
      },
    ]
  }),
)
const schemas = spec.components.schemas
schemas.Sync.properties.changes.items = {
  type: 'object',
  required: ['seq', 'topic'],
  properties: { seq: { type: 'integer' }, topic: { type: 'string' } },
}
schemas.ReviewItem.properties.report = {
  type: 'object',
  required: ['targetType', 'targetId', 'state', 'version'],
  properties: {
    targetType: { type: 'string' },
    targetId: { type: 'string', format: 'uuid' },
    state: { type: 'string' },
    version: { type: 'integer' },
  },
}
schemas.Metrics.additionalProperties = false
for (const item of Object.values(schemas.Metrics.properties)) item.minimum = 5
schemas.OAuthStart.properties.url.format = 'uri'
for (const [n, method, path, dto] of routes) {
  if (!path.startsWith('/api/v1/')) continue
  const url = path.replace(/:(\w+)/g, '{$1}')
  const params = [...path.matchAll(/:(\w+)/g)].map(([, name]) => ({
    name,
    in: 'path',
    required: true,
    schema: {
      type: 'string',
      ...(name === 'provider' ? { enum: ['google', 'github'] } : name === 'handle' ? {} : { format: 'uuid' }),
    },
  }))
  for (const [name, schema] of Object.entries(json(query(n, false)).properties))
    params.push({
      name,
      in: 'query',
      required: json(query(n, false)).required?.includes(name) ?? false,
      schema,
    })
  for (const name of keyed.includes(n)
    ? ['Idempotency-Key']
    : [2, 3, 112].includes(n)
      ? ['X-CSRF-Token', 'Origin']
      : [])
    params.push({ name, in: 'header', required: n !== 88, schema: { type: 'string' } })
  const input = json(body(n, false))
  const ref = { $ref: '#/components/schemas/' + dto.replace('[]', '') }
  const op = {
    description: {
      41: 'Author with source access and current version',
      42: 'Readable source. Audience intersects source on every read',
      43: 'Share owner',
      44: 'Source and share audiences',
      54: 'Own pending requests',
      57: 'Own edges',
      58: 'Own privacy',
      59: 'Owner with matching version',
      60: 'Active viewer, policy before pagination',
      61: 'Own preferences and current reviewer eligibility',
      62: 'Owner with matching version',
      66: 'Own blocks only',
      67: 'Visible target, no self reporting',
      68: 'Reporter only',
      69: 'Active CORE reviewer, excluding involved parties',
      70: 'Eligible reviewer, no elevation of source access',
      71: 'Eligible reviewer and version, exclusive claim',
      72: 'Assigned reviewer only, active grant and version',
      73: 'Recipient only. meta.unread after current policy checks',
      74: 'Visible notification, recipient only',
      75: 'Visible notifications for recipient up to sequence',
      80: 'Owner-only processing status. Does not grant access to bytes.',
      81: 'Reserve a new clip for a failed upload.',
      94: 'Ordered topic IDs retained for 15 minutes. Eligibility and aggregate counts are live. Restart on expired snapshot (409).',
      95: 'Eligible candidates only. Display name, handle and avatar may be null.',
      97: 'Refresh resources under current policy on reset. Otherwise consume changes through the last returned seq before requesting more.',
      112: 'Navigate to url. Google login with acceptTermsAndAge permits first-time registration. Linking requires Bearer and current password. Use browser preSession from csrf.',
      113: 'Single-use provider state and oauthBrowser cookie. Redirects to configured client.',
      115: 'USER_ADMIN. Account projection, no email or credentials.',
      116: 'USER_ADMIN. Single account projection.',
      117: 'Returns the committed change. Read V116 for current account state.',
      118: 'Account changes for the target, newest first.',
      119: 'Independent moderation queue. Includes report summary.',
      121: 'Independent moderation audit with report summary.',
      122: 'ANALYST. Counts by createdAt in [from,to). UTC instants. Counts below five are omitted.',
      134: 'Author only. Atomically replace with an unattached READY clip under matching post version.',
      135: 'GRANT_ADMIN only. Immutable chronological audit, newest first.',
      136: 'GRANT_ADMIN proposes a time-bound role for another verified user. Requires reauthentication.',
      137: 'Independent approval or immediate revocation by a GRANT_ADMIN. Requires reauthentication.',
      126: 'Current share and source access',
      127: 'Own bookmark only, independent of source access',
      128: 'Visible comment and source',
      129: 'Remove own inaccessible bookmarks only',
    }[n],
    operationId: 'V' + String(n).padStart(3, '0'),
    parameters: params,
    security: n === 3 ? [{ refresh: [] }] : publicIds.includes(n) ? [] : [{ access: [] }],
    responses: {
      ...Object.fromEntries(
        [400, 401, 403, 404, 409, 422, 429, 503].map((code) => [
          code,
          { description: 'Structured error · ' + code },
        ]),
      ),
      [success(n, false)]: {
        description: dto,
        content:
          n === 26
            ? { 'image/webp': {} }
            : {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['data', 'meta'],
                    properties: {
                      data: dto.endsWith('[]') ? { type: 'array', items: ref } : ref,
                      meta: { type: 'object' },
                    },
                  },
                },
              },
      },
      default: { description: 'error.code, messageKey, fields, requestId' },
    },
  }
  op.responses[429].headers = {
    'Retry-After': {
      description: 'Remaining wait in seconds, rounded up',
      schema: { type: 'integer', minimum: 1 },
    },
    ...([1, 10, 12].includes(n)
      ? {
          'X-Resend-At': {
            description: 'Present for a delivery cooldown',
            schema: { type: 'string', format: 'date-time' },
          },
        }
      : {}),
  }
  if (n === 112) op.security = [{}, { access: [] }]
  if (n === 113) {
    delete op.responses[200]
    op.responses[303] = {
      description: 'Redirect to configured client',
      headers: { Location: { required: true, schema: { type: 'string', format: 'uri' } } },
    }
    params.push({ name: 'oauthBrowser', in: 'cookie', required: true, schema: { type: 'string' } })
  }
  if (n === 82) {
    params.push(
      ...['X-Cld-Timestamp', 'X-Cld-Signature'].map((name) => ({
        name,
        in: 'header',
        required: true,
        schema: { type: 'string' },
      })),
    )
    op.requestBody = { required: true, content: { 'application/json': { schema: { type: 'object' } } } }
  }
  if (n === 131) op.requestBody = { required: true, content: { 'video/mp4': {}, 'video/webm': {} } }
  if (n === 132) {
    op.security = [{ access: [] }, { refresh: [] }]
    op.responses[200] = { description: 'Video', content: { 'video/mp4': {}, 'video/webm': {} } }
    op.responses[206] = op.responses[200]
  }
  if (n === 26) {
    op.responses[206] = { description: 'Single byte range', content: { 'image/webp': {} } }
    params.push({ name: 'Range', in: 'header', schema: { type: 'string' } })
  }
  if ([4, 26].includes(n)) op.security = [{ access: [] }, { refresh: [] }]
  if (n === 4)
    op.description =
      'Cookie logout requires Origin and X-CSRF-Token. A valid Bearer token also authorizes logout.'
  if (n === 24) op.requestBody = { required: true, content: { 'application/octet-stream': {} } }
  else if (Object.keys(input.properties).length)
    op.requestBody = { required: true, content: { 'application/json': { schema: input } } }
  ;(spec.paths[url] ??= {})[method.toLowerCase()] = op
}
