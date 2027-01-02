import { test } from 'node:test'
import assert from 'node:assert/strict'

// Exercise the actual bundled UI across a process-style restart and session change.
// The bridge models the native store's session binding; this is not a device test.
test('pending edits survive restart and never cross an account switch', async () => {
  const record = { id: 'contest1', url: 'https://codeforces.com/contest/123', bookmarked: false, version: 0 }
  const round = { key: record.url, url: record.url, name: 'Round', platform: 'CODEFORCES',
    start: Date.now() + 3600000, end: Date.now() + 7200000 }
  const guest = JSON.stringify({ 'https://example.com/guest': true })
  const storage = new Map([['cache', JSON.stringify({ CODEFORCES: { rows: [round], time: Date.now() } })], ['saved', guest]])
  let session = 'alice', bound = '', payload = {}, click
  let elements = new Map(), fetches = [], writes = []
  function checkBinding() {
    if (bound !== session) { bound = ''; payload = {} }
  }
  const Device = {
    bookmarkState() { checkBinding(); return JSON.stringify(payload) },
    saveBookmarkState(account, json) {
      checkBinding()
      if (!bound || account !== bound) return false
      payload = JSON.parse(json)
      return true
    },
    hasSession() { return !!session },
    bookmarkFetch(serial) { fetches.push({ serial, session }) },
    bookmarkApply(serial, id, desired, account, version, operationId) {
      writes.push({ serial, id, desired, account, version, operationId })
    },
    plan() { return true },
  }
  const window = { addEventListener() {}, scrollTo() {} }
  const document = {
    hidden: false,
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, { value: '', innerHTML: '', className: '', dataset: {} })
      return elements.get(selector)
    },
    addEventListener(type, callback) { if (type === 'click') click = callback },
  }
  const globals = {
    window, document, Device,
    localStorage: { getItem(key) { return storage.get(key) ?? null }, setItem(key, value) { storage.set(key, value) } },
    fetch: async () => { throw Error('Offline schedule') },
    setTimeout() { return 1 }, clearTimeout() {}, setInterval() { return 1 },
  }
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, writable: true, configurable: true })
  const tick = () => new Promise(resolve => setImmediate(resolve))
  async function launch(revision) {
    elements = new Map()
    await import('./app/src/main/assets/app.js?runtime=' + revision)
    await tick()
  }
  function fetched(account, records) {
    const request = fetches.at(-1)
    assert.equal(request.session, account)
    checkBinding()
    if (bound !== account) { bound = account; payload = {} }
    window.bookmarkResult(request.serial, { status: 200, data: { accountId: account, bookmarks: records } })
  }
  try {
    await launch('first')
    fetched('alice', [record])
    click({ target: { closest: () => ({ id: '', dataset: { save: '0' } }) } })
    const first = writes.at(-1)
    assert.equal(first.account, 'alice')
    assert.equal(payload.queue[0].operationId, first.operationId)

    // Relaunch with the same native storage after a response was lost.
    await launch('restart')
    fetched('alice', [{ ...record, bookmarked: true, version: 1 }])
    const replay = writes.at(-1)
    assert.notEqual(replay, first)
    assert.equal(replay.operationId, first.operationId)
    assert.equal(replay.desired, true)

    // Switch sessions before the replay returns. The previous queue must disappear.
    session = 'bob'
    window.resumeApp()
    fetched('bob', [{ ...record, bookmarked: false, version: 4 }])
    assert.equal(payload.accountId, 'bob')
    assert.deepEqual(payload.queue, [])
    const count = writes.length
    window.bookmarkResult(replay.serial, { status: 200, data: { bookmarked: true, version: 1 } })
    assert.equal(writes.length, count)
    assert.equal(payload.records[0].bookmarked, false)
    assert.equal(payload.records[0].version, 4)
    assert.equal(storage.get('saved'), guest)

    // An expired session clears bound account data while preserving guest saves.
    session = ''
    window.resumeApp()
    window.bookmarkResult(fetches.at(-1).serial, { status: 401 })
    assert.deepEqual(payload, {})
    assert.equal(storage.get('saved'), guest)
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }
})
