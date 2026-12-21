import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MOVEMENT_TYPES,
  isLowStock,
  movementDelta,
  movementResult,
  normalizeMovementInput,
  normalizePartInput,
  parsePartSearch,
  partErrorMessage,
  validateMovement,
  validatePart,
} from '../src/utils/parts.js'

test('part input is normalized: name, uppercase part number, prices and quantities', () => {
  const p = normalizePartInput({
    name: '  Oil   Filter ',
    brand: ' Bosch ',
    partNumber: ' of-123 ',
    compatibility: ' Swift  2018-2023 ',
    purchasePrice: '450.50',
    sellingPrice: '650',
    qty: '10',
    minQty: '2',
  })
  assert.equal(p.name, 'Oil Filter')
  assert.equal(p.nameLower, 'oil filter')
  assert.equal(p.brand, 'Bosch')
  assert.equal(p.partNumber, 'OF-123')
  assert.equal(p.compatibility, 'Swift 2018-2023')
  assert.equal(p.purchasePrice, 450.5)
  assert.equal(p.sellingPrice, 650)
  assert.equal(p.qty, 10)
  assert.equal(p.minQty, 2)

  const blank = normalizePartInput({ name: 'Brake Pad', purchasePrice: '', sellingPrice: '', qty: '', minQty: '' })
  assert.ok(Number.isNaN(blank.purchasePrice))
  assert.ok(Number.isNaN(blank.sellingPrice))
  assert.equal(blank.qty, 0)
  assert.equal(blank.minQty, 0)
})

test('validatePart checks name, optional text limits, prices and whole quantities', () => {
  const good = {
    name: 'Oil Filter',
    brand: 'Bosch',
    partNumber: 'OF-123',
    compatibility: 'Swift',
    purchasePrice: 450,
    sellingPrice: 650,
    qty: 10,
    minQty: 2,
  }
  assert.deepEqual(validatePart(good), {})
  assert.equal(validatePart({ ...good, name: '' }).name, 'records.invalid.required')
  assert.equal(validatePart({ ...good, name: 'x'.repeat(121) }).name, 'records.invalid.tooLong')
  assert.equal(validatePart({ ...good, brand: 'x'.repeat(81) }).brand, 'records.invalid.tooLong')
  assert.equal(validatePart({ ...good, partNumber: 'x'.repeat(61) }).partNumber, 'records.invalid.tooLong')
  assert.equal(validatePart({ ...good, compatibility: 'x'.repeat(201) }).compatibility, 'records.invalid.tooLong')
  assert.equal(validatePart({ ...good, purchasePrice: NaN }).purchasePrice, 'parts.invalid.price')
  assert.equal(validatePart({ ...good, purchasePrice: -1 }).purchasePrice, 'parts.invalid.price')
  assert.equal(validatePart({ ...good, sellingPrice: '' }).sellingPrice, 'parts.invalid.price')
  assert.equal(validatePart({ ...good, qty: -1 }).qty, 'parts.invalid.qty')
  assert.equal(validatePart({ ...good, qty: 1.5 }).qty, 'parts.invalid.qty')
  assert.equal(validatePart({ ...good, minQty: 1000000 }).minQty, 'parts.invalid.minQty')
})

test('low-stock flag is on for zero stock or stock at or below the minimum', () => {
  assert.equal(isLowStock({ qty: 0, minQty: 0 }), true)
  assert.equal(isLowStock({ qty: 3, minQty: 0 }), false)
  assert.equal(isLowStock({ qty: 2, minQty: 2 }), true)
  assert.equal(isLowStock({ qty: 3, minQty: 2 }), false)
  assert.equal(isLowStock({ qty: 0, minQty: 5 }), true)
  assert.equal(isLowStock(null), false)
})

test('part search uses name prefix and, without spaces, part number prefix', () => {
  assert.equal(parsePartSearch('   '), null)
  assert.deepEqual(parsePartSearch('Oil Filter'), [{ field: 'nameLower', value: 'oil filter' }])
  assert.deepEqual(parsePartSearch('of-123'), [
    { field: 'nameLower', value: 'of-123' },
    { field: 'partNumber', value: 'OF-123' },
  ])
})

test('movement delta: purchase and return add, issue removes, adjustment is signed', () => {
  assert.deepEqual(MOVEMENT_TYPES, ['purchase', 'issued', 'return', 'adjustment'])
  assert.equal(movementDelta('purchase', 5), 5)
  assert.equal(movementDelta('return', 2), 2)
  assert.equal(movementDelta('issued', 3), -3)
  assert.equal(movementDelta('adjustment', -4), -4)
  assert.equal(movementDelta('adjustment', 4), 4)
  assert.ok(Number.isNaN(movementDelta('other', 1)))
})

test('movementResult gives delta and stock after the movement', () => {
  assert.deepEqual(movementResult(10, 'issued', 3), { delta: -3, qtyAfter: 7 })
  assert.deepEqual(movementResult(0, 'purchase', 6), { delta: 6, qtyAfter: 6 })
  assert.deepEqual(movementResult(5, 'adjustment', -5), { delta: -5, qtyAfter: 0 })
  assert.deepEqual(movementResult(5, 'adjustment', -6), { delta: -6, qtyAfter: -1 })
  assert.deepEqual(movementResult('4', 'return', 1), { delta: 1, qtyAfter: 5 })
})

test('movement input applies adjustment direction to the sign', () => {
  assert.deepEqual(normalizeMovementInput({ type: 'purchase', qty: '4', reason: ' Bill 12 ', reference: 'jc-01' }), {
    type: 'purchase',
    qty: 4,
    reason: 'Bill 12',
    reference: 'JC-01',
  })
  assert.equal(normalizeMovementInput({ type: 'adjustment', qty: '3', direction: 'out' }).qty, -3)
  assert.equal(normalizeMovementInput({ type: 'adjustment', qty: '3', direction: 'in' }).qty, 3)
  assert.equal(normalizeMovementInput({ type: 'issued', qty: '2', direction: 'out' }).qty, 2)
})

test('validateMovement checks type, whole quantities and text limits', () => {
  assert.deepEqual(validateMovement({ type: 'purchase', qty: 4, reason: '', reference: '' }), {})
  assert.deepEqual(validateMovement({ type: 'adjustment', qty: -3, reason: '', reference: '' }), {})
  assert.equal(validateMovement({ type: 'other', qty: 1 }).type, 'parts.invalid.type')
  assert.equal(validateMovement({ type: 'purchase', qty: 0 }).qty, 'parts.invalid.movementQty')
  assert.equal(validateMovement({ type: 'purchase', qty: -2 }).qty, 'parts.invalid.movementQty')
  assert.equal(validateMovement({ type: 'issued', qty: 1.5 }).qty, 'parts.invalid.movementQty')
  assert.equal(validateMovement({ type: 'purchase', qty: NaN }).qty, 'parts.invalid.movementQty')
  assert.equal(validateMovement({ type: 'adjustment', qty: 0 }).qty, 'parts.invalid.adjustQty')
  assert.equal(validateMovement({ type: 'adjustment', qty: 2.5 }).qty, 'parts.invalid.adjustQty')
  assert.equal(validateMovement({ type: 'purchase', qty: 1, reason: 'x'.repeat(201) }).reason, 'records.invalid.tooLong')
  assert.equal(validateMovement({ type: 'purchase', qty: 1, reference: 'x'.repeat(81) }).reference, 'records.invalid.tooLong')
})

test('partErrorMessage explains insufficient stock and falls back to record errors', () => {
  const stock = partErrorMessage({ code: 'insufficient-stock' })
  assert.ok(stock.length > 0)
  assert.notEqual(stock, partErrorMessage({ code: 'generic' }))
  assert.equal(partErrorMessage({ code: 'permission-denied' }), partErrorMessage({ code: 'permission-denied' }))
  assert.ok(partErrorMessage(null).length > 0)
})
