// Low-level PDF helpers shared by every generator (invoice, estimate,
// quotation, receipt and report). Pure drawing helpers: no business rules.

import { makeQrDataUrl } from '../qr/generate.js'

export async function loadFont(doc) {
  try {
    const res = await fetch('/fonts/NotoSans-Regular.ttf')
    if (!res.ok) throw new Error('font fetch failed')
    const buffer = await res.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    let binary = ''
    const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
    }
    doc.addFileToVFS('NotoSans-Regular.ttf', btoa(binary))
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal')
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'bold')
    return 'NotoSans'
  } catch {
    return 'helvetica'
  }
}

export function strong(doc, text, x, y, options) {
  doc.text(text, x, y, options)
  doc.text(text, x + 0.18, y, options)
}

export function fitOneLine(doc, text, width) {
  return (wrapLines(doc, text, width, 1)[0]) || ''
}

export function wrapLines(doc, text, width, maxLines) {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  if (!value) return []
  let lines = doc.splitTextToSize(value, width)
  if (maxLines && lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    const last = lines[maxLines - 1]
    lines[maxLines - 1] = `${last.replace(/\s+\S*$/, '').trim()}...`
  }
  return lines
}

// Width / height ratio of an image data URL. PNG sizes are read directly from
// the header so the ratio is also correct in Node (tests and sample scripts).
export async function imageAspect(dataUrl) {
  try {
    const raw = String(dataUrl || '')
    const match = /^data:image\/(png|jpe?g|webp);base64,(.*)$/i.exec(raw)
    if (match && /png/i.test(match[1])) {
      const bin = typeof atob === 'function' ? atob(match[2]) : ''
      if (bin.length > 24) {
        const byte = (i) => bin.charCodeAt(i)
        const width = (byte(16) << 24) | (byte(17) << 16) | (byte(18) << 8) | byte(19)
        const height = (byte(20) << 24) | (byte(21) << 16) | (byte(22) << 8) | byte(23)
        if (width > 0 && height > 0) return width / height
      }
    }
    if (match && /jpe?g/i.test(match[1])) {
      const bin = typeof atob === 'function' ? atob(match[2]) : ''
      if (bin.length > 32) {
        const byte = (i) => bin.charCodeAt(i)
        let i = 2
        while (i + 9 < bin.length) {
          if (byte(i) !== 0xff) {
            i += 1
            continue
          }
          const marker = byte(i + 1)
          if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
            const height = (byte(i + 5) << 8) | byte(i + 6)
            const width = (byte(i + 7) << 8) | byte(i + 8)
            if (width > 0 && height > 0) return width / height
            break
          }
          if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            i += 2
            continue
          }
          const len = (byte(i + 2) << 8) | byte(i + 3)
          if (len < 2) break
          i += 2 + len
        }
      }
    }
  } catch {
    // Fall through to the browser Image path.
  }
  if (typeof Image === 'undefined') return 1
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1)
    img.onerror = () => resolve(1)
    img.src = dataUrl
  })
}

// QR data URL with error correction M and a quiet zone of 4 modules
// (see src/qr/generate.js).
export async function makeQr(text, size = 480) {
  if (!text) return ''
  try {
    return await makeQrDataUrl(text, size)
  } catch {
    return ''
  }
}
