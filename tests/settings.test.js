import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DOCUMENT_TYPES,
  createDefaultSettings,
} from '../src/config/businessDefaults.js'
import { DEFAULT_LOGO_DATA_URL } from '../src/config/defaultLogo.js'
import {
  buildDocumentNumber,
  fillTemplate,
  findUnknownPlaceholders,
  normalizeSettings,
  validateLinks,
  validateLogoDataUrl,
  validateNumbering,
  validatePayment,
  validateProfile,
  validateServices,
  validateTax,
  validateWhatsApp,
} from '../src/utils/settings.js'
import { buildQrPayloads, buildUpiUri, cleanQrUrl } from '../src/qr/links.js'
import { LOGO_MAX_BYTES, dataUrlByteSize } from '../src/utils/image.js'

test('default settings use the given business details and empty optional fields', () => {
  const s = createDefaultSettings()
  assert.equal(s.profile.businessName, 'JMS CAR SERVICE')
  assert.equal(s.profile.legalName, 'K JANARTHANAN')
  assert.equal(s.profile.tradeName, 'JAYAM MAINTENANCE SERVICE')
  assert.equal(s.profile.phone, '9962789359')
  assert.equal(s.profile.email, 'jmsjana.k@gmail.com')
  assert.equal(s.profile.gstin, '33AKQPK7046L2ZN')
  assert.match(s.profile.address, /Palavakkam, Chennai/)
  assert.equal(s.payment.upiId, '')
  assert.equal(s.payment.payeeName, '')
  assert.equal(s.links.reviewUrl, '')
  assert.equal(s.links.mapsUrl, '')
  assert.deepEqual(s.services, [])
  assert.equal(s.policies.warranty, '')
  assert.equal(s.policies.salesInvoiceTerms, '')
})

test('default logo is a JPEG under 100 KB and valid', () => {
  assert.ok(validateLogoDataUrl(DEFAULT_LOGO_DATA_URL))
  const bytes = dataUrlByteSize(DEFAULT_LOGO_DATA_URL)
  assert.ok(bytes > 1000)
  assert.ok(bytes <= LOGO_MAX_BYTES)
})

test('default document visibility follows the suggested defaults', () => {
  const s = createDefaultSettings()
  assert.deepEqual(Object.keys(s.documents).sort(), [...DOCUMENT_TYPES].sort())
  assert.deepEqual(s.documents.invoice.qr, { upi: true, review: true, maps: true })
  assert.deepEqual(s.documents.invoice.sections, {
    footer: true,
    warranty: true,
    returnPolicy: true,
    terms: true,
  })
  assert.deepEqual(s.documents.estimate.qr, { upi: false, review: false, maps: false })
  assert.equal(s.documents.estimate.sections.footer, true)
  assert.deepEqual(s.documents.paymentReceipt.qr, { upi: true, review: true, maps: true })
  assert.equal(s.documents.other.sections.terms, false)
})

test('normalizeSettings fills missing parts and keeps a removed logo removed', () => {
  const base = normalizeSettings(null)
  assert.equal(base.profile.businessName, 'JMS CAR SERVICE')

  const partial = normalizeSettings({
    profile: { businessName: 'JMS' },
    logo: '',
    services: [{ name: 'General service', defaultPrice: 1500, taxPercent: 18 }],
    documents: { invoice: { qr: { upi: false } } },
  })
  assert.equal(partial.profile.businessName, 'JMS')
  assert.equal(partial.profile.gstin, '33AKQPK7046L2ZN')
  assert.equal(partial.logo, '')
  assert.equal(partial.services[0].name, 'General service')
  assert.equal(partial.services[0].active, true)
  assert.equal(partial.services[0].category, 'labour')
  assert.equal(partial.documents.invoice.qr.upi, false)
  assert.equal(partial.documents.invoice.qr.review, true)
  assert.equal(partial.documents.invoice.sections.terms, true)
  assert.equal(partial.tax.rates.length, 5)
})

test('validateProfile checks required fields, phone, email and GSTIN', () => {
  const good = createDefaultSettings().profile
  assert.deepEqual(validateProfile(good), {})
  assert.equal(validateProfile({ ...good, businessName: '  ' }).businessName, 'settings.invalid.required')
  assert.equal(validateProfile({ ...good, phone: '12345' }).phone, 'settings.invalid.phone')
  assert.equal(validateProfile({ ...good, phone: '+91 98765 43210' }).phone, undefined)
  assert.equal(validateProfile({ ...good, email: 'not-an-email' }).email, 'settings.invalid.email')
  assert.equal(validateProfile({ ...good, gstin: 'ABC' }).gstin, 'settings.invalid.gstin')
  assert.equal(validateProfile({ ...good, gstin: '33akqpk7046l2zn' }).gstin, undefined)
  assert.equal(validateProfile({ ...good, address: '' }).address, 'settings.invalid.required')
})

test('validatePayment requires a valid UPI pair or both empty', () => {
  assert.deepEqual(validatePayment({ upiId: '', payeeName: '' }), {})
  assert.equal(validatePayment({ upiId: 'jms@okaxis', payeeName: '' }).payeeName, 'settings.invalid.required')
  assert.equal(validatePayment({ upiId: '', payeeName: 'JMS' }).upiId, 'settings.invalid.required')
  assert.equal(validatePayment({ upiId: 'bad upi', payeeName: 'JMS' }).upiId, 'settings.invalid.upi')
  assert.deepEqual(validatePayment({ upiId: 'jms@okaxis', payeeName: 'JMS CAR SERVICE' }), {})
})

test('validateLinks accepts only empty or https links', () => {
  assert.deepEqual(validateLinks({ reviewUrl: '', mapsUrl: '' }), {})
  assert.equal(validateLinks({ reviewUrl: 'g.page/abc', mapsUrl: '' }).reviewUrl, 'settings.invalid.httpsUrl')
  assert.equal(validateLinks({ reviewUrl: 'http://example.com', mapsUrl: '' }).reviewUrl, 'settings.invalid.httpsUrl')
  assert.equal(validateLinks({ reviewUrl: '', mapsUrl: 'javascript:alert(1)' }).mapsUrl, 'settings.invalid.httpsUrl')
  assert.deepEqual(
    validateLinks({ reviewUrl: 'https://g.page/r/abc/review', mapsUrl: 'https://maps.app.goo.gl/xyz' }),
    {},
  )
})

test('validateTax checks rates, default rate, HSN and SAC', () => {
  const tax = createDefaultSettings().tax
  assert.deepEqual(validateTax(tax), {})
  assert.equal(validateTax({ ...tax, rates: [] })['tax.rates'], 'settings.invalid.rates')
  assert.equal(
    validateTax({ ...tax, rates: [{ id: 'a', label: '18%', percent: 120 }] })['tax.rates'],
    'settings.invalid.ratePercent',
  )
  assert.equal(
    validateTax({ ...tax, rates: [{ id: 'a', label: '18%', percent: 18 }] })['tax.defaultRate'],
    'settings.invalid.defaultRate',
  )
  assert.equal(validateTax({ ...tax, hsnGoods: '123' })['tax.hsnGoods'], 'settings.invalid.hsn')
  assert.equal(validateTax({ ...tax, hsnGoods: '87089900' })['tax.hsnGoods'], undefined)
  assert.equal(validateTax({ ...tax, sacServices: '998714' })['tax.sacServices'], undefined)
  assert.equal(validateTax({ ...tax, sacServices: '9987' })['tax.sacServices'], 'settings.invalid.sac')
})

test('validateNumbering checks prefixes and serial digits', () => {
  const numbering = createDefaultSettings().numbering
  assert.deepEqual(validateNumbering(numbering), {})
  assert.equal(validateNumbering({ ...numbering, invoicePrefix: 'JMS/1' })['numbering.invoicePrefix'], 'settings.invalid.prefix')
  assert.equal(validateNumbering({ ...numbering, invoicePrefix: 'ABCDEFG' })['numbering.invoicePrefix'], 'settings.invalid.prefix')
  assert.equal(validateNumbering({ ...numbering, digits: 2 })['numbering.digits'], 'settings.invalid.digits')
  assert.equal(validateNumbering({ ...numbering, digits: 5 })['numbering.digits'], undefined)
})

test('validateServices checks each saved service', () => {
  assert.deepEqual(validateServices([]), {})
  assert.deepEqual(
    validateServices([
      { id: 'a', name: 'General service', category: 'labour', defaultPrice: 1500, taxPercent: 18, active: true },
    ]),
    {},
  )
  const errors = validateServices([{ id: 'a', name: '', category: 'other', defaultPrice: '', taxPercent: 200 }])
  assert.equal(errors['0.name'], 'settings.invalid.required')
  assert.equal(errors['0.category'], 'settings.invalid.required')
  assert.equal(errors['0.defaultPrice'], 'settings.invalid.required')
  assert.equal(errors['0.taxPercent'], 'settings.invalid.ratePercent')
  assert.equal(validateServices([{ name: 'X', category: 'spares', defaultPrice: -5, taxPercent: 5 }])['0.defaultPrice'], 'settings.invalid.price')
})

test('WhatsApp templates accept only the four allowed placeholders', () => {
  const w = createDefaultSettings().whatsapp
  assert.deepEqual(validateWhatsApp(w), {})
  assert.deepEqual(findUnknownPlaceholders('Hi {customer}, {vehicle} {amount} {shop}'), [])
  assert.deepEqual(findUnknownPlaceholders('Hi {name}'), ['name'])
  assert.equal(validateWhatsApp({ ...w, quotationReady: 'Hello {name}' }).quotationReady, 'settings.invalid.placeholder')
  assert.equal(validateWhatsApp({ ...w, quotationReady: 'Hello {customer' }).quotationReady, 'settings.invalid.placeholder')
  // Spaces inside a placeholder are accepted by the checker and replaced in preview.
  assert.deepEqual(findUnknownPlaceholders('Hi { customer }, your { vehicle }'), [])
  assert.equal(fillTemplate('Hi { customer }', { customer: 'Ravi' }), 'Hi Ravi')
  assert.equal(validateWhatsApp({ ...w, vehicleReady: 'Hi { customer }, {vehicle} is ready' }).vehicleReady, undefined)
  // An empty or blank template is not allowed.
  assert.equal(validateWhatsApp({ ...w, paymentReceipt: '' }).paymentReceipt, 'settings.invalid.required')
  assert.equal(validateWhatsApp({ ...w, paymentReminder: '   ' }).paymentReminder, 'settings.invalid.required')
  const filled = fillTemplate('Hi {customer}, {vehicle} costs {amount}. {shop}', {
    customer: 'Ravi',
    vehicle: 'TN 09 AB 1234',
    amount: 'Rs 2,500.00',
    shop: 'JMS CAR SERVICE',
  })
  assert.equal(filled, 'Hi Ravi, TN 09 AB 1234 costs Rs 2,500.00. JMS CAR SERVICE')
})

test('buildDocumentNumber makes the financial-year format', () => {
  assert.equal(buildDocumentNumber('JMS', '26-27', 1, 4), 'JMS/26-27/0001')
  assert.equal(buildDocumentNumber(' jms ', '26-27', 12345, 4), 'JMS/26-27/12345')
  assert.equal(buildDocumentNumber('EST', '26-27', 7, 5), 'EST/26-27/00007')
})

test('buildUpiUri builds a correct UPI payment link', () => {
  assert.equal(buildUpiUri({ upiId: '', payeeName: 'JMS' }), '')
  assert.equal(
    buildUpiUri({ upiId: 'jms@okaxis', payeeName: 'JMS CAR SERVICE' }),
    'upi://pay?pa=jms%40okaxis&pn=JMS%20CAR%20SERVICE&cu=INR',
  )
  assert.equal(
    buildUpiUri({ upiId: 'jms@okaxis', payeeName: 'JMS CAR SERVICE', amount: 1250.5, note: 'Invoice JMS/26-27/0001' }),
    'upi://pay?pa=jms%40okaxis&pn=JMS%20CAR%20SERVICE&cu=INR&am=1250.50&tn=Invoice%20JMS%2F26-27%2F0001',
  )
  // Zero or invalid amount is not added.
  assert.equal(
    buildUpiUri({ upiId: 'jms@okaxis', payeeName: 'JMS', amount: 0 }),
    'upi://pay?pa=jms%40okaxis&pn=JMS&cu=INR',
  )
})

test('cleanQrUrl keeps only clean web links and buildQrPayloads hides empty settings', () => {
  assert.equal(cleanQrUrl('  '), '')
  assert.equal(cleanQrUrl('javascript:alert(1)'), '')
  assert.equal(cleanQrUrl('http://example.com'), '')
  assert.equal(cleanQrUrl(' https://maps.app.goo.gl/abc '), 'https://maps.app.goo.gl/abc')

  const empty = buildQrPayloads(createDefaultSettings())
  assert.deepEqual(empty, { upi: '', review: '', maps: '' })

  const filled = buildQrPayloads({
    payment: { upiId: 'jms@okaxis', payeeName: 'JMS CAR SERVICE' },
    links: { reviewUrl: 'https://g.page/r/abc', mapsUrl: 'https://maps.app.goo.gl/xyz' },
  })
  assert.match(filled.upi, /^upi:\/\/pay\?pa=jms%40okaxis&pn=JMS%20CAR%20SERVICE&cu=INR$/)
  assert.equal(filled.review, 'https://g.page/r/abc')
  assert.equal(filled.maps, 'https://maps.app.goo.gl/xyz')
})
