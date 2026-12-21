import test from 'node:test'
import assert from 'node:assert/strict'
import { deriveSyncStatus } from '../src/utils/sync.js'

test('sync status shows offline first, then saving, then online', () => {
  assert.equal(deriveSyncStatus(false, 0), 'offline')
  assert.equal(deriveSyncStatus(false, 2), 'offline')
  assert.equal(deriveSyncStatus(true, 1), 'saving')
  assert.equal(deriveSyncStatus(true, 0), 'online')
})
