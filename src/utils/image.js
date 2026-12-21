// Browser-side logo resize and compression. No upload to a server, no Cloud Storage.

export const LOGO_MAX_BYTES = 100 * 1024 // about 100 KB
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // stop very large files before decoding
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// Size in bytes of the binary data inside a base64 data URL.
export function dataUrlByteSize(dataUrl) {
  if (typeof dataUrl !== 'string') return 0
  const comma = dataUrl.indexOf(',')
  if (comma < 0) return 0
  const base64 = dataUrl.slice(comma + 1)
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding)
}

function logoError(code) {
  const error = new Error(code)
  error.code = code
  return error
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(logoError('logo-unreadable'))
    }
    img.src = url
  })
}

// Resize the picture to fit 800 px and compress to JPEG until it is under 100 KB.
// The white background keeps the logo clear on white paper and in PDFs.
export async function processLogoFile(file) {
  if (!file || !ALLOWED_TYPES.includes(file.type)) throw logoError('logo-type')
  if (file.size > MAX_UPLOAD_BYTES) throw logoError('logo-too-large')

  const img = await loadImageFromFile(file)
  const sourceWidth = img.naturalWidth || img.width
  const sourceHeight = img.naturalHeight || img.height
  if (!sourceWidth || !sourceHeight) throw logoError('logo-unreadable')

  const fit = Math.min(1, 800 / Math.max(sourceWidth, sourceHeight))
  const baseWidth = Math.max(1, Math.round(sourceWidth * fit))
  const baseHeight = Math.max(1, Math.round(sourceHeight * fit))

  const canvas = document.createElement('canvas')
  const scales = [1, 0.8, 0.65, 0.5, 0.4, 0.3]
  const qualities = [0.85, 0.75, 0.65, 0.55, 0.45]

  for (const scale of scales) {
    canvas.width = Math.max(1, Math.round(baseWidth * scale))
    canvas.height = Math.max(1, Math.round(baseHeight * scale))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    for (const quality of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      const bytes = dataUrlByteSize(dataUrl)
      if (bytes <= LOGO_MAX_BYTES) {
        return { dataUrl, bytes, width: canvas.width, height: canvas.height }
      }
    }
  }
  throw logoError('logo-compress')
}

export function formatKilobytes(bytes) {
  return `${Math.max(1, Math.round(Number(bytes) / 1024))} KB`
}
