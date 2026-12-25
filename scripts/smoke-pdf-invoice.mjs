import { generateInvoicePdf, generateReceiptPdf } from '../src/pdf/invoice.js'

const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='

const invoice = {
  invoiceNo: 'JMS/26-27/0001', customerId: 'c1', customerName: 'Ravi Kumar', customerNameLower: 'ravi kumar',
  vehicleId: 'v1', vehicleRegNo: 'TN01AB1234', date: '2026-12-22', odometer: 45210,
  items: [
    {
      heading: 'ENGINE: Full Service',
      subtotal: 1000,
      lines: [
        { description: 'Engine oil', category: 'spares', qty: 2, rate: 500, amount: 1000, gstPercent: 18, priceMode: 'priced', included: false },
        { description: 'Free wash', category: 'labour', qty: 1, rate: 0, amount: 0, gstPercent: 0, priceMode: 'included', included: true },
      ],
    },
  ],
  subtotal: 1000, gstByRate: [{ percent: 18, amount: 180 }], totalGst: 180, discount: 0, roundOff: 0, grandTotal: 1180,
  sparesSubtotal: 1000, labourSubtotal: 0, machineriesSubtotal: 0,
  status: 'partial', paidAmount: 400, balance: 780, version: 2,
  terms: 'Goods once sold are not returnable.', createdBy: 'a@b.com', updatedBy: 'a@b.com',
}

const payment = {
  receiptNo: 'RCP/26-27/0001', invoiceId: 'i1', invoiceNo: 'JMS/26-27/0001', customerId: 'c1', customerName: 'Ravi Kumar',
  amount: 400, method: 'cash', date: '2026-12-22', notes: 'Advance', createdBy: 'a@b.com',
}

const settings = {
  profile: { businessName: 'JMS CAR SERVICE', tagline: 'Car Service Centre Billing & Management', address: 'No. 1/185, V.G.P. Road, Palavakkam, Chennai – 600041', phone: '9962789359', email: 'jmsjana.k@gmail.com', gstin: '33AKQPK7046L2ZN', tradeName: 'JAYAM MAINTENANCE SERVICE' },
  logo, logoVersionId: '',
  payment: { upiId: 'jms@upi', payeeName: 'JMS' },
  links: { reviewUrl: 'https://g.page/review', mapsUrl: 'https://maps.google.com/?q=jms' },
  tax: { rates: [{ id: 'gst18', label: '18%', percent: 18 }], roundOff: true },
  policies: { salesInvoiceTerms: 'Thanks', paymentReceiptFooter: 'Thank you for your payment.', showCategorySubtotals: false, footerSlogan: 'Drive Safe... Always!' },
  documents: {
    invoice: { qr: { upi: true, review: true, maps: true }, sections: { footer: true, warranty: true, returnPolicy: true, terms: true } },
    paymentReceipt: { qr: { upi: true, review: true, maps: true }, sections: { footer: true } },
  },
  whatsapp: { paymentReceipt: 'Hi {customer}' },
}
const customer = { name: 'Ravi Kumar', mobile: '9876543210', address: 'Chennai' }
const vehicle = { regNo: 'TN01AB1234', make: 'Maruti', model: 'Swift' }

try {
  const invoiceBlob = await generateInvoicePdf(invoice, settings, customer, vehicle)
  console.log('Invoice OK size:', invoiceBlob.size)
} catch (e) {
  console.error('Invoice FAILED:', e && e.message)
  console.error(e && e.stack)
}
try {
  const nonGstInvoice = {
    ...invoice,
    invoiceNo: 'NGST/26-27/0001',
    billType: 'non_gst',
    gstByRate: [],
    totalGst: 0,
    grandTotal: 1000,
    balance: 600,
    items: [
      {
        heading: 'ENGINE: Full Service',
        subtotal: 1000,
        lines: [
          { description: 'Engine oil', category: 'spares', qty: 2, rate: 500, amount: 1000, gstPercent: 0, priceMode: 'priced', included: false },
        ],
      },
    ],
  }
  const nonGstBlob = await generateInvoicePdf(nonGstInvoice, settings, customer, vehicle)
  console.log('Non-GST invoice OK size:', nonGstBlob.size)
} catch (e) {
  console.error('Non-GST invoice FAILED:', e && e.message)
  console.error(e && e.stack)
}
try {
  const receiptBlob = await generateReceiptPdf(payment, invoice, settings, customer, vehicle)
  console.log('Receipt OK size:', receiptBlob.size)
} catch (e) {
  console.error('Receipt FAILED:', e && e.message)
  console.error(e && e.stack)
}
