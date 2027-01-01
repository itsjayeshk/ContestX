import { test } from 'node:test'
import assert from 'node:assert/strict'
import { queueEdit, prepareEdit, mergeSnapshot, settleEdit, isBookmarked, retryDelay } from './app/src/main/assets/bookmark-sync.js'

const record = { id: 'contest1', url: 'https://example.com/1', bookmarked: false, version: 0 }
const initial = () => ({ accountId: 'alice', records: [{ ...record }], queue: [] })
const op = 'a'.repeat(32)

test('offline saves and removals are immediate and coalesce after restart', () => {
  let state = queueEdit(initial(), record.id, true)
  assert.equal(isBookmarked(state, record.id), true)
  state = JSON.parse(JSON.stringify(state))
  state = queueEdit(state, record.id, false)
  assert.equal(state.queue.length, 0)
  state.records[0].bookmarked = true
  state = queueEdit(state, record.id, false)
  assert.equal(isBookmarked(state, record.id), false)
  assert.equal(state.queue.length, 1)
})

test('a toggle during an in-flight save is sent after the save completes', () => {
  let state = prepareEdit(queueEdit(initial(), record.id, true), record.id, op)
  const sent = { ...state.queue[0] }
  state = queueEdit(state, record.id, false, record.id)
  state = settleEdit(state, sent, 200, { bookmarked: true, version: 1 }, 'alice')
  assert.deepEqual(state.queue, [{ id: record.id, desired: false, version: 1 }])
  assert.equal(isBookmarked(state, record.id), false)
})

test('lost responses retain the same operation ID and sent value across restart', () => {
  let state = prepareEdit(queueEdit(initial(), record.id, true), record.id, op)
  state = queueEdit(state, record.id, false, record.id)
  state = JSON.parse(JSON.stringify(state))
  state = mergeSnapshot(state, 'alice', [{ ...record, bookmarked: true, version: 1 }])
  state = prepareEdit(state, record.id, 'b'.repeat(32))
  assert.equal(state.queue[0].operationId, op)
  assert.equal(state.queue[0].sentDesired, true)
  state = settleEdit(state, state.queue[0], 200, { bookmarked: true, version: 1 }, 'alice')
  assert.deepEqual(state.queue, [{ id: record.id, desired: false, version: 1 }])
})

test('web changes win conflicts and deleted contests are removed', () => {
  let state = prepareEdit(queueEdit(initial(), record.id, true), record.id, op)
  const sent = state.queue[0]
  state = settleEdit(state, sent, 409, { bookmarked: false, version: 2 }, 'alice')
  assert.equal(state.queue.length, 0)
  assert.equal(isBookmarked(state, record.id), false)
  state = prepareEdit(queueEdit(initial(), record.id, true), record.id, op)
  state = settleEdit(state, state.queue[0], 404, null, 'alice')
  assert.deepEqual(state.records, [])
  assert.deepEqual(state.queue, [])
})

test('switching accounts discards edits and ignores stale responses', () => {
  const alice = prepareEdit(queueEdit(initial(), record.id, true), record.id, op)
  const bob = mergeSnapshot(alice, 'bob', [{ ...record, version: 5 }])
  assert.deepEqual(bob.queue, [])
  assert.equal(settleEdit(bob, alice.queue[0], 200, { bookmarked: true, version: 1 }, 'alice'), bob)
  assert.equal(settleEdit(alice, alice.queue[0], 0, null, 'alice'), alice)
})

test('refresh drops unsent edits when the server revision changed', () => {
  const state = queueEdit(initial(), record.id, true)
  assert.deepEqual(mergeSnapshot(state, 'alice', [{ ...record, version: 1 }]).queue, [])
  assert.deepEqual(mergeSnapshot(state, 'alice', []).queue, [])
})

test('retry delay grows and is capped', () => {
  assert.equal(retryDelay(0), 2000)
  assert.equal(retryDelay(2), 8000)
  assert.equal(retryDelay(100), 300000)
})
