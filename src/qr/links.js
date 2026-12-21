// Build the text that goes inside each QR code. A QR code is only a link;
// it is never created from a manually uploaded image.

// UPI payment link: upi://pay with pa (UPI ID), pn (payee name), cu=INR.
// Add am (amount) and tn (note) for an invoice with a balance.
export function buildUpiUri({ upiId, payeeName, amount, note } = {}) {
  const pa = String(upiId ?? '').trim()
  const pn = String(payeeName ?? '').trim()
  if (!pa || !pn) return ''
  const params = [`pa=${encodeURIComponent(pa)}`, `pn=${encodeURIComponent(pn)}`, 'cu=INR']
  const amt = Number(amount)
  if (Number.isFinite(amt) && amt > 0) params.push(`am=${amt.toFixed(2)}`)
  const tn = String(note ?? '').trim()
  if (tn) params.push(`tn=${encodeURIComponent(tn)}`)
  return `upi://pay?${params.join('&')}`
}

// Return a clean https web link, or '' when the setting is empty or not https.
export function cleanQrUrl(value) {
  const text = String(value ?? '').trim()
  if (!text) return ''
  try {
    const url = new URL(text)
    if (url.protocol === 'https:') return text
  } catch {
    // Not a valid URL.
  }
  return ''
}

// Text for the three QRs from the current settings.
export function buildQrPayloads(settings) {
  return {
    upi: buildUpiUri(settings && settings.payment),
    review: cleanQrUrl(settings && settings.links && settings.links.reviewUrl),
    maps: cleanQrUrl(settings && settings.links && settings.links.mapsUrl),
  }
}
