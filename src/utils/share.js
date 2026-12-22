// WhatsApp share helpers for invoices and payment receipts (Phase 9).
// The app never sends messages by itself: it opens WhatsApp with a ready text.

import { formatCurrency, toWhatsAppNumber } from './format.js'
import { fillTemplate } from './settings.js'

// wa.me link with the saved mobile number and the encoded message text.
export function buildWhatsAppUrl(mobile, message) {
  return `https://wa.me/${toWhatsAppNumber(mobile)}?text=${encodeURIComponent(String(message || ''))}`
}

function templateOf(settings, key) {
  const value = settings && settings.whatsapp && settings.whatsapp[key]
  return String(value || '')
}

function balanceOf(invoice) {
  const inv = invoice || {}
  const total = Number(inv.grandTotal) || 0
  const paid = Number(inv.paidAmount) || 0
  if (inv.balance !== null && inv.balance !== undefined && inv.balance !== '') return Number(inv.balance) || 0
  return Math.max(0, total - paid)
}

// Message to send with an invoice PDF. Paid invoices use the payment receipt
// template with the grand total; invoices with a balance use the payment
// reminder template with the balance amount.
export function buildInvoiceMessage(settings, invoice, customer, vehicle) {
  const inv = invoice || {}
  const balance = balanceOf(inv)
  const settled = balance <= 0
  const template = templateOf(settings, settled ? 'paymentReceipt' : 'paymentReminder')
  return fillTemplate(template, {
    customer: (customer && customer.name) || inv.customerName || '',
    vehicle: (vehicle && vehicle.regNo) || inv.vehicleRegNo || '',
    amount: formatCurrency(settled ? Number(inv.grandTotal) || 0 : balance),
    shop: (settings && settings.profile && settings.profile.businessName) || '',
  })
}

// Message to send with a payment receipt PDF.
export function buildReceiptMessage(settings, payment, invoice, customer, vehicle) {
  const p = payment || {}
  const inv = invoice || {}
  const template = templateOf(settings, 'paymentReceipt')
  return fillTemplate(template, {
    customer: (customer && customer.name) || inv.customerName || p.customerName || '',
    vehicle: (vehicle && vehicle.regNo) || inv.vehicleRegNo || '',
    amount: formatCurrency(p.amount),
    shop: (settings && settings.profile && settings.profile.businessName) || '',
  })
}
