# Generates the PWA icons, favicon and embedded default logo from public/logo.jpg.
# Run from the project root: npm run icons
Add-Type -AssemblyName System.Drawing

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$logoSrc = Join-Path $root 'public/logo.jpg'
$logo = [System.Drawing.Bitmap]::FromFile($logoSrc)

function Save-Icon([int]$size, [double]$widthFraction, [string]$relPath) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::White)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $w = $size * $widthFraction
  $h = $w * $logo.Height / $logo.Width
  $x = ($size - $w) / 2
  $y = ($size - $h) / 2
  $dest = New-Object System.Drawing.RectangleF([float]$x, [float]$y, [float]$w, [float]$h)
  $g.DrawImage($logo, $dest)
  $g.Dispose()
  $out = Join-Path $root $relPath
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Output "wrote $relPath"
}

function New-IconBytes([int]$size, [double]$widthFraction) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::White)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $w = $size * $widthFraction
  $h = $w * $logo.Height / $logo.Width
  $dest = New-Object System.Drawing.RectangleF([float](($size - $w) / 2), [float](($size - $h) / 2), [float]$w, [float]$h)
  $g.DrawImage($logo, $dest)
  $g.Dispose()
  $stream = New-Object System.IO.MemoryStream
  $bmp.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  $bytes = $stream.ToArray()
  $stream.Dispose()
  return $bytes
}

$icons = @(
  @('public/icons/icon-192.png', 192, 0.88),
  @('public/icons/icon-512.png', 512, 0.88),
  @('public/icons/icon-maskable-512.png', 512, 0.76),
  @('public/apple-touch-icon.png', 180, 0.88),
  @('public/favicon-32.png', 32, 0.92)
)
foreach ($icon in $icons) {
  Save-Icon -size $icon[1] -widthFraction $icon[2] -relPath $icon[0]
}

# Vector favicon file that embeds a small PNG copy of the logo.
$faviconPng = New-IconBytes -size 64 -widthFraction 0.92
$faviconB64 = [Convert]::ToBase64String($faviconPng)
$svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#ffffff"/><image width="64" height="64" href="data:image/png;base64,' + $faviconB64 + '"/></svg>'
[System.IO.File]::WriteAllText((Join-Path $root 'public/favicon.svg'), $svg, (New-Object System.Text.UTF8Encoding($false)))
Write-Output 'wrote public/favicon.svg'

# Embedded default logo module. The old default JPEG is recognised by length and
# hash, so saved settings that still hold it show the new logo.
$jpegBytes = [System.IO.File]::ReadAllBytes($logoSrc)
$logoB64 = [Convert]::ToBase64String($jpegBytes)
$dataUrl = 'data:image/jpeg;base64,' + $logoB64
$js = @"
// Default logo (JMS CAR SERVICE). Used until a different logo is uploaded.
export const DEFAULT_LOGO_DATA_URL = "$dataUrl"

// Older installs saved the previous default logo in Firestore settings. These
// values identify that exact old default so the app shows the new logo.
const LEGACY_LOGO_LENGTH = 76859
const LEGACY_LOGO_HASH = 3675808931

function fnv1a(text) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function isLegacyDefaultLogo(value) {
  if (typeof value !== 'string' || value.length !== LEGACY_LOGO_LENGTH) return false
  return fnv1a(value) === LEGACY_LOGO_HASH
}
"@
[System.IO.File]::WriteAllText((Join-Path $root 'src/config/defaultLogo.js'), $js, (New-Object System.Text.UTF8Encoding($false)))
Write-Output 'wrote src/config/defaultLogo.js'
$logo.Dispose()
