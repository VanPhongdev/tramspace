// Local Compose only. Keep browser-facing origins identical to host development.
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { parse } from 'dotenv'

const role = process.argv[2]
if (!['migrate', 'api', 'worker'].includes(role)) throw Error('Invalid local role')
const config = parse(readFileSync('.env'))
const db = new URL(config.DATABASE_URL)
const redis = new URL(config.REDIS_URL)
if (db.pathname !== '/tram_space' || db.port !== '5433') throw Error('Check local DATABASE_URL')
db.hostname = 'postgres'
db.port = '5432'
redis.hostname = 'redis'
Object.assign(process.env, config, {
  DATABASE_URL: db.href,
  REDIS_URL: redis.href,
  NODE_ENV: 'development',
  PROCESS_ROLE: role,
  PORT: '3000',
  PROXY_HOPS: '0',
})
if (role === 'migrate') {
  const result = spawnSync('node_modules/.bin/prisma', ['migrate', 'deploy'], { stdio: 'inherit' })
  process.exit(result.status ?? 1)
}
await import('./server.js')
