import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
const load = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8').replaceAll('\r', '')
const source = load('lib/api.js')
  .replace("import axios from 'axios'", '')
  .replace('import.meta.env.VITE_API_URL', 'undefined')
  .replaceAll('export function', 'function')
  .replace('export default apiMethods', 'globalThis.apiMethods=apiMethods')

test('reload, concurrent refresh and retry once without local token storage', async () => {
  let retry,
    attach,
    rotations = 0
  const transport = async (config) => attach(config)
  transport.interceptors = {
    request: { use: (f) => (attach = f) },
    response: { use: (_, error) => (retry = error) },
  }
  transport.get = async () => ({ data: { data: { csrfToken: 'fixture' } } })
  transport.post = async (url, body, config) => {
    assert.equal(config.headers['X-CSRF-Token'], 'fixture')
    assert.equal(url, '/api/v1/auth/refresh')
    rotations++
    return { data: { data: { accessToken: 'issued' } } }
  }
  const context = {
    axios: { create: () => transport },
    localStorage: {
      getItem() {
        return null
      },
      removeItem() {},
    },
    navigator: {},
  }
  vm.runInNewContext(source, context)
  const request = () => retry({ response: { status: 401 }, config: { url: '/api/auth/me', headers: {} } })
  const pair = await Promise.all([request(), request(), request()])
  assert.equal(rotations, 1)
  for (const config of pair) assert.equal(config.headers.Authorization, 'Bearer issued')
  await assert.rejects(() => retry({ response: { status: 401 }, config: pair[0] }))
  assert.equal(rotations, 1)
  await assert.rejects(() => context.apiMethods.upload(Array(11).fill({})), /10/)
})
test('INTEGRATION-883 shared picker prevents eleventh image and enforces byte limit', async () => {
  const { acceptFiles } = await import('../src/lib/forms.js')
  const photo = { type: 'image/jpeg', size: 8388608 }
  assert.ok(acceptFiles(Array(11).fill(photo)))
  assert.ok(acceptFiles([photo], 10))
  assert.ok(acceptFiles([{ ...photo, size: 8388609 }]))
  assert.equal(acceptFiles(Array(10).fill(photo)), undefined)
})
test('registration errors reach the DOB input', async () => {
  const { register } = await import('../src/lib/forms.js')
  const result = await register(
    {
      fullName: 'Test Lab',
      email: 'lab@example.invalid',
      password: 'test-test-test',
      confirmPassword: 'test-test-test',
      dob: '2001-02-29',
      terms: true,
    },
    {
      register: async () => {
        throw { response: { data: { errors: { dateOfBirth: ['date'] } } } }
      },
    },
  )
  assert.equal(result.errors.dob, 'date')
})
test('INTEGRATION-884 missing confirmation cannot publish, offline logout blocks bootstrap', async () => {
  const paths = [],
    storage = new Map()
  let retry
  const api = {
    interceptors: { request: { use() {} }, response: { use: (_, cb) => (retry = cb) } },
    get: async () => {
      throw Error('network')
    },
    post: async (url) => {
      paths.push(url)
      if (url.endsWith('uploads')) return { data: { data: { assets: [{ id: 'asset' }] } } }
      return { data: { data: {} } }
    },
  }
  const context = {
    axios: { create: () => api },
    navigator: {},
    crypto,
    createImageBitmap: async () => ({ width: 1, height: 1, close() {} }),
    localStorage: {
      setItem: (k, v) => storage.set(k, v),
      getItem: (k) => storage.get(k),
      removeItem: (k) => storage.delete(k),
    },
  }
  vm.runInNewContext(source, context)
  await assert.rejects(
    () => context.apiMethods.createPost('text', [{ size: 10, type: 'image/png' }]),
    /xác nhận/,
  )
  assert.equal(paths.length, 2)
  await assert.rejects(() => context.apiMethods.logout(), /network/)
  await assert.rejects(
    () => retry({ response: { status: 401 }, config: { url: '/api/auth/me', headers: {} } }),
    /Logged out/,
  )
})
