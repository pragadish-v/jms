import test from 'node:test'
import assert from 'node:assert/strict'
import { jsPDF } from 'jspdf'
import { createDefaultSettings } from '../src/config/businessDefaults.js'
import { drawHeader } from '../src/pdf/estimate.js'

function settingsFor(overrides) {
  const s = createDefaultSettings()
  s.profile = { ...s.profile, ...(overrides || {}) }
  s.logo = ''
  return s
}

function intersect(a, b) {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)
}

function runChecks(result, opts) {
  const { boxes } = result
  // no two boxes intersect
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      assert.equal(
        intersect(boxes[i], boxes[j]),
        false,
        `boxes intersect: ${boxes[i].id} vs ${boxes[j].id}`,
      )
    }
  }
  // margin check
  for (const b of boxes) {
    if (b.id === 'decoration') {
      assert.ok(b.x >= 140, `${b.id} x ${b.x}`)
      assert.ok(b.y >= 0, `${b.id} y ${b.y}`)
      assert.ok(b.x + b.w <= 210 + 0.1, `${b.id} right ${b.x + b.w}`)
      assert.ok(b.y + b.h <= 9 + 0.1, `${b.id} bottom ${b.y + b.h}`)
    } else {
      assert.ok(b.x >= 12 - 0.1, `${b.id} left ${b.x}`)
      assert.ok(b.x + b.w <= 198 + 0.1, `${b.id} right ${b.x + b.w}`)
    }
  }
  // no truncated text
  for (const b of boxes) {
    if (b.truncated !== undefined) {
      assert.equal(b.truncated, false, `${b.id} truncated`)
    }
  }
  if (opts && opts.gstinShown) {
    assert.ok(boxes.some((b) => b.id === 'gstin'), 'gstin not drawn')
  }
  if (opts && opts.gstinHidden) {
    assert.ok(!boxes.some((b) => b.id === 'gstin'), 'gstin drawn but should be hidden')
  }
  if (opts && opts.registeredShown) {
    assert.ok(boxes.some((b) => b.id === 'registeredName'), 'registered name not drawn')
  }
}

test('header normal case', async () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const s = settingsFor({})
  const res = await drawHeader(doc, s, 'estimate')
  runChecks(res, { gstinShown: true })
})

test('header 90-char address', async () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const s = settingsFor({ address: 'x '.repeat(45).trim() })
  const res = await drawHeader(doc, s, 'estimate')
  runChecks(res, { gstinShown: true })
})

test('header empty GSTIN', async () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const s = settingsFor({ gstin: '', showGstinOnEstimates: true })
  const res = await drawHeader(doc, s, 'estimate')
  runChecks(res, { gstinHidden: true })
})

test('header extra line is printed only when switched on', async () => {
  const line = 'Govt Authorised Car Service Centre'
  const off = await drawHeader(new jsPDF({ unit: 'mm', format: 'a4' }), settingsFor({ extraHeaderLine: line, showExtraHeaderLine: false }), 'estimate')
  assert.ok(!off.boxes.some((b) => b.id === 'extraHeaderLine'), 'extra line drawn but should be hidden')
  const on = await drawHeader(new jsPDF({ unit: 'mm', format: 'a4' }), settingsFor({ extraHeaderLine: line, showExtraHeaderLine: true }), 'estimate')
  runChecks(on, { gstinShown: true })
  assert.ok(on.boxes.some((b) => b.id === 'extraHeaderLine'), 'extra line not drawn')
})

test('header long registered name on GST invoice', async () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const s = settingsFor({ tradeName: 'z '.repeat(30).trim(), gstin: '33AKQPK7046L2ZN' })
  const res = await drawHeader(doc, s, 'invoice')
  runChecks(res, { gstinShown: true, registeredShown: true })
})
