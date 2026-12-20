import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import vm from 'node:vm'

// Execute the actual submit handler without mounting the rest of the browser.
const source = readFileSync(new URL('../src/pages/RegisterPage.jsx', import.meta.url), 'utf8').replaceAll('\r', '')
const handler = source.slice(source.indexOf('const handleSubmit'), source.indexOf('  return (\n    <PageTransition>'))
  .replace("import('../lib/api')", 'Promise.resolve({default: api})')
for (const success of [true, false]) {
  test('SEC-02 registration logs no form on ' + (success ? 'success' : 'failure'), async () => {
    const password = randomUUID()
    const form = {fullName: 'Lab User', email: 'synthetic@example.invalid', dob:'2000-01-01',
      gender:'1', terms:true, password, confirmPassword:password}
    let calls = 0, leaked = false, finished = false
    const quiet = () => {}
    const record = (...args) => { leaked ||= [password, form.email].some(x => JSON.stringify(args).includes(x)) }
    const context = {TextEncoder,form, validateEmail: () => true, setErrors:quiet, setIsSubmitting:quiet,
      toast:{success:quiet}, navigate:()=>{finished = success}, setErrorMessage:m=>{if(m) finished = !success},
      console:new Proxy({}, {get:()=>record}), api:{register: async body=>{
        if(body.password === password) calls++
        if(!success) throw new Error('synthetic rejection')
      }}}
    vm.runInNewContext(handler + '\nhandleSubmit({preventDefault(){}})', context)
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(calls,1)
    assert.equal(finished,true)
    assert.equal(leaked,false)
  })
}
