import test from 'node:test'
import assert from 'node:assert/strict'
import { clearDraft, clearDraftsForEmail, readDraft, saveDraft } from '../src/utils/draftStorage.js'

function makeStore() {
  const map = new Map()
  return {
    get length() {
      return map.size
    },
    key(index) {
      return Array.from(map.keys())[index] ?? null
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null
    },
    setItem(key, value) {
      map.set(key, String(value))
    },
    removeItem(key) {
      map.delete(key)
    },
  }
}

test('drafts are kept per email and form, then cleared', () => {
  globalThis.window = { sessionStorage: makeStore() }
  try {
    assert.equal(readDraft('jana@example.com', 'profile'), null)
    assert.equal(saveDraft('jana@example.com', 'profile', { profile: { businessName: 'JMS' } }), true)
    // Email case does not matter.
    assert.deepEqual(readDraft('JANA@example.com', 'profile'), { profile: { businessName: 'JMS' } })
    assert.equal(readDraft('other@example.com', 'profile'), null)
    assert.equal(readDraft('jana@example.com', 'tax'), null)

    saveDraft('jana@example.com', 'tax', { tax: { rates: [] } })
    clearDraftsForEmail('jana@example.com')
    assert.equal(readDraft('jana@example.com', 'profile'), null)
    assert.equal(readDraft('jana@example.com', 'tax'), null)

    saveDraft('jana@example.com', 'profile', { profile: {} })
    clearDraft('jana@example.com', 'profile')
    assert.equal(readDraft('jana@example.com', 'profile'), null)
  } finally {
    delete globalThis.window
  }
})

test('bad, huge or missing draft storage is ignored safely', () => {
  // No window/sessionStorage in this test environment.
  assert.equal(saveDraft('a@b.com', 'profile', { profile: {} }), false)
  assert.equal(readDraft('a@b.com', 'profile'), null)

  const store = makeStore()
  globalThis.window = { sessionStorage: store }
  try {
    store.setItem('jms:draft:a@b.com:profile', '{not json')
    assert.equal(readDraft('a@b.com', 'profile'), null)
    store.setItem('jms:draft:a@b.com:profile', '[]')
    assert.equal(readDraft('a@b.com', 'profile'), null)

    const big = { profile: { address: 'x'.repeat(200 * 1024) } }
    assert.equal(saveDraft('a@b.com', 'profile', big), false)
    assert.equal(readDraft('a@b.com', 'profile'), null)
  } finally {
    delete globalThis.window
  }
})
