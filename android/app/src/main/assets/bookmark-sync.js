export function queueEdit(state, id, desired, inFlightId = '') {
  const record = state.records.find(r => r.id === id)
  if (!record) return state
  const previous = state.queue.find(e => e.id === id)
  const queue = state.queue.filter(e => e.id !== id)
  if (desired !== record.bookmarked || inFlightId === id || previous?.operationId) {
    queue.push({ ...previous, id, desired, version: previous?.version ?? record.version })
  }
  return { ...state, queue }
}

// Persist the operation ID before sending. A retry must use the same ID and value.
export function prepareEdit(state, id, operationId) {
  return { ...state, queue: state.queue.map(e => e.id === id && !e.operationId
    ? { ...e, operationId, sentDesired: e.desired } : e) }
}

export function mergeSnapshot(state, accountId, records) {
  const old = state.accountId === accountId ? state.queue : []
  const byId = new Map(records.map(r => [r.id, r]))
  // An operation with an unknown outcome must be replayed to learn whether it committed.
  const queue = old.filter(e => byId.has(e.id) && (e.operationId || byId.get(e.id).version === e.version))
  return { accountId, records, queue }
}

// Ignore responses from another account or an older snapshot.
export function settleEdit(state, sent, status, result, accountId) {
  if (state.accountId !== accountId) return state
  const current = state.queue.find(e => e.id === sent.id)
  const record = state.records.find(r => r.id === sent.id)
  if (!record || !current || current.operationId !== sent.operationId) return state
  if (status === 404) {
    return { ...state, records: state.records.filter(r => r.id !== sent.id), queue: state.queue.filter(e => e.id !== sent.id) }
  }
  if ((status !== 200 && status !== 409) || result.version < record.version) return state
  const records = state.records.map(r => r.id === sent.id
    ? { ...r, bookmarked: result.bookmarked, version: result.version } : r)
  const queue = state.queue.filter(e => e.id !== sent.id)
  if (status === 200 && current.desired !== result.bookmarked) {
    queue.push({ id: sent.id, desired: current.desired, version: result.version })
  }
  return { ...state, records, queue }
}

export function retryDelay(failures) {
  return Math.min(2000 * 2 ** Math.min(failures, 8), 300000)
}

// Fetching successfully does not mean a queued write succeeded.
export class BookmarkRetry {
  constructor() { this.reset() }
  reset() { this.failures = { fetch: 0, edit: 0 } }
  failure(kind) { return retryDelay(this.failures[kind]++) }
  success(kind) { this.failures[kind] = 0 }
}

export function isBookmarked(state, id) {
  return state.queue.find(e => e.id === id)?.desired
    ?? state.records.find(r => r.id === id)?.bookmarked ?? false
}
