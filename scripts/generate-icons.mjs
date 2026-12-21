// Generates the PWA icons (plain PNG, no dependencies).
// Deep blue square with white "JMS" letters. Run: node scripts/generate-icons.mjs
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'

const BRAND = [0x12, 0x33, 0x7f]
const WHITE = [0xff, 0xff, 0xff]

const GLYPHS = {
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
}
const TEXT = 'JMS'

function crc32(buffer) {
  let crc = ~0
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i]
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return ~crc >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function encodePng(size, pixels) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function drawIcon(size, paddingRatio = 0.16) {
  const pixels = Buffer.alloc(size * size * 4)
  const set = (x, y, c) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const i = (y * size + x) * 4
    pixels[i] = c[0]
    pixels[i + 1] = c[1]
    pixels[i + 2] = c[2]
    pixels[i + 3] = 255
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) set(x, y, BRAND)

  const cols = TEXT.length * 5 + (TEXT.length - 1)
  const rows = 7
  const area = Math.floor(size * (1 - paddingRatio * 2))
  const cell = Math.max(1, Math.floor(area / Math.max(cols, rows)))
  const originX = Math.floor((size - cols * cell) / 2)
  const originY = Math.floor((size - rows * cell) / 2)
  TEXT.split('').forEach((letter, li) => {
    const glyph = GLYPHS[letter]
    glyph.forEach((row, ry) => {
      row.split('').forEach((bit, rx) => {
        if (bit !== '1') return
        const px = originX + (li * 6 + rx) * cell
        const py = originY + ry * cell
        for (let dy = 0; dy < cell; dy++) for (let dx = 0; dx < cell; dx++) set(px + dx, py + dy, WHITE)
      })
    })
  })
  return encodePng(size, pixels)
}

const targets = [
  ['public/icons/icon-192.png', 192, 0.12],
  ['public/icons/icon-512.png', 512, 0.12],
  ['public/icons/icon-maskable-512.png', 512, 0.24],
  ['public/apple-touch-icon.png', 180, 0.14],
  ['public/favicon-32.png', 32, 0.08],
]
mkdirSync('public/icons', { recursive: true })
for (const [path, size, pad] of targets) {
  writeFileSync(path, drawIcon(size, pad))
  console.log('wrote', path)
}

// Vector favicon for the browser tab.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#12337f"/><text x="32" y="41" font-family="Arial,Helvetica,sans-serif" font-size="24" font-weight="700" text-anchor="middle" fill="#ffffff">JMS</text></svg>`
writeFileSync('public/favicon.svg', svg)
console.log('wrote public/favicon.svg')
