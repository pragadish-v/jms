import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JOB_CARD_STATUSES } from '../src/utils/jobCards.js'

const source = readFileSync(new URL('../src/pages/JobCardsPage.jsx', import.meta.url), 'utf8')

test('job cards desktop board is a horizontal Kanban without nested vertical scroll', () => {
  assert.equal(source.includes('max-h-[62vh]'), false)
  assert.equal(source.includes('overflow-y-auto'), false)
  assert.ok(source.includes('overflow-x-auto'))
  assert.ok(source.includes('grid-flow-col'))
  assert.ok(source.includes('auto-cols-[minmax(14.5rem,1fr)]'))
  assert.equal(JOB_CARD_STATUSES.length, 7)
  assert.ok(source.includes('JOB_CARD_STATUSES.map((status) =>'))
})

test('job card desktop cards use the compact variant and keep every action', () => {
  assert.ok(source.includes('compact'))
  for (const token of [
    'jobs.edit',
    'jobs.createEstimate',
    'aria-label="WhatsApp"',
    'aria-label="Call"',
    'onChangeStatus',
    'jobs.changeStatus',
  ]) {
    assert.ok(source.includes(token), token)
  }
  assert.ok(source.includes('t(`jobs.status.${statusOption}`)'))
})

test('job card mobile layout is kept: status tabs and single column list', () => {
  assert.ok(source.includes('md:hidden'))
  assert.ok(source.includes('selectedStatus'))
  assert.ok(source.includes('(filteredColumns[selectedStatus] || []).map'))
  assert.ok(source.includes('setSelectedStatus(status)'))
})

test('long customer names wrap on desktop and stay readable on mobile', () => {
  assert.ok(source.includes('line-clamp-2 break-words'))
  assert.ok(source.includes('title={job.customerName'))
  // Desktop cards and columns cannot push the page sideways.
  assert.ok(source.includes('min-w-0'))
})
