// Only the Windows test role or the disposable CI/Compose instance may run fixtures.
export function assertTestTargets(env) {
  const { DATABASE_URL, REDIS_URL, NODE_ENV } = env
  const allowed = /^postgresql:\/\/(?:tram_test:[a-zA-Z0-9._~-]+@127\.0\.0\.1:5432|m1lab:[a-zA-Z0-9._~-]+@127\.0\.0\.1:55581)\/tram_space_test$/
  if (NODE_ENV !== 'test' || !allowed.test(DATABASE_URL) ||
      DATABASE_URL.includes(':CHANGE_ME@') || REDIS_URL !== 'redis://127.0.0.1:56581/12') {
    throw Error('Unsafe test target. Check backend/.env.test or the isolated CI environment.')
  }
}
