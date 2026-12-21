import test from 'node:test'
import assert from 'node:assert/strict'
import { makeQrDataUrl } from '../src/qr/generate.js'

test('QR maker returns a PNG data URL and hides empty text', async () => {
  assert.equal(await makeQrDataUrl(''), '')
  const url = await makeQrDataUrl('upi://pay?pa=jms%40okaxis&pn=JMS%20CAR%20SERVICE&cu=INR', 480)
  assert.match(url, /^data:image\/png;base64,/)
  assert.ok(url.length > 1000)
})
