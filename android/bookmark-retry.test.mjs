import { test } from 'node:test'
import assert from 'node:assert/strict'

test('failed writes back off across successful fetches and reset after a write succeeds', async () => {
  const timers = new Map(), fetches = [], writes = [], elements = new Map()
  const record = { id: 'contest1', url: 'https://example.com/1', bookmarked: false, version: 0 }
  let state = { accountId: 'alice', records: [record], queue: [{ id: record.id, desired: true, version: 0 }] }
  let timerId = 0
  const globals = {
    window: { addEventListener() {}, scrollTo() {} },
    document: {
      hidden: false,
      querySelector(selector) {
        if (!elements.has(selector)) elements.set(selector, { value: '', innerHTML: '', className: '' })
        return elements.get(selector)
      },
      addEventListener() {},
    },
    localStorage: { getItem() { return null }, setItem() {} },
    Device: {
      bookmarkState() { return JSON.stringify(state) },
      saveBookmarkState(account, json) {
        if (account !== state.accountId) return false
        state = JSON.parse(json)
        return true
      },
      bookmarkFetch(serial) { fetches.push(serial) },
      bookmarkApply(serial) { writes.push(serial) },
      plan() { return true },
    },
    fetch: async () => { throw Error('Offline schedule') },
    setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { fn, delay }); return id },
    clearTimeout(id) { timers.delete(id) },
    setInterval() { return 0 },
  }
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true })
  }
  try {
    await import('./app/src/main/assets/app.js')
    await new Promise(resolve => setImmediate(resolve))
    function fetchSuccess(bookmarked = false, version = 0) {
      window.bookmarkResult(fetches.at(-1), {
        status: 200, data: { accountId: 'alice', bookmarks: [{ ...record, bookmarked, version }] },
      })
    }
    function failWriteAndRetry(delay) {
      window.bookmarkResult(writes.at(-1), { status: 500 })
      const timer = [...timers.entries()].find(([, entry]) => entry.delay === delay)
      assert.ok(timer, `expected a ${delay}ms retry`)
      timers.delete(timer[0])
      timer[1].fn()
    }
    fetchSuccess()
    for (const delay of [2000, 4000, 8000]) {
      failWriteAndRetry(delay)
      fetchSuccess()
    }
    window.bookmarkResult(writes.at(-1), { status: 200, data: { bookmarked: true, version: 1 } })
    state = { accountId: 'alice', records: [{ ...record, bookmarked: true, version: 1 }],
      queue: [{ id: record.id, desired: false, version: 1 }] }
    window.resumeApp()
    fetchSuccess(true, 1)
    failWriteAndRetry(2000)
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }
})
