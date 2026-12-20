import axios from 'axios'

const API_ROOT = import.meta.env.VITE_API_URL?.replace(/\/+$/, '') || ''

const api = axios.create({
  baseURL: API_ROOT,
  withCredentials: true,
})

localStorage.removeItem('tramspace_access_token')
let access = null,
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
        result = await withCsrf('/api/auth/refresh')
      } catch (error) {
        if ([401, 403].includes(error.response?.status)) {
          access = null
          window.dispatchEvent(new Event('session-ended'))
        }
        throw error
      }
      if (localStorage.getItem('tramspace_logout')) throw Error('Logged out')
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
  if (access && config.url !== '/api/auth/logout') config.headers.Authorization = 'Bearer ' + access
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
    mediaPaths(res.data)
    return res
  },
  async (err) => {
    const c = err.config
    if (err.response?.status !== 401 || !c || c._retry || /\/auth\/(?!me)/.test(c.url)) throw err
    c._retry = true
    if (!access || c.headers.Authorization === 'Bearer ' + access) await refresh()
    return api(c)
  },
)
async function upload(files, purpose = 'POST') {
  if (!files.length) return []
  if (files.length > 10) throw Error('Tối đa 10 ảnh')
  const draftId = crypto.randomUUID()
  const metadata = []
  for (const f of files) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type) || f.size > 8388608)
      throw Error('Ảnh không hợp lệ')
    const bitmap = await createImageBitmap(f, { imageOrientation: 'none' })
    const { width, height } = bitmap
    bitmap.close()
    if (width > 4096 || height > 4096) throw Error('Kích thước ảnh vượt giới hạn')
    metadata.push({ clientFileId: crypto.randomUUID(), width, height, mime: f.type, size: f.size })
  }
  const r = await api.post('/api/v1/uploads', { purpose, draftId, files: metadata })
  if (r.data?.data?.assets?.length !== files.length) throw Error('Thiếu lượt tải ảnh')
  const ids = []
  for (const [i, { id }] of r.data.data.assets.entries()) {
    if (!id) throw Error('Thiếu mã ảnh')
    const confirmed = await api.post('/api/v1/assets/' + id + '/confirm', files[i], {
      headers: { 'Content-Type': 'application/octet-stream' },
    })
    if (confirmed.data?.data?.id !== id || confirmed.data.data.state !== 'READY')
      throw Error('Chưa xác nhận ảnh')
    ids.push(id)
  }
  return ids
}
// Convenience API wrapper
const apiMethods = {
  register: (payload) => api.post('/api/auth/register', payload).then((r) => r.data),
  login: async (payload) => {
    const resp = await withCsrf('/api/auth/login', payload)
    const token = resp?.data?.data?.accessToken
    localStorage.removeItem('tramspace_logout')
    if (token) setAccessToken(token)
    return resp.data
  },
  refresh,
  logout: async () => {
    localStorage.setItem('tramspace_logout', '1')
    access = null
    await withCsrf('/api/auth/logout')
  },
  requestCode: (email, reset) =>
    api.post('/api/v1/auth/' + (reset ? 'recovery' : 'verification'), { email }).then((r) => r.data.data),
  confirmCode: (data, reset) =>
    api.post('/api/v1/auth/' + (reset ? 'recovery' : 'verification') + '/confirm', data),
  getMe: () => api.get('/api/auth/me').then((r) => r.data?.data),
  getHome: () => api.get('/api/home').then((r) => r.data?.data),
  getUser: (handle) => api.get(`/api/users/${handle}`).then((r) => r.data?.data),
  getUserPosts: (userId, limit = 10, offset = 0) =>
    api.get(`/api/posts/users/${userId}/posts`, { params: { limit, offset } }).then((r) => r.data?.data),

  upload,
  createPost: async (content, files = [], visibility = 'FRIENDS') => {
    const assetIds = await upload(files)
    return (await api.post('/api/posts', { content, visibility, assetIds })).data.data
  },
  toggleLikePost: (postId) => api.post(`/api/posts/${postId}/like`).then((r) => r.data?.data),
  toggleSavePost: (postId) => api.post(`/api/posts/${postId}/save`).then((r) => r.data?.data),
  getSavedPosts: (limit = 10, offset = 0) =>
    api.get('/api/posts/saved', { params: { limit, offset } }).then((r) => r.data?.data),
  updatePost: (postId, data) => api.patch(`/api/posts/${postId}`, data).then((r) => r.data?.data),
  deletePost: (postId) => api.delete(`/api/posts/${postId}`).then((r) => r.data?.data),
  updateProfile: (data) => api.patch('/api/users/me', data).then((r) => r.data?.data),
  updateAvatar: (payload) => api.post('/api/users/me/avatar', payload).then((r) => r.data?.data),
  updateCover: (payload) => api.post('/api/users/me/cover', payload).then((r) => r.data?.data),
  updateUsername: (username) => api.patch('/api/users/me/username', { username }).then((r) => r.data),
  getPostComments: (postId, limit = 10, offset = 0) =>
    api.get(`/api/comments/post/${postId}`, { params: { limit, offset } }).then((r) => r.data?.data),
  createComment: (postId, content) =>
    api.post(`/api/comments/post/${postId}`, { content }).then((r) => r.data?.data),
  getCommentReplies: (commentId, limit = 10, offset = 0) =>
    api.get(`/api/comments/${commentId}/replies`, { params: { limit, offset } }).then((r) => r.data?.data),
  createReply: (commentId, content) =>
    api.post(`/api/comments/${commentId}/replies`, { content }).then((r) => r.data?.data),
  deleteComment: (commentId) => api.delete(`/api/comments/${commentId}`).then((r) => r.data?.data),
  toggleLikeComment: (commentId) => api.post(`/api/comments/${commentId}/like`).then((r) => r.data?.data),
  getUserFriends: (userId) => api.get(`/api/friends/user/${userId}`).then((r) => r.data?.data),
  sendFriendRequest: (userId) => api.post(`/api/friends/request/${userId}`).then((r) => r.data),
  cancelFriendRequest: (userId) => api.delete(`/api/friends/request/${userId}`).then((r) => r.data),
  acceptFriendRequest: (userId) => api.post(`/api/friends/accept/${userId}`).then((r) => r.data),
  rejectFriendRequest: (userId) => api.post(`/api/friends/reject/${userId}`).then((r) => r.data),
  unfriend: (userId) => api.delete(`/api/friends/${userId}`).then((r) => r.data),
  followUser: (userId) => api.post(`/api/users/${userId}/follow`).then((r) => r.data),
  unfollowUser: (userId) => api.delete(`/api/users/${userId}/follow`).then((r) => r.data),
  _raw: api,
}

export default apiMethods
