import { generateReportPdf } from '../src/pdf/report.js'
import { buildReport } from '../src/utils/reports.js'

const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='

const settings = {
  profile: { businessName: 'JMS CAR SERVICE', tagline: 'Car Service Centre Billing & Management', address: 'No. 1/185, V.G.P. Road, Palavakkam, Chennai – 600041', phone: '9962789359', email: 'jmsjana.k@gmail.com', gstin: '33AKQPK7046L2ZN' },
  logo,
  logoVersionId: '',
}

const report = buildReport(
  {
    invoices: [
      { date: '2026-12-05', grandTotal: 1180, totalGst: 180, discount: 0, paidAmount: 400, balance: 780 },
      { date: '2026-12-12', grandTotal: 2500, totalGst: 381, discount: 100, paidAmount: 2500, balance: 0 },
    ],
    payments: [
      { date: '2026-12-05', method: 'cash', amount: 400 },
      { date: '2026-12-12', method: 'upi', amount: 2500 },
    ],
    creditNotes: [{ date: '2026-12-13', amount: 100 }],
    outstanding: [
      { id: 'i1', invoiceNo: 'JMS/26-27/0001', customerName: 'Ravi Kumar', vehicleRegNo: 'TN01AB1234', date: '2026-12-05', grandTotal: 1180, paidAmount: 400, balance: 780, status: 'partial' },
    ],
    parts: [
      { id: 'p1', name: 'Oil filter', qty: 10, minQty: 2, purchasePrice: 100, sellingPrice: 150 },
      { id: 'p2', name: 'Brake pad', qty: 1, minQty: 2, purchasePrice: 500, sellingPrice: 800 },
    ],
  },
  { from: '2026-12-01', to: '2026-12-31' },
)

try {
  const blob = await generateReportPdf(
    { ...report, generatedAt: '22-Dec-2026 10:30', generatedBy: 'a@b.com' },
    settings,
  )
  console.log('Report PDF OK size:', blob.size)
} catch (e) {
  console.error('Report PDF FAILED:', e && e.message)
  console.error(e && e.stack)
}
