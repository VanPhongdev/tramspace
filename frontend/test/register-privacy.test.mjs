import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import vm from 'node:vm'

const source = readFileSync(new URL('../src/lib/forms.js', import.meta.url), 'utf8').replaceAll('export ', '')
for (const success of [true, false]) {
  test('SEC-02 registration logs no form on ' + (success ? 'success' : 'failure'), async () => {
    const password = randomUUID(),
      email = 'synthetic@example.invalid'
    let calls = 0,
      leaked = false
    const context = {
      TextEncoder,
      console: new Proxy(
        {},
        {
          get:
            () =>
            (...args) => {
              leaked ||= [password, email].some((x) => JSON.stringify(args).includes(x))
            },
        },
      ),
    }
    vm.runInNewContext(source, context)
    const submit = context.register(
      {
        fullName: 'Lab User',
        email,
        password,
        confirmPassword: password,
        terms: true,
        gender: 'OTHER',
        dob: '2000-01-01',
      },
      {
        register: async (body) => {
          assert.equal(body.password, password)
          calls++
          if (!success) throw Error('synthetic rejection')
          return { success }
        },
      },
    )
    if (success) assert.equal((await submit).success, true)
    else await assert.rejects(submit, /synthetic rejection/)
    assert.equal(calls, 1)
    assert.equal(leaked, false)
  })
}
