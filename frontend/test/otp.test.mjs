import test from 'node:test'
import assert from 'node:assert/strict'
import { validOtp, editOtp } from '../src/lib/otp.js'
test('OTP preserves leading zeros, replaces selection and rejects mixed paste', () => {
  let code = ''
  for (const digit of '012345') code = editOtp(code, code.length, code.length, digit).value
  assert.ok(validOtp(code))
  assert.equal(editOtp(code, 1, 1, '3').value, '032345')
  assert.equal(editOtp(code, 1, 3, '9').value, '09345')
  assert.equal(editOtp(code, 4, 4, '001234').value, '001234')
  for (const text of ['1a2', '1234567', '']) assert.equal(editOtp(code, 0, 6, text), null)
  assert.ok(!validOtp('01234'))
})
