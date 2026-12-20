import {expect,test} from 'vitest'
import {memberScope,postScope} from '../src/policies/content.js'
import history from './fixtures/historical.json'

test('only authenticated users enter member scope',()=>expect(()=>memberScope(null)).toThrow())
test('friend visibility does not use follower edges',()=>{
  const rule=JSON.stringify(postScope('viewer').OR[2])
  expect(rule).toContain('ACCEPTED')
  expect(rule).not.toContain('follow')
})
test('audit manifest keeps IDs and expectations',()=>{
  expect(new Set(history.map(x=>x.id)).size).toBe(992)
  expect(history.filter(x=>x.operation)).toHaveLength(640)
  expect(history.every(x=>x.target && x.expected)).toBe(true)
})
