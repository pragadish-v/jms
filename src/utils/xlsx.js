// Small .xlsx writer: one sheet with fixed column widths and a few styles.
// No external office library. The zip part uses fflate, which jsPDF already
// brings into the app.
import { zipSync, strToU8 } from 'fflate'

export const XLSX_STYLES = {
  default: 0,
  title: 1,
  header: 2,
  section: 3,
  money: 4,
  right: 5,
  bold: 6,
  wrap: 7,
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

function xmlEscape(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function colName(index) {
  let n = index
  let name = ''
  do {
    name = String.fromCharCode(65 + (n % 26)) + name
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return name
}

function safeSheetName(name) {
  const clean = String(name || 'Sheet1').replace(/[\\/?*[\]:]/g, ' ').trim()
  return (clean || 'Sheet1').slice(0, 31)
}

function contentTypes() {
  return `${XML_HEAD}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
}

function rootRels() {
  return `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
}

function workbookXml(sheetName) {
  return `${XML_HEAD}
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${xmlEscape(sheetName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
}

function workbookRels() {
  return `${XML_HEAD}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
}

function stylesXml() {
  return `${XML_HEAD}
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="4">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FF11275A"/><name val="Calibri"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF11275A"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="right"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`
}

function sheetXml({ cols, rows }) {
  const widthCols = (cols || []).map((width, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${Number(width) || 14}" customWidth="1"/>`,
  ).join('')

  const merges = []
  const rowXml = []
  let rowNumber = 0
  for (const row of rows || []) {
    const cells = Array.isArray(row) ? row : row.cells
    if (!cells || cells.every((cell) => cell === null || cell === undefined || cell === '')) {
      rowNumber += 1
      continue
    }
    rowNumber += 1
    const mergeAll = Boolean(row && !Array.isArray(row) && row.span)
    let colIndex = 0
    const cellXml = []
    for (const rawCell of cells) {
      const cell = rawCell && typeof rawCell === 'object' ? rawCell : { v: rawCell }
      if (cell.v === null || cell.v === undefined || cell.v === '') {
        colIndex += 1
        continue
      }
      const ref = `${colName(colIndex)}${rowNumber}`
      const style = Number.isInteger(cell.s) ? cell.s : XLSX_STYLES.default
      const isNumber = typeof cell.v === 'number' && Number.isFinite(cell.v)
      if (isNumber) {
        cellXml.push(`<c r="${ref}" s="${style}"><v>${cell.v}</v></c>`)
      } else {
        cellXml.push(`<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(cell.v)}</t></is></c>`)
      }
      colIndex += 1
      if (mergeAll) break
    }
    if (mergeAll && (cols || []).length > 1) {
      merges.push(`<mergeCell ref="${colName(0)}${rowNumber}:${colName(cols.length - 1)}${rowNumber}"/>`)
    }
    rowXml.push(`<row r="${rowNumber}">${cellXml.join('')}</row>`)
  }

  return `${XML_HEAD}
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
${widthCols ? `<cols>${widthCols}</cols>` : ''}
<sheetData>${rowXml.join('')}</sheetData>
${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`
}

// Build an .xlsx file as bytes from simple rows.
// rows: array of { cells: [{ v, s }], span: true } or plain arrays of cells.
export function buildXlsx({ sheetName = 'Sheet1', cols = [], rows = [] } = {}) {
  const files = {
    '[Content_Types].xml': strToU8(contentTypes()),
    '_rels/.rels': strToU8(rootRels()),
    'xl/workbook.xml': strToU8(workbookXml(safeSheetName(sheetName))),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRels()),
    'xl/styles.xml': strToU8(stylesXml()),
    'xl/worksheets/sheet1.xml': strToU8(sheetXml({ cols, rows })),
  }
  return zipSync(files, { level: 6 })
}
