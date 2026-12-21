import { generateEstimatePdf } from '../src/pdf/estimate.js'
const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='
const estimate = {
  estimateNo: 'EST/26-27/0001', customerId: 'c1', customerName: 'Ravi Kumar', customerNameLower: 'ravi kumar',
  vehicleId: 'v1', vehicleRegNo: 'TN01AB1234', date: '2026-12-21', validTill: '2026-12-28',
  items: [{ heading: '1 Service', lines: [{ description: 'Oil change', category: 'labour', qty: 1, rate: 500, amount: 500, gstPercent: 18, priceMode: 'priced' }], subtotal: 500 }],
  subtotal: 500, gstByRate: [{ percent: 18, amount: 90 }], totalGst: 90, discount: 0, roundOff: 0, grandTotal: 590,
  status: 'draft', version: 1, createdAt: new Date(), updatedAt: new Date(), createdBy: 'a@b.com', updatedBy: 'a@b.com', terms: 'Pay within 7 days.',
}
const settings = {
  profile: { businessName: 'JMS CAR SERVICE', tagline: 'Car Service Centre Billing & Management', address: 'No. 1/185, V.G.P. Road, Palavakkam, Chennai – 600041', phone: '9962789359', email: 'jmsjana.k@gmail.com' },
  logo, logoVersionId: '',
  payment: { upiId: 'jms@upi', payeeName: 'JMS' },
  links: { reviewUrl: 'https://g.page/review', mapsUrl: 'https://maps.google.com/?q=jms' },
  tax: { rates: [{ id: 'gst18', label: '18%', percent: 18 }], roundOff: true },
  policies: { estimateFooter: 'Thanks', estimateValidityDays: 7, showCategorySubtotals: false, footerSlogan: 'Drive Safe... Always!' },
  numbering: { estimatePrefix: 'EST', digits: 4 },
  whatsapp: { quotationReady: 'Hi {customer}' },
  services: [],
}
const customer = { name: 'Ravi Kumar', mobile: '9876543210', address: 'Chennai' }
const vehicle = { regNo: 'TN01AB1234', make: 'Maruti', model: 'Swift' }
try {
  const blob = await generateEstimatePdf(estimate, settings, customer, vehicle)
  console.log('OK size:', blob.size)
} catch (e) {
  console.error('FAILED:', e && e.message)
  console.error(e && e.stack)
}
