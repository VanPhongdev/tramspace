import { z } from 'zod'
import routes from './routes.js'

const uuid = z.uuid(),
  name = z
    .string()
    .trim()
    .min(2)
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
const text = z.string().trim().max(5000),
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
export const lists = [6, 21, 27, 35, 36, 38, 45, 48]
export const keyed = [22, 23, 37, 39, 49]
export function body(n, legacy) {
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
      22: schema({ ...post, ...(legacy ? {} : { audience }) }),
      23: legacy
        ? schema({})
        : schema({
            draftId: uuid,
            purpose: z.enum(['POST', 'AVATAR', 'COVER']),
            files: z.array(image).min(1).max(10),
          }),
      29: patch({ ...post, version: ver }),
      31: reaction,
      32: legacy ? toggle : schema({}),
      33: reaction,
      34: legacy ? toggle : schema({}),
      37: schema(legacy ? { content: comment } : { text: comment }),
      39: schema(legacy ? { content: comment, postId: uuid.optional() } : { text: comment }),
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
  const num = z.string().regex(/^\d{1,7}$/)
  if (n === 23 && legacy)
    return schema({ folder: z.enum(['tramspace/avatars', 'tramspace/covers', 'tramspace/posts']).optional() })
  return schema(
    lists.includes(n)
      ? {
          limit: num.refine((x) => +x >= 1 && +x <= 30).optional(),
          ...(legacy
            ? { offset: num.optional() }
            : { cursor: z.string().max(2048).optional(), sort: z.literal('newest').optional() }),
        }
      : {},
  )
}
export const publicIds = [1, 2, 3, 9, 10, 11, 12, 13]
export const success = (n, legacy) =>
  n === 1 || (!legacy && [22, 23, 37, 39, 49].includes(n)) ? 201 : [10, 12].includes(n) ? 202 : 200
const json = (s) => z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' })
export const spec = {
  openapi: '3.1.0',
  info: { title: 'TramSpace', version: '1.0.0' },
  components: {
    securitySchemes: {
      access: { type: 'http', scheme: 'bearer' },
      refresh: { type: 'apiKey', in: 'cookie', name: 'refreshToken' },
    },
  },
  paths: {},
}
const fields = {
  AccountState: 'state nextAction challengeId?',
  SessionGrant: 'accessToken expiresAt sessionId self',
  Session: 'id deviceLabel lastActiveAt expiresAt current',
  Self: 'id name email handle verified profile settings version',
  Profile: 'id handle name avatarRef coverRef bio links?',
  Actor: 'id handle name avatarRef',
  Post: 'id author text assets audience createdAt counts viewerState version',
  Comment: 'id postId parentId state author? text? replyCount version',
  Ack: 'ok',
  Csrf: 'csrfToken',
  Receipt: 'accepted opaqueRequestId nextAction',
  Asset: 'id kind state dimensions version',
  UploadGrant: 'draftId reservations',
  Request: 'id from to state version',
  Relationship: 'userId friendshipState following explicitFollow',
  ReactionSummary: 'byType total mine',
}
const typeOf = (k) =>
  ['ok', 'current', 'verified', 'accepted', 'following', 'explicitFollow'].includes(k)
    ? 'boolean'
    : ['profile', 'settings', 'author', 'counts', 'viewerState', 'dimensions', 'byType', 'self'].includes(k)
      ? 'object'
      : ['links', 'assets', 'reservations'].includes(k)
        ? 'array'
        : ['total', 'version', 'replyCount'].includes(k)
          ? 'integer'
          : ['handle', 'avatarRef', 'coverRef', 'parentId', 'bio', 'mine'].includes(k)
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
for (const [n, method, path, dto] of routes) {
  if (!path.startsWith('/api/v1/')) continue
  const url = path.replace(/:(\w+)/g, '{$1}')
  const params = [...path.matchAll(/:(\w+)/g)].map(([, name]) => ({
    name,
    in: 'path',
    required: true,
    schema: { type: 'string', ...(name === 'handle' ? {} : { format: 'uuid' }) },
  }))
  for (const [name, schema] of Object.entries(json(query(n, false)).properties))
    params.push({ name, in: 'query', schema })
  for (const name of keyed.includes(n)
    ? ['Idempotency-Key']
    : [2, 3].includes(n)
      ? ['X-CSRF-Token', 'Origin']
      : [])
    params.push({ name, in: 'header', required: true, schema: { type: 'string' } })
  const input = json(body(n, false))
  const ref = { $ref: '#/components/schemas/' + dto.replace('[]', '') }
  const op = {
    operationId: 'V' + String(n).padStart(3, '0'),
    parameters: params,
    security: n === 3 ? [{ refresh: [] }] : publicIds.includes(n) ? [] : [{ access: [] }],
    responses: {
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
