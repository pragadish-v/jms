// Dashboard helpers: today's activity, month totals, outstanding and stock.
// Pure functions built on the report helpers, so the dashboard and the
// Reports screen always show the same figures for the same records.

import {
  filterByDate,
  summarizeRevenue,
  summarizeOutstanding,
  summarizeStock,
  toDateInput,
} from './reports.js'

// raw: invoices, payments and creditNotes for the current month; outstanding
// invoices (balance > 0) and parts as loaded from Firestore; recentInvoices.
export function buildDashboard(
  {
    invoices = [],
    payments = [],
    creditNotes = [],
    outstanding = [],
    parts = [],
    recentInvoices = [],
  } = {},
  today = new Date(),
) {
  const todayKey = toDateInput(today)
  const todaySummary = summarizeRevenue({
    invoices: filterByDate(invoices, todayKey, todayKey),
    payments: filterByDate(payments, todayKey, todayKey),
    creditNotes: [],
  })
  const monthSummary = summarizeRevenue({ invoices, payments, creditNotes })
  return {
    today: {
      date: todayKey,
      invoiceCount: todaySummary.invoiceCount,
      invoiced: todaySummary.invoiced,
      paymentCount: todaySummary.paymentsCount,
      received: todaySummary.received,
    },
    month: {
      invoiceCount: monthSummary.invoiceCount,
      invoiced: monthSummary.invoiced,
      totalGst: monthSummary.totalGst,
      paymentCount: monthSummary.paymentsCount,
      received: monthSummary.received,
      credited: monthSummary.credited,
    },
    outstanding: summarizeOutstanding(outstanding),
    stock: summarizeStock(parts),
    recent: (Array.isArray(recentInvoices) ? recentInvoices : []).slice(0, 5).map((invoice) => ({
      id: invoice.id || '',
      invoiceNo: invoice.invoiceNo || '',
      customerName: invoice.customerName || '',
      date: invoice.date || '',
      grandTotal: Number(invoice.grandTotal) || 0,
      status: invoice.status || 'unpaid',
    })),
  }
}
