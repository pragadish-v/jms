import QRCode from 'qrcode'

// Plain black modules on a white background. The quiet zone (margin) keeps the
// code readable when printed at about 2.5 cm or larger.
export async function makeQrDataUrl(text, size = 480) {
  const value = String(text ?? '').trim()
  if (!value) return ''
  return QRCode.toDataURL(value, {
    errorCorrectionLevel: 'M',
    margin: 4,
    width: size,
    color: { dark: '#000000', light: '#ffffff' },
  })
}
