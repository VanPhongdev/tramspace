import test from 'node:test'
import assert from 'node:assert/strict'
import { milliseconds, panelPlacement, sameGroup } from '../src/lib/presentation.js'

const bounds = { width: 360, top: 58, bottom: 640 }
const size = { width: 250, height: 88 }
const picker = (left, top) =>
  panelPlacement({ left, width: 100, right: left + 100, top, bottom: top + 44 }, bounds, size, 'reaction')
test('picker prefers above with a gap, even when more room is available below', () => {
  assert.equal(picker(0, 200).top, 106)
})
test('picker flips below the sticky header and stays within both horizontal edges', () => {
  assert.equal(picker(0, 75).top, 125)
  assert.equal(picker(0, 75).left, 8)
  assert.equal(picker(260, 75).left + size.width, 352)
})
test('keep bottom navigation and margin clear', () => {
  assert.ok(picker(115, 590).top + size.height < 590)
  const menu = panelPlacement(
    { top: 240, bottom: 284, left: 180, right: 224 },
    bounds,
    { width: 300, height: 500 },
    'end',
  )
  assert.equal(menu.top + menu.maxHeight, 632)
})
test('group only same sender, under five minutes and within local day', () => {
  const msg = (time, senderId = 1) => ({ senderId, createdAt: '2026-01-02T' + time })
  const first = msg('00:00:00')
  assert.ok(sameGroup(first, msg('00:04:59')))
  assert.ok(!sameGroup(first, msg('00:05:00')))
  assert.ok(!sameGroup(first, msg('00:01:00', 2)))
  assert.ok(!sameGroup(first, { senderId: 1, createdAt: '2026-01-01T23:59:55' }))
  assert.ok(!sameGroup(first))
})

test('auth timing survives CSS minification', () => {
  assert.equal(milliseconds(' 310ms'), 310)
  assert.equal(milliseconds('.31s '), 310)
})
