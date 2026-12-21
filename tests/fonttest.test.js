import test from 'node:test'
import assert from 'node:assert/strict'
import { jsPDF } from 'jspdf'
test('setFont unknown', () => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  try { doc.setFont('NotoSans','normal'); console.log('no throw, font set') } catch(e){ console.log('threw', e.message) }
  doc.setFontSize(12)
  console.log('width', doc.getTextWidth('Hello'))
})
