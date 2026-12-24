import { DEFAULT_LOGO_DATA_URL } from './defaultLogo.js'
import { cloneDefaultCatalog, cloneDefaultPackages } from '../utils/serviceCatalog.js'

// Initial values for settings/business.
// The real values live in Firestore after the first Save. Nothing here is used
// as a permanent business rule: every field can be changed in the Settings screen.

export const DOCUMENT_TYPES = ['estimate', 'quotation', 'invoice', 'paymentReceipt', 'other']
export const QR_KEYS = ['upi', 'review', 'maps']
export const SECTION_KEYS = ['footer', 'warranty', 'returnPolicy', 'terms']
export const SERVICE_CATEGORIES = ['spares', 'labour', 'machineries']
export const WHATSAPP_KEYS = ['quotationReady', 'vehicleReady', 'paymentReminder', 'paymentReceipt']
export const PLACEHOLDER_KEYS = ['customer', 'vehicle', 'amount', 'shop']
export const NUMBERING_PREFIX_FIELDS = [
  'invoicePrefix',
  'estimatePrefix',
  'quotationPrefix',
  'receiptPrefix',
  'jobCardPrefix',
  'creditNotePrefix',
]

export const TAX_TREATMENTS = ['cgst_sgst', 'igst']
export const CA_STATUSES = ['pending', 'confirmed']
export const QUOTATION_NUMBERING_MODES = ['shared', 'separate']

export const FINANCIAL_YEAR_START_MONTH = 4 // April, fixed by the specification

export const DEFAULT_PROFILE = {
  businessName: 'JMS CAR SERVICE',
  legalName: 'K JANARTHANAN',
  tradeName: 'JAYAM MAINTANCE SERVICE',
  contactPerson: 'K. Janarthanan',
  designation: 'AMIE (Manager)',
  address: 'No. 1/185, V.G.P. Road, Palavakkam, Chennai – 600041',
  phone: '9962789359',
  email: 'jmsjana.k@gmail.com',
  gstin: '33AKQPK7046L2ZN',
  showGstinOnEstimates: true,
  extraHeaderLine: '',
  showExtraHeaderLine: false,
}

export const DEFAULT_TAX_RATES = [
  { id: 'gst0', label: '0%', percent: 0 },
  { id: 'gst5', label: '5%', percent: 5 },
  { id: 'gst12', label: '12%', percent: 12 },
  { id: 'gst18', label: '18%', percent: 18 },
  { id: 'gst28', label: '28%', percent: 28 },
]

export const DEFAULT_POLICIES = {
  footerSlogan: '',
  estimateValidityDays: 7,
  showCategorySubtotals: false,
  receiptFooter: '',
  warranty: '',
  returnPolicy: '',
  salesInvoiceTerms: '',
  paymentTerms: '',
  invoiceFooterMessage: '',
  estimateFooter: '',
  quotationFooter: '',
  paymentReceiptFooter: '',
}

export const DEFAULT_WHATSAPP = {
  quotationReady:
    'Hello {customer}, the quotation for your vehicle {vehicle} is ready. Total: {amount}. Thank you, {shop}.',
  vehicleReady:
    'Hello {customer}, your vehicle {vehicle} is ready for delivery. Amount due: {amount}. Thank you, {shop}.',
  paymentReminder:
    'Hello {customer}, a payment of {amount} is pending for your vehicle {vehicle}. Kindly pay soon. Thank you, {shop}.',
  paymentReceipt:
    'Hello {customer}, we received your payment of {amount} for your vehicle {vehicle}. Thank you, {shop}.',
}

function buildDocumentConfig(qr = {}, sections = {}) {
  const out = { qr: {}, sections: {} }
  for (const key of QR_KEYS) out.qr[key] = Boolean(qr[key])
  for (const key of SECTION_KEYS) out.sections[key] = Boolean(sections[key])
  return out
}

// Suggested defaults from Section 13:
// UPI on invoices and receipts with a balance; Review and Maps on invoices and receipts.
export function defaultDocuments() {
  return {
    estimate: buildDocumentConfig({}, { footer: true }),
    quotation: buildDocumentConfig({}, { footer: true }),
    invoice: buildDocumentConfig(
      { upi: true, review: true, maps: true },
      { footer: true, warranty: true, returnPolicy: true, terms: true },
    ),
    paymentReceipt: buildDocumentConfig(
      { upi: true, review: true, maps: true },
      { footer: true },
    ),
    other: buildDocumentConfig({}, {}),
  }
}

export function createDefaultSettings() {
  return {
    profile: { ...DEFAULT_PROFILE },
    logo: DEFAULT_LOGO_DATA_URL,
    logoVersionId: '',
    payment: { upiId: '', payeeName: '' },
    links: { reviewUrl: '', mapsUrl: '' },
    tax: {
      rates: DEFAULT_TAX_RATES.map((rate) => ({ ...rate })),
      defaultRateId: 'gst18',
      hsnGoods: '',
      sacServices: '',
      roundOff: true,
      gstInvoiceEnabled: true,
      nonGstReceiptEnabled: false,
      defaultTreatment: 'cgst_sgst',
      showCreditNotesSeparately: true,
      caStatus: 'pending',
      caConfirmedOn: '',
      caNotes: '',
      cancellationInstructions: '',
    },
    numbering: {
      invoicePrefix: 'JMS',
      estimatePrefix: 'EST',
      quotationPrefix: 'QTN',
      receiptPrefix: 'RCP',
      jobCardPrefix: 'JC',
      creditNotePrefix: 'CN',
      nonGstPrefix: 'NGST',
      quotationMode: 'shared',
      digits: 4,
      invoiceStart: 1,
      estimateStart: 1,
      quotationStart: 1,
      creditNoteStart: 1,
      nonGstStart: 1,
      receiptStart: 1,
      jobCardStart: 1,
    },
    policies: { ...DEFAULT_POLICIES },
    services: [],
  serviceCatalog: cloneDefaultCatalog(),
  servicePackages: cloneDefaultPackages(),
    whatsapp: { ...DEFAULT_WHATSAPP },
    documents: defaultDocuments(),
  }
}
