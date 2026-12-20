import axios from 'axios'

const API_ROOT = import.meta.env.VITE_API_URL?.replace(/\/+$/, '') || ''

const api = axios.create({
  baseURL: API_ROOT,
  withCredentials: true,
})

localStorage.removeItem('tramspace_access_token')
let viewer,
  access = null,
  refreshing
export function setAccessToken(value) {
  access = value
}
export function getAccessToken() {
  return access
}
async function withCsrf(path, data) {
  const r = await api.get('/api/v1/auth/csrf')
  return api.post(path, data, { headers: { 'X-CSRF-Token': r.data.data.csrfToken } })
}
function refresh() {
  if (!refreshing) {
    const run = async () => {
      if (localStorage.getItem('tramspace_logout')) throw Error('Logged out')
      let result
      try {
        result = await withCsrf('/api/v1/auth/refresh')
      } catch (error) {
        if ([401, 403].includes(error.response?.status)) {
          access = null
          if (viewer) window.dispatchEvent(new Event('session-ended'))
        }
        throw error
      }
      if (localStorage.getItem('tramspace_logout')) throw Error('Logged out')
      if (viewer && result.data.data.self?.id !== viewer) {
        window.dispatchEvent(new Event('session-ended'))
        throw Error('Session changed')
      }
      viewer = result.data.data.self?.id
      access = result.data.data.accessToken
      return result.data
    }
    refreshing = (navigator.locks ? navigator.locks.request('tramspace-refresh', run) : run()).finally(() => {
      refreshing = null
    })
  }
  return refreshing
}
api.interceptors.request.use((config) => {
  if (config.viewer !== undefined && config.viewer !== viewer) throw Error('Session changed')
  config.viewer = viewer
  if (
    access &&
    (!config.url.includes('/auth/') || config.url === '/api/auth/me' || config.url.includes('/auth/oauth/'))
  )
    config.headers.Authorization = 'Bearer ' + access
  if (config.method === 'post' && !config.headers['Idempotency-Key'])
    config.headers['Idempotency-Key'] = crypto.randomUUID()
  return config
})
function mediaPaths(value) {
  if (Array.isArray(value)) return value.map(mediaPaths)
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (['avatarUrl', 'coverUrl', 'images'].includes(key)) {
        const resolve = (url) => (url?.startsWith('/api/v1/assets/') ? API_ROOT + url : url)
        value[key] = Array.isArray(item) ? item.map(resolve) : resolve(item)
      } else mediaPaths(item)
    }
  }
  return value
}
api.interceptors.response.use(
  (res) => {
    if (res.config?.viewer !== undefined && res.config.viewer !== viewer) throw Error('Session changed')
    mediaPaths(res.data)
    return res
  },
  async (err) => {
    const c = err.config
    if (
      err.response?.status !== 401 ||
      !c ||
      c._retry ||
      c.url.includes('/sessions/current') ||
      c.url.endsWith('/password') ||
      /\/auth\/(?!me)/.test(c.url)
    )
      throw err
    c._retry = true
    if (!access || c.headers.Authorization === 'Bearer ' + access) await refresh()
    return api(c)
  },
)
async function upload(files, purpose = 'POST', progress) {
  if (!files.length) return []
  if (files.length > 10) throw Error('Tối đa 10 ảnh')
  const owner = viewer
  const draftId = crypto.randomUUID()
  const metadata = []
  for (const f of files) {
    if (!f.size || !['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 8388608)
      throw Error('Ảnh không hợp lệ')
    const bitmap = await createImageBitmap(f, { imageOrientation: 'none' }).catch(() => {
      throw Object.assign(Error('image'), { invalidPhoto: true })
    })
    const { width, height } = bitmap
    bitmap.close()
    if (width > 4096 || height > 4096) throw Object.assign(Error('image'), { invalidPhoto: true })
    metadata.push({ clientFileId: crypto.randomUUID(), width, height, mime: f.type, size: f.size })
  }
  const r = await api.post('/api/v1/uploads', { purpose, draftId, files: metadata }, { viewer: owner })
  if (r.data?.data?.assets?.length !== files.length) throw Error('Thiếu lượt tải ảnh')
  const ids = []
  for (const [i, { id }] of r.data.data.assets.entries()) {
    if (!id) throw Error('Thiếu mã ảnh')
    const confirmed = await api.post('/api/v1/assets/' + id + '/confirm', files[i], {
      viewer: owner,
      headers: { 'Content-Type': 'application/octet-stream' },
    })
    if (confirmed.data?.data?.id !== id || confirmed.data.data.state !== 'READY')
      throw Error('Chưa xác nhận ảnh')
    ids.push(id)
    progress?.(ids.length)
  }
  return ids
}
// Convenience API wrapper
const apiMethods = {
  oauth: (provider, data) => withCsrf('/api/v1/auth/oauth/' + provider + '/start', data),
  register: (payload) => api.post('/api/v1/auth/register', payload).then((r) => r.data),
  login: async (payload) => {
    const resp = await withCsrf('/api/v1/auth/login', payload)
    const token = resp?.data?.data?.accessToken
    localStorage.removeItem('tramspace_logout')
    viewer = resp.data.data.self.id
    if (token) setAccessToken(token)
    return resp.data
  },
  refresh,
  logout: async () => {
    localStorage.setItem('tramspace_logout', '1')
    access = null
    viewer = undefined
    const r = await api.get('/api/v1/auth/csrf')
    await api.delete('/api/v1/sessions/current', { headers: { 'X-CSRF-Token': r.data.data.csrfToken } })
  },
  requestCode: (email, reset) =>
    api.post('/api/v1/auth/' + (reset ? 'recovery' : 'verification'), { email }).then((r) => r.data.data),
  confirmCode: (data, reset) =>
    api.post('/api/v1/auth/' + (reset ? 'recovery' : 'verification') + '/confirm', data),
  upload,
  async createPost(text, files = [], audience = 'FRIENDS', progress, attempt = {}) {
    const assetIds = (attempt.ids ??= await upload(files, 'POST', progress))
    attempt.key ??= crypto.randomUUID()
    return (
      await api.post(
        '/api/v1/posts',
        { text, audience, assetIds },
        { headers: { 'Idempotency-Key': attempt.key } },
      )
    ).data.data
  },
  active() {
    return !!access
  },
  clear() {
    access = null
    viewer = undefined
  },
  raw: api,
}
export default apiMethods
