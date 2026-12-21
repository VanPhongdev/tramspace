import { readFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { parse } from 'dotenv'
import { assertTestTargets } from '../test/targets.js'

const local = existsSync('.env.test') ? parse(readFileSync('.env.test')) : {}
const env = { ...process.env, NODE_ENV: 'test' }
// Use a complete shell pair (CI) or the dedicated file. Never fall back to .env.
if (env.DATABASE_URL === undefined && env.REDIS_URL === undefined) {
  assertTestTargets(local)
  env.DATABASE_URL = local.DATABASE_URL
  env.REDIS_URL = local.REDIS_URL
}
assertTestTargets(env)
for (const key of ['SMTP_URL', 'MAIL_FROM', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
  'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET']) env[key] = ''
const args = process.argv.slice(2)
const command = args[0] === '--migrate'
  ? ['node_modules/prisma/build/index.js', 'migrate', 'deploy']
  : ['node_modules/vitest/vitest.mjs', 'run', '--no-file-parallelism', ...args]
const result = spawnSync(process.execPath, command, { env, stdio: 'inherit' })
process.exitCode = result.status ?? 1
