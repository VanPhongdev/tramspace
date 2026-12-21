import { expect, test } from 'vitest'
import { assertTestTargets } from './targets.js'

const config = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://tram_test:example@127.0.0.1:5432/tram_space_test',
  REDIS_URL: 'redis://127.0.0.1:56581/12',
}
test('allow the dedicated Windows role and disposable Compose database', () => {
  assertTestTargets(config)
  assertTestTargets({ ...config, DATABASE_URL: 'postgresql://m1lab:ci@127.0.0.1:55581/tram_space_test' })
})
test.each([
  { DATABASE_URL: config.DATABASE_URL.replace('tram_space_test', 'tram_space') },
  { DATABASE_URL: config.DATABASE_URL.replace('tram_test:', 'postgres:') },
  { DATABASE_URL: config.DATABASE_URL + '?host=another' },
  { DATABASE_URL: undefined },
  { REDIS_URL: 'redis://127.0.0.1:6379/12' },
  { REDIS_URL: 'redis://localhost:6379' },
  { NODE_ENV: 'development' },
])('reject non-test settings %#', (override) => {
  expect(() => assertTestTargets({ ...config, ...override })).toThrow('Unsafe test target')
})
