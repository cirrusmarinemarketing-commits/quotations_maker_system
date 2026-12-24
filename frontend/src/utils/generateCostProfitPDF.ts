import jsPDF from 'jspdf'
import { SARABUN_REGULAR_BASE64, SARABUN_BOLD_BASE64 } from '../assets/fonts/sarabunBase64'
import { CIRRUS_LOGO_PNG_BASE64 } from '../assets/cirrusLogoBase64'
import { PDF_LAYOUT } from './quotationPdfConfig'
import { api } from '../services/api'
import type { CostProfitQuotation, CostProfitGroup, CostProfitLine, Company } from '../services/api'

type Basis = 'quoted' | 'bank'

const money = (n: number | null | undefined): string =>
  n == null ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const moneyThb = (n: number | null | undefined): string => (n == null ? '—' : `${money(n)}THB`)
const percentText = (n: number | null | undefined): string => (n == null ? '—' : `${Number(n.toFixed(2))}%`)

// claude_prompt.txt ("Margin display: 3 decimal places..."): unchanged.
function roundHalfUp3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function marginStr(numerator: number | null, denominator: number | null): string {
  return numerator != null && denominator != null && denominator > 0
    ? `${roundHalfUp3((numerator / denominator) * 100).toFixed(3)}%`
    : '—'
}

function formatDateOnly(dateStr: string | null): string | null {
  if (!dateStr) return null
  const [y, m, d] = dateStr.split('-').map(Number)
  if (!y || !m || !d) return null
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

function costForBasis(line: CostProfitLine, basis: Basis): number | null {
  if (!line.costKnown) return null
  return basis === 'quoted' ? line.costQuoted : line.costBank
}

// claude_prompt.txt ("the one without ... notes"): same zero-priced-line
// predicate as the report page's own ItemRow() -- unchanged, see PROGRESS_LOG.md.
function isDescriptionLine(line: CostProfitLine): boolean {
  return (line.kind === 'part' || line.kind === 'stock') && line.unitPriceIncVat === 0 && line.costKnown && line.costQuoted === 0
}

function lineFcValue(line: CostProfitLine, currency: string | null): number | null {
  if (!currency) return null
  return currency === 'THB' ? line.unitCostThb : line.unitCostFc
}
function fcText(value: number | null, currency: string | null): string {
  return value != null && currency ? `${currency} ${money(value)}` : '—'
}

type PdfRow =
  | { type: 'heading'; text: string }
  | { type: 'part'; line: CostProfitLine; group: CostProfitGroup | null }
  | { type: 'description'; line: CostProfitLine }
  | { type: 'shipping'; line: CostProfitLine; group: CostProfitGroup }

// claude_prompt.txt ("one heading row per supplier group"), Change 1: a
// heading row is inserted before an external group's own lines, right where
// collectRows already visits that group -- stock groups (no supplier) and
// the 'other' bucket (skipped entirely, as before) get no heading.
function collectRows(quotation: CostProfitQuotation): PdfRow[] {
  const rows: PdfRow[] = []
  for (const group of quotation.groups) {
    if (group.kind === 'other') continue
    if (group.kind === 'external') rows.push({ type: 'heading', text: group.sourceName })
    for (const line of group.lines) {
      if (line.kind === 'shipping') {
        rows.push({ type: 'shipping', line, group })
      } else if (line.kind === 'part' || line.kind === 'stock') {
        rows.push(isDescriptionLine(line) ? { type: 'description', line } : { type: 'part', line, group: group.kind === 'stock' ? null : group })
      }
    }
  }
  return rows
}

const COLS = [
  { key: 'qnum', label: 'Quotation #', w: 20.775 },
  // 12 mm moved from Part lists to the Import Tax % column so the table keeps its total width
  { key: 'part', label: 'Part lists', w: 35.09 },
  { key: 'costFc', label: '', w: 23.545 },
  { key: 'costThbUnit', label: 'Cost price THB Per Unit', w: 23.545 },
  { key: 'qty', label: 'Qty.', w: 9.695 },
  { key: 'costThbTotal', label: 'Total Cost Price THB', w: 23.545 },
  { key: 'unit', label: 'Unit', w: 11.08 },
  { key: 'sell', label: 'Selling Price after Markup +VAT 7% +Shipping', w: 27.7 },
  { key: 'taxPct', label: 'Import Tax %', w: 12 },
  { key: 'tax', label: 'Import Tax', w: 19.39 },
  { key: 'd10', label: 'Selling Price after Discount 10%', w: 23.545 },
  { key: 'd15', label: 'Selling Price after Discount 15%', w: 23.545 },
  { key: 'd20', label: 'Selling Price after Discount 20%', w: 23.545 },
] as const

export function computeColumnEdges(margin: number): number[] {
  const edges = [margin]
  let x = margin
  for (const c of COLS) {
    x += c.w
    edges.push(x)
  }
  return edges // length COLS.length + 1: edges[0]=margin (left), edges[COLS.length]=tableRight
}

// --- Colour palette (fix 5) -- this list and no other colour. ---
const BORDER: [number, number, number] = [154, 166, 181] // #9AA6B5
const TITLE_BG: [number, number, number] = [214, 224, 238] // #D6E0EE
const VALUE_BG: [number, number, number] = [243, 246, 250] // #F3F6FA
const HEADER_BG: [number, number, number] = [227, 234, 243] // #E3EAF3
const MARKUP_HEADER_BG: [number, number, number] = [203, 217, 238] // #CBD9EE
const SHIPPING_BG: [number, number, number] = [247, 249, 251] // #F7F9FB
const LABEL_BG: [number, number, number] = [233, 238, 245] // #E9EEF5 (Total row + the discount table's non-highlighted row labels)
const PROFIT_BG: [number, number, number] = [207, 235, 215] // #CFEBD7 (six-value band only, unchanged by this round)
const LOSS_BG: [number, number, number] = [246, 202, 202] // #F6CACA (six-value band only, unchanged by this round)
const BLACK: [number, number, number] = [0, 0, 0]

const DISCOUNT_PROFIT_TEXT: [number, number, number] = [10, 122, 53] // #0A7A35
const DISCOUNT_LOSS_TEXT: [number, number, number] = [192, 38, 27] // #C0261B
const DISCOUNT_HIGHLIGHT_BG: [number, number, number] = [27, 79, 120] // #1B4F78
const DISCOUNT_HIGHLIGHT_TEXT: [number, number, number] = [255, 255, 255] // #FFFFFF
const DISCOUNT_HIGHLIGHT_PROFIT_TEXT: [number, number, number] = [139, 232, 168] // #8BE8A8
const DISCOUNT_HIGHLIGHT_LOSS_TEXT: [number, number, number] = [255, 163, 155] // #FFA39B

const PT_TO_MM = 25.4 / 72
const PAD_V = 3 * PT_TO_MM
const PAD_H = 5 * PT_TO_MM
const LINE_FACTOR = 1.3 // "line-height at least 1.3"
const BORDER_W = 1 * PT_TO_MM
function lineHeightMm(fontSizePt: number): number {
  return fontSizePt * LINE_FACTOR * PT_TO_MM
}

function profitFill(profit: number | null): [number, number, number] | null {
  if (profit == null) return null
  return profit >= 0 ? PROFIT_BG : LOSS_BG
}

// [Companies -> core migration, claude_prompt.txt] `activeCompanies`
// replaces the old hardcoded COMPANY.companies name list in the header --
// passed in (not fetched here) so this function, which supports being
// called repeatedly onto the same `pdfIn` document (a batch/merge use),
// doesn't refetch the same unchanging list once per quotation. The one
// real caller, generateCostProfitPDF below, fetches it once.
export function buildCostProfitPDFDoc(
  quotation: CostProfitQuotation,
  basis: Basis,
  pdfIn?: jsPDF,
  activeCompanies: Company[] = [],
): jsPDF {
  const pdf = pdfIn ?? new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })

  pdf.addFileToVFS('Sarabun-Regular.ttf', SARABUN_REGULAR_BASE64)
  pdf.addFont('Sarabun-Regular.ttf', 'Sarabun', 'normal')
  pdf.addFileToVFS('Sarabun-Bold.ttf', SARABUN_BOLD_BASE64)
  pdf.addFont('Sarabun-Bold.ttf', 'Sarabun', 'bold')

  const pageHeight = pdf.internal.pageSize.getHeight()
  const margin = 8
  const contentBottom = pageHeight - margin

  const setFont = (size: number, bold = false) => {
    pdf.setFont('Sarabun', bold ? 'bold' : 'normal')
    pdf.setFontSize(size)
    pdf.setTextColor(...BLACK)
  }
  const setBorder = () => {
    pdf.setDrawColor(...BORDER)
    pdf.setLineWidth(BORDER_W)
  }

  const colEdges = computeColumnEdges(margin)
  const colX = colEdges.slice(0, COLS.length)
  const tableRight = colEdges[COLS.length]
  const tableWidth = tableRight - margin

  // claude_prompt.txt ("finish the lower section"), Change 2, step 1: one
  // row per external group, left edge = margin, total width 127 mm. The
  // task's own literal widths (20/18/12/34/15/12/16) are used except SCB
  // (12->14) and Discount (16->14): at 12 mm, the SCB header's own longest
  // word ("Currency") measured 9.78 mm against only 8.47 mm available at
  // 6.8 pt, and still 8.63 mm vs 8.47 mm even at the 6.0 pt floor -- a
  // single word that cannot be wrapped any smaller, so width (not font)
  // had to move. Discount gives up the 2 mm (it only ever holds an empty
  // cell) so the total stays 127. Verified with the real embedded
  // Sarabun font at 6.8 pt against the fixture Change 2 actually requires
  // (QTS261208003-shaped: all groups THB) -- every cell in that scenario
  // fits on one line (Date is the tightest, 29.57 mm of 30.47 mm
  // available). A foreign-currency group's QT Maker/SCB cell text
  // (unchanged "today's exact text", e.g. "USDTHB ( USD : ฿35.5)") and a
  // large foreign-group Trans Fee amount are still long enough that they
  // no longer fit these columns on one line -- see Report, Open items;
  // not adjusted further, because closing those gaps would take far more
  // than a "minimal" width change.
  const GROUP_COLS = [
    { key: 'supplier', label: 'Supplier', w: 20 },
    { key: 'qtMaker', label: 'Currency in QT Maker with Buffer', w: 18 },
    { key: 'scb', label: 'Currency in SCB Web Site', w: 14 },
    { key: 'date', label: 'Date', w: 34 },
    { key: 'transFee', label: 'Trans Fee', w: 15 },
    { key: 'markup', label: 'Mark up (%)', w: 12 },
    { key: 'discount', label: 'Discount from supplier (%)', w: 14 },
  ] as const
  const groupColX: number[] = []
  {
    let gx = margin
    for (const c of GROUP_COLS) {
      groupColX.push(gx)
      gx += c.w
    }
  }

  const groupCurrencies = new Set(
    quotation.groups.filter((g) => g.kind === 'external' && g.currency).map((g) => g.currency as string),
  )
  const singleCurrency = groupCurrencies.size === 1 ? [...groupCurrencies][0] : null
  const costFcHeader = singleCurrency ? `Cost price ${singleCurrency} with discount` : 'Cost price (FC) with discount'

  const headerLabels: Record<string, string> = {
    qnum: COLS[0].label,
    part: COLS[1].label,
    costFc: costFcHeader,
    costThbUnit: COLS[3].label,
    qty: COLS[4].label,
    costThbTotal: COLS[5].label,
    unit: COLS[6].label,
    sell: COLS[7].label,
    taxPct: COLS[8].label,
    tax: COLS[9].label,
    d10: COLS[10].label,
    d15: COLS[11].label,
    d20: COLS[12].label,
  }

  let y = margin

  const drawTopHeader = () => {
    const logoY = y
    const logoHeight = PDF_LAYOUT.header.logoHeight
    const logoWidth = logoHeight * (824 / 226)
    pdf.addImage(CIRRUS_LOGO_PNG_BASE64, 'PNG', margin, logoY, logoWidth, logoHeight)

    setFont(7, false)
    activeCompanies.forEach((company, index) => {
      pdf.text(company.name, margin + logoWidth + 3, logoY + 2 + index * 4)
    })
    const dateY = logoY + logoHeight
    const qnumY = dateY - 4

    setFont(9, false)
    pdf.text('Quotation #', tableRight - 43, qnumY, { align: 'right' })
    setFont(9, true)
    pdf.text(quotation.number, tableRight, qnumY, { align: 'right' })
    setFont(9, false)
    pdf.text('Date:', tableRight - 43, dateY, { align: 'right' })
    pdf.text(formatDateOnly(quotation.updatedAt) ?? '—', tableRight, dateY, { align: 'right' })

    y = logoY + logoHeight + 3
  }

  // --- 1. Title band + 2. Value band, built on the 12 column edges (fix 1) ---
  const drawTitleBand = () => {
    const bandH = 8
    pdf.setFillColor(...TITLE_BG)
    pdf.rect(margin, y, tableWidth, bandH, 'F')
    setBorder()
    pdf.rect(margin, y, tableWidth, bandH)
    setFont(13, true)
    pdf.text('Cost & Profit', margin + tableWidth / 2, y + 5.5, { align: 'center' })
    y += bandH
  }

  // claude_prompt.txt ("value band, 'Cost' cell"): only the label changes
  // ("Cost" -> "Cost Inc. Transfer Fee & Import Tax"); the value keeps
  // showing the full cost (transfer fee + import tax included), unchanged.
  // All 6 labels are static text, so whether this one wraps is fixed, not
  // quotation-dependent -- measured once here (not assumed) with the real
  // embedded Sarabun font at the cell's own fixed width, same font size (7,
  // not bold) and column widths as before. It wraps to exactly 2 lines
  // ("Cost Inc. Transfer Fee & Import" / "Tax"), so the band must grow by
  // exactly one extra label line's height (lineHeightMm(7) ~= 3.21 mm) to
  // fit it -- see the report for the resulting y-position/page-break
  // impact on the lower section. Every other label stays a single line, so
  // their own rendering (and the band's height, had this label not grown)
  // is byte-for-byte unchanged: at growth 0 this loop's per-cell output is
  // identical to the prior single-line-only code.
  // Only the Cost label is new/long enough to need measuring -- the other
  // 5 labels keep their exact original single-call `pdf.text(c.label, ...)`
  // rendering below, untouched, so their output (and this band's height,
  // had the Cost label not grown) is byte-for-byte identical to before this
  // round. The Cost cell's own span is colEdges[6]..colEdges[8] (COLS[6]
  // 'unit' + COLS[7] 'sell'), the same fixed width used for every other
  // cell's i=3 span below.
  const COST_LABEL = 'Cost Inc. Transfer Fee & Import Tax'
  const VALUE_LABEL_SIZE = 7
  const costCellW = colEdges[8] - colEdges[6]
  setFont(VALUE_LABEL_SIZE, false)
  const costLabelLines = pdf.splitTextToSize(COST_LABEL, Math.max(costCellW - 2 * PAD_H, 2))
  const valueBandGrowth = costLabelLines.length > 1 ? (costLabelLines.length - 1) * lineHeightMm(VALUE_LABEL_SIZE) : 0
  const VALUE_BAND_H = 12 + valueBandGrowth

  const drawValueBand = () => {
    const cost = basis === 'quoted' ? quotation.twoTotals.costQuoted : quotation.twoTotals.costBank
    const profit = basis === 'quoted' ? quotation.twoTotals.profitQuoted : quotation.twoTotals.profitBank
    const cells: { label: string; value: string; fill?: [number, number, number] | null }[] = [
      { label: 'Quotation total', value: moneyThb(quotation.twoTotals.quotationTotal) },
      { label: 'Discount', value: quotation.discount ? `−${moneyThb(quotation.discount.amountIncVat)}` : '—' },
      { label: 'Parts net sales Exc. VAT', value: moneyThb(quotation.twoTotals.revenue) },
      { label: COST_LABEL, value: moneyThb(cost) },
      { label: 'Profit', value: moneyThb(profit), fill: profitFill(profit) },
      { label: 'Margin', value: marginStr(profit, quotation.twoTotals.revenue), fill: profitFill(profit) },
    ]
    const bandH = VALUE_BAND_H
    // Column edges each band cell spans; Cost keeps unit+sell, Profit spans Import Tax %..d10, Margin d15..d20
    const BAND_EDGE_COLS = [0, 2, 4, 6, 8, 11, COLS.length]
    for (let i = 0; i < 6; i++) {
      const x0 = colEdges[BAND_EDGE_COLS[i]]
      const x1 = colEdges[BAND_EDGE_COLS[i + 1]]
      const w = x1 - x0
      const c = cells[i]
      pdf.setFillColor(...(c.fill ?? VALUE_BG))
      pdf.rect(x0, y, w, bandH, 'F')
      setBorder()
      pdf.rect(x0, y, w, bandH)
      const cx = x0 + w / 2
      setFont(VALUE_LABEL_SIZE, false)
      if (i === 3) {
        costLabelLines.forEach((line: string, li: number) => {
          pdf.text(line, cx, y + 4.5 + li * lineHeightMm(VALUE_LABEL_SIZE), { align: 'center' })
        })
      } else {
        pdf.text(c.label, cx, y + 4.5, { align: 'center' })
      }
      setFont(9.5, true)
      pdf.text(c.value, cx, y + 9 + valueBandGrowth, { align: 'center' })
    }
    y += bandH
  }

  // --- 3. Main table ---
  type Cell = { col: number; text: string; align: 'left' | 'center' | 'right'; bold?: boolean; size?: number; noWrap?: boolean }

  const wrapCell = (text: string, w: number, fontSize: number, bold: boolean, noWrap?: boolean): string[] => {
    if (noWrap) return [text]
    setFont(fontSize, bold)
    return pdf.splitTextToSize(text, Math.max(w - 2 * PAD_H, 2))
  }

  const measureRow = (cells: Cell[], defaultSize: number): { lines: string[][]; rowH: number } => {
    const lines = cells.map((c) => wrapCell(c.text, COLS[c.col].w, c.size ?? defaultSize, !!c.bold, c.noWrap))
    const rowH = Math.max(
      ...cells.map((c, i) => Math.max(1, lines[i].length) * lineHeightMm(c.size ?? defaultSize) + 2 * PAD_V),
    )
    return { lines, rowH }
  }

  const drawTextBlock = (lines: string[], x: number, rowY: number, rowH: number, fontSize: number, align: 'left' | 'center' | 'right') => {
    const lh = lineHeightMm(fontSize)
    const blockH = lines.length * lh
    const top = rowY + rowH / 2 - blockH / 2
    lines.forEach((line, i) => {
      pdf.text(line, x, top + lh * (i + 0.5), { align, baseline: 'middle' })
    })
  }

  const drawRowCells = (cells: Cell[], lines: string[][], rowH: number, defaultSize: number, fromCol = 1) => {
    for (let i = fromCol; i < COLS.length; i++) {
      setBorder()
      pdf.rect(colX[i], y, COLS[i].w, rowH)
    }
    cells.forEach((c, i) => {
      if (c.col < fromCol) return
      setFont(c.size ?? defaultSize, !!c.bold)
      const w = COLS[c.col].w
      const x = c.align === 'left' ? colX[c.col] + PAD_H : c.align === 'right' ? colX[c.col] + w - PAD_H : colX[c.col] + w / 2
      drawTextBlock(lines[i], x, y, rowH, c.size ?? defaultSize, c.align)
    })
  }

  const HEADER_SIZE = 6.5
  const drawTableHeader = () => {
    const cells: Cell[] = COLS.map((c, i) => ({ col: i, text: headerLabels[c.key], align: 'center' as const }))
    const { lines, rowH } = measureRow(cells, HEADER_SIZE)
    for (let i = 0; i < COLS.length; i++) {
      const c = COLS[i]
      pdf.setFillColor(...(c.key === 'sell' ? MARKUP_HEADER_BG : HEADER_BG))
      pdf.rect(colX[i], y, c.w, rowH, 'F')
      setBorder()
      pdf.rect(colX[i], y, c.w, rowH)
    }
    cells.forEach((c, i) => {
      setFont(HEADER_SIZE, true)
      drawTextBlock(lines[i], colX[c.col] + COLS[c.col].w / 2, y, rowH, HEADER_SIZE, 'center')
    })
    y += rowH
  }

  let tablePageBroke = false
  const ensureSpace = (needed: number) => {
    if (y + needed > contentBottom) {
      pdf.addPage()
      tablePageBroke = true
      y = margin
      drawTableHeader()
    }
  }

  const ROW_SIZE = 6.5
  const DESC_SIZE = 6.3

  const drawPartRow = (row: Extract<PdfRow, { type: 'part' }>) => {
    const { line, group } = row
    const currency = group?.currency ?? null
    const totalCostThb = line.unitCostThb != null ? line.unitCostThb * line.qty : costForBasis(line, basis)
    const discountedCell = (d: number) =>
      line.unitPriceIncVat != null ? moneyThb(line.unitPriceIncVat * line.qty * (1 - d / 100)) : moneyThb(null)
    const cells: Cell[] = [
      { col: 1, text: line.name, align: 'left' },
      { col: 2, text: fcText(lineFcValue(line, currency), currency), align: 'right', noWrap: true },
      { col: 3, text: moneyThb(line.unitCostThb), align: 'right', noWrap: true },
      { col: 4, text: String(line.qty), align: 'center', noWrap: true },
      { col: 5, text: moneyThb(totalCostThb), align: 'right', noWrap: true },
      { col: 6, text: line.unit ?? '—', align: 'center', noWrap: true },
      { col: 7, text: line.unitPriceIncVat != null ? moneyThb(line.unitPriceIncVat * line.qty) : moneyThb(null), align: 'right', noWrap: true, },
      { col: 8, text: percentText(line.importTaxPercent), align: 'center', noWrap: true },
      { col: 9, text: line.importTaxAmount != null ? moneyThb(line.importTaxAmount) : '—', align: 'right', noWrap: true },
      { col: 10, text: discountedCell(10), align: 'right', noWrap: true },
      { col: 11, text: discountedCell(15), align: 'right', noWrap: true },
      { col: 12, text: discountedCell(20), align: 'right', noWrap: true },
    ]
    const { lines, rowH } = measureRow(cells, ROW_SIZE)
    ensureSpace(rowH)
    drawRowCells(cells, lines, rowH, ROW_SIZE)
    y += rowH
  }

  const drawDescriptionRow = (row: Extract<PdfRow, { type: 'description' }>) => {
    const cells: Cell[] = [{ col: 1, text: row.line.name, align: 'left', size: DESC_SIZE }]
    const { lines, rowH } = measureRow(cells, DESC_SIZE)
    ensureSpace(rowH)
    drawRowCells(cells, lines, rowH, DESC_SIZE)
    y += rowH
  }

  // claude_prompt.txt ("one heading row per supplier group"), Change 1:
  // left-aligned at the Part lists column's own left padding, spanning
  // from the Part lists column (colX[1]) to the last column (tableRight)
  // as ONE bordered rect (no column dividers inside the row), font 0.5 pt
  // larger than part rows' font (ROW_SIZE), bold, one line unless the text
  // is wider than the span -- then wrap and grow. No fill colour is
  // specified for this row, so none is added.
  const HEADING_SIZE = ROW_SIZE + 0.5
  const headingMinH = lineHeightMm(ROW_SIZE) + 2 * PAD_V
  const drawHeadingRow = (row: Extract<PdfRow, { type: 'heading' }>) => {
    const spanX = colX[1]
    const spanW = tableRight - spanX
    const lines = wrapCell(row.text, spanW, HEADING_SIZE, true)
    // "its height equal to a normal single-line part row ... wrap only if
    // the text is wider than the spanned width, and then grow the row":
    // the unwrapped case is pinned to headingMinH exactly (not the larger
    // font's own single-line height), growth only kicks in once wrapped.
    const rowH = lines.length > 1 ? Math.max(headingMinH, lines.length * lineHeightMm(HEADING_SIZE) + 2 * PAD_V) : headingMinH
    ensureSpace(rowH)
    setBorder()
    pdf.rect(spanX, y, spanW, rowH)
    setFont(HEADING_SIZE, true)
    drawTextBlock(lines, spanX + PAD_H, y, rowH, HEADING_SIZE, 'left')
    y += rowH
  }

  const drawShippingRow = (row: Extract<PdfRow, { type: 'shipping' }>) => {
    const { line, group } = row
    const costWithFee = costForBasis(line, basis)
    const cost = costWithFee != null ? costWithFee - (group.transferFee ?? 0) : null
    const currency = group.currency
    const fcValue = currency && currency !== 'THB' && line.unitCostFc != null ? line.unitCostFc : cost
    const charged = moneyThb(line.unitPriceIncVat)
    const cells: Cell[] = [
      { col: 1, text: line.name, align: 'left' },
      { col: 2, text: fcText(fcValue, currency), align: 'right', noWrap: true },
      { col: 3, text: moneyThb(cost), align: 'right', noWrap: true },
      { col: 4, text: '1', align: 'center', noWrap: true },
      { col: 5, text: moneyThb(cost), align: 'right', noWrap: true },
      { col: 6, text: 'LOT', align: 'center', noWrap: true },
      { col: 7, text: charged, align: 'right', noWrap: true },
      { col: 8, text: ' - ', align: 'center', noWrap: true },
      { col: 9, text: ' - ', align: 'right', noWrap: true },
      { col: 10, text: charged, align: 'right', noWrap: true },
      { col: 11, text: charged, align: 'right', noWrap: true },
      { col: 12, text: charged, align: 'right', noWrap: true },
    ]
    const { lines, rowH } = measureRow(cells, ROW_SIZE)
    ensureSpace(rowH)
    // claude_prompt.txt, fix 5: "Shipping rows: #F7F9FB (no green)".
    pdf.setFillColor(...SHIPPING_BG)
    pdf.rect(colX[1], y, tableRight - colX[1], rowH, 'F')
    drawRowCells(cells, lines, rowH, ROW_SIZE)
    y += rowH
  }

  // claude_prompt.txt (this round, "Total row = VAT-inclusive sum of the
  // rows above"): columns 7/9/10/11 are the sum of what the part/shipping
  // rows above actually print in that column -- not `discountScenarios[].revenue`
  // any more. Each row's own contribution is rounded to 2 decimals first
  // (matching what that row's cell prints), then the rounded contributions
  // are summed and the sum is rounded again defensively. Rounding per row
  // first is what guarantees the Total always equals the sum of the printed
  // row amounts; summing the unrounded values and rounding only once at the
  // end can disagree by a cent when individual rows round in different
  // directions. Description rows print nothing in these columns and are
  // skipped. If no contributing row has a value for a column, there is
  // nothing to sum and the existing em-dash rendering is kept.
  type DiscountKey = 'sell' | 'd10' | 'd15' | 'd20'
  const DISCOUNT_FACTORS: Record<DiscountKey, number> = { sell: 1, d10: 0.9, d15: 0.85, d20: 0.8 }
  const roundMoney2 = (n: number) => Math.round(n * 100) / 100

  const rowContribution = (row: PdfRow, key: DiscountKey): number | null => {
    if (row.type === 'part') {
      if (row.line.unitPriceIncVat == null) return null
      return roundMoney2(row.line.unitPriceIncVat * row.line.qty * DISCOUNT_FACTORS[key])
    }
    if (row.type === 'shipping') {
      // Shipping rows print the same charged, undiscounted amount in every
      // one of these columns -- see drawShippingRow's `charged` cells.
      return row.line.unitPriceIncVat != null ? roundMoney2(row.line.unitPriceIncVat) : null
    }
    return null // description rows contribute nothing
  }

  const sumColumn = (rows: PdfRow[], key: DiscountKey): number | null => {
    const values = rows.map((r) => rowContribution(r, key)).filter((v): v is number => v != null)
    if (values.length === 0) return null
    return roundMoney2(values.reduce((a, b) => a + b, 0))
  }

  // claude_prompt.txt ("Total Cost Price THB column, Total row"): the Total
  // row's own `costThbTotal` cell (col 5) must show only the sum of what the
  // rows above it actually print in that same column -- NOT
  // `quotation.twoTotals.cost*`, which also folds in the transfer fee and
  // import tax (neither of which has its own printed row in this column:
  // import-tax lines are skipped entirely by collectRows, and a shipping
  // row's own col-5 value already has the transfer fee subtracted out --
  // see drawShippingRow's `cost`). Mirrors rowContribution/sumColumn's own
  // per-row-then-sum rounding for exactly the same reason: so the Total
  // always equals the sum of the printed row amounts.
  const costThbContribution = (row: PdfRow): number | null => {
    if (row.type === 'part') {
      const { line } = row
      const v = line.unitCostThb != null ? line.unitCostThb * line.qty : costForBasis(line, basis)
      return v != null ? roundMoney2(v) : null
    }
    if (row.type === 'shipping') {
      const { line, group } = row
      const costWithFee = costForBasis(line, basis)
      const cost = costWithFee != null ? costWithFee - (group.transferFee ?? 0) : null
      return cost != null ? roundMoney2(cost) : null
    }
    return null
  }
  const sumCostThbColumn = (rows: PdfRow[]): number | null => {
    const values = rows.map(costThbContribution).filter((v): v is number => v != null)
    if (values.length === 0) return null
    return roundMoney2(values.reduce((a, b) => a + b, 0))
  }

  const drawTotalRow = (quotation: CostProfitQuotation, rows: PdfRow[]) => {
    const partRows = rows.filter((r): r is Extract<PdfRow, { type: 'part' }> => r.type === 'part')
    const fcSum = singleCurrency != null
      ? partRows
        .filter((r) => (r.group?.currency ?? null) === singleCurrency)
        .reduce((s, r) => s + (lineFcValue(r.line, singleCurrency) ?? 0) * r.line.qty, 0)
      : null

    const cells: Cell[] = [
      { col: 1, text: 'Total Inc. VAT', align: 'left', bold: true },
      { col: 2, text: fcText(fcSum, singleCurrency), align: 'right', bold: true, noWrap: true },
      { col: 3, text: '', align: 'right', bold: true, noWrap: true },
      { col: 5, text: moneyThb(sumCostThbColumn(rows)), align: 'right', bold: true, noWrap: true },
      { col: 7, text: moneyThb(sumColumn(rows, 'sell')), align: 'right', bold: true, noWrap: true },
      { col: 9, text: moneyThb(quotation.totals.passThroughImportTax), align: 'right', bold: true, noWrap: true },
      { col: 10, text: moneyThb(sumColumn(rows, 'd10')), align: 'right', bold: true, noWrap: true },
      { col: 11, text: moneyThb(sumColumn(rows, 'd15')), align: 'right', bold: true, noWrap: true },
      { col: 12, text: moneyThb(sumColumn(rows, 'd20')), align: 'right', bold: true, noWrap: true },
    ]
    const { lines, rowH } = measureRow(cells, ROW_SIZE)
    ensureSpace(rowH)
    // claude_prompt.txt, fix 5: "Total row ... #E9EEF5, bold".
    pdf.setFillColor(...LABEL_BG)
    pdf.rect(colX[1], y, tableRight - colX[1], rowH, 'F')
    drawRowCells(cells, lines, rowH, ROW_SIZE)
    y += rowH
  }

  // claude_prompt.txt ("rebuild the lower section"), Change 2, step 1:
  // one table, one row per external group (today's single-row-with-em-
  // dashes fallback kept when there is none), instead of the old block
  // repeated once per group. Values reuse today's exact per-group
  // formulas (see Report for the mapping), just read once per group
  // instead of pushed into a label/value list.
  const GROUP_FONT = 6.8
  const GROUP_HEADER_MIN_H = 5.5
  const GROUP_DATA_MIN_H = 4.6

  const measureGroupRow = (texts: string[], bolds: boolean[], minRowH: number): { lines: string[][]; rowH: number } => {
    const lines = texts.map((t, i) => wrapCell(t, GROUP_COLS[i].w, GROUP_FONT, bolds[i]))
    const rowH = Math.max(minRowH, ...lines.map((l) => Math.max(1, l.length) * lineHeightMm(GROUP_FONT) + 2 * PAD_V))
    return { lines, rowH }
  }

  const drawGroupHeaderRow = (rowY: number, rowH: number, lines: string[][]) => {
    GROUP_COLS.forEach((c, i) => {
      pdf.setFillColor(...LABEL_BG)
      pdf.rect(groupColX[i], rowY, c.w, rowH, 'F')
      setBorder()
      pdf.rect(groupColX[i], rowY, c.w, rowH)
    })
    lines.forEach((cellLines, i) => {
      setFont(GROUP_FONT, true)
      drawTextBlock(cellLines, groupColX[i] + GROUP_COLS[i].w / 2, rowY, rowH, GROUP_FONT, 'center')
    })
  }

  // claude_prompt.txt, step 1: "label bold style for the header and first
  // column as today's label cells" -- the first column (Supplier) is
  // bold + LABEL_BG in every row, same as the header; the other 6 columns
  // use the plain/value style (regular weight, no fill), same as today's
  // value cells.
  const drawGroupDataRow = (rowY: number, rowH: number, lines: string[][]) => {
    GROUP_COLS.forEach((c, i) => {
      if (i === 0) {
        pdf.setFillColor(...LABEL_BG)
        pdf.rect(groupColX[i], rowY, c.w, rowH, 'F')
      }
      setBorder()
      pdf.rect(groupColX[i], rowY, c.w, rowH)
    })
    lines.forEach((cellLines, i) => {
      const bold = i === 0
      const align = i === 0 ? 'left' : 'right'
      setFont(GROUP_FONT, bold)
      const x = align === 'left' ? groupColX[i] + PAD_H : groupColX[i] + GROUP_COLS[i].w - PAD_H
      drawTextBlock(cellLines, x, rowY, rowH, GROUP_FONT, align)
    })
  }

  const groupValues = (g: CostProfitGroup | null): string[] => {
    const isForeign = g != null && !!g.currency && g.currency !== 'THB'
    const isThbGroup = g != null && g.currency === 'THB'
    const cur = g?.currency ?? null
    const dateText = g ? formatDateOnly(g.exchangeRateDate) : null
    const groupMarkup = g?.lines.find((l) => (l.kind === 'part' || l.kind === 'stock') && l.markupPercent != null)?.markupPercent

    return [
      g?.sourceName ?? '—',
      isForeign && g?.exchangeRate != null ? `${cur}THB ( ${cur} : ฿${g.exchangeRate})` : '—',
      // claude_prompt.txt, Change 2, step 2: a THB group's SCB cell shows
      // exactly "1" (this is what previously produced the "THBTHB" text:
      // `${cur}THB (...)` with cur === 'THB'). A foreign group's cell is
      // unchanged.
      isThbGroup
        ? '1'
        : (isForeign && g?.actualExchangeRate != null ? `${cur}THB (${cur}:฿${g.actualExchangeRate})` : '—'),
      isThbGroup ? 'THB - no exchange rate date' : (dateText ?? '—'),
      // claude_prompt.txt, Change 2, step 2: a THB group's Trans Fee cell
      // shows the existing money format of zero when the stored fee is
      // null (today's formula already renders a non-null fee this way).
      // A foreign group's cell is unchanged.
      isThbGroup ? `${money(g.transferFee ?? 0)} THB` : (g?.transferFee != null ? `${money(g.transferFee)} THB` : '—'),
      groupMarkup != null ? `${groupMarkup}%` : '—',
      '',
    ]
  }

  // --- 4. Group table + summary table ---
  const drawInfoAndSummary = (quotation: CostProfitQuotation) => {
    const externalGroups = quotation.groups.filter((g) => g.kind === 'external')
    const groupsForInfo: (CostProfitGroup | null)[] = externalGroups.length ? externalGroups : [null]

    const headerTexts = GROUP_COLS.map((c) => c.label)
    const { lines: headerLines, rowH: headerRowH } = measureGroupRow(headerTexts, GROUP_COLS.map(() => true), GROUP_HEADER_MIN_H)
    const dataRowDefs = groupsForInfo.map((g) => measureGroupRow(groupValues(g), GROUP_COLS.map((_c, i) => i === 0), GROUP_DATA_MIN_H))

    const sumX = margin + 130
    const sumW = tableRight - sumX // claude_prompt.txt, fix 1: summary table's right edge = main table's right edge.
    const headH = 5.5
    const summaryRowHNatural = 5.5
    const summaryNaturalH = headH + 4 * summaryRowHNatural

    // claude_prompt.txt, Change 2, step 4: if the whole lower section
    // (the summary table's own 27.5 mm plus the group table's header and
    // first row) does not fit on the current page, start the whole
    // section on a new page -- the same "add a page and continue from
    // the margin" behaviour `ensureSpace` already uses for the main
    // table, which does NOT repeat the logo/title header (only the main
    // table's own column header does that, and this section is drawn
    // after the main table, not before it).
    let boxTop = y + 3
    const wholeSectionNeeded = headerRowH + dataRowDefs[0].rowH + summaryNaturalH
    if (boxTop + wholeSectionNeeded > contentBottom) {
      pdf.addPage()
      boxTop = margin
    }

    // Right: summary table.
    const sCols = [
      { label: '', w: sumW * 0.22 },
      { label: 'Parts total', w: sumW * 0.2 },
      { label: 'Cost', w: sumW * 0.16 },
      { label: 'Parts net sales Exc. VAT', w: sumW * 0.16 },
      { label: 'Profit', w: sumW * 0.16 },
      { label: 'Margin (%)', w: sumW * 0.1 },
    ]
    let sx = sumX
    const sColX: number[] = []
    for (const c of sCols) { sColX.push(sx); sx += c.w }

    // claude_prompt.txt (this round, "Relabel Net sales"): "Parts net sales
    // Exc. VAT" (24.86 mm at 6.5 pt bold, measured) does not fit on one line
    // in this 23.52 mm header cell (sumW * 0.16) the way the old "Net sales"
    // did, so wrap it onto two centered lines at line-height factor 1 (2 x
    // 6.5pt * factor 1 = 4.586 mm, inside the unchanged 5.5 mm header row);
    // every other header label still fits on one line and is unaffected.
    const HEADER_LINE_FACTOR_1_MM = 6.5 * PT_TO_MM
    const drawSummaryHeaderLabel = (label: string, cx: number, rowY: number, rowH: number, w: number) => {
      const headerLines: string[] = pdf.splitTextToSize(label, w)
      if (headerLines.length <= 1) {
        pdf.text(label, cx, rowY + rowH / 2, { align: 'center', baseline: 'middle' })
        return
      }
      const blockH = headerLines.length * HEADER_LINE_FACTOR_1_MM
      const top = rowY + rowH / 2 - blockH / 2
      headerLines.forEach((line, i) => {
        pdf.text(line, cx, top + HEADER_LINE_FACTOR_1_MM * (i + 0.5), { align: 'center', baseline: 'middle' })
      })
    }

    let sy = boxTop
    pdf.setFillColor(...HEADER_BG)
    pdf.rect(sumX, sy, sumW, headH, 'F')
    setFont(6.5, true)
    sCols.forEach((c, i) => {
      setBorder()
      pdf.rect(sColX[i], sy, c.w, headH)
      if (!c.label) return
      // Only this one label needs the wrap path; every other header cell
      // keeps its exact original single-line draw call, unchanged.
      if (c.label === 'Parts net sales Exc. VAT') {
        drawSummaryHeaderLabel(c.label, sColX[i] + c.w / 2, sy, headH, c.w)
      } else {
        pdf.text(c.label, sColX[i] + c.w / 2, sy + headH / 2, { align: 'center', baseline: 'middle' })
      }
    })
    sy += headH

    const rowDefs: { label: string; d: number }[] = [
      { label: 'Cost & Profit', d: 0 },
      { label: 'With Discount 10%', d: 10 },
      { label: 'With Discount 15%', d: 15 },
      { label: 'With Discount 20%', d: 20 },
    ]
    const actualDiscount = quotation.discountPercent != null ? Math.round(quotation.discountPercent) : 0
    for (const rd of rowDefs) {
      const s = quotation.discountScenarios.find((sc) => sc.discountPercent === rd.d)
      const cost = s ? (basis === 'quoted' ? s.costQuoted : s.costBank) : null
      const profit = s ? (basis === 'quoted' ? s.profitQuoted : s.profitBank) : null
      const revenue = s?.revenue ?? null
      const isHighlighted = rd.d === actualDiscount
      const isLoss = profit != null && profit < 0

      if (isHighlighted) {
        pdf.setFillColor(...DISCOUNT_HIGHLIGHT_BG)
        pdf.rect(sColX[0], sy, sumW, summaryRowHNatural, 'F')
      } else {
        pdf.setFillColor(...LABEL_BG)
        pdf.rect(sColX[0], sy, sCols[0].w, summaryRowHNatural, 'F')
      }

      sCols.forEach((c, i) => {
        setBorder()
        pdf.rect(sColX[i], sy, c.w, summaryRowHNatural)
      })

      const plainColor = isHighlighted ? DISCOUNT_HIGHLIGHT_TEXT : BLACK
      const profitColor = isHighlighted
        ? (isLoss ? DISCOUNT_HIGHLIGHT_LOSS_TEXT : DISCOUNT_HIGHLIGHT_PROFIT_TEXT)
        : (isLoss ? DISCOUNT_LOSS_TEXT : DISCOUNT_PROFIT_TEXT)

      setFont(6.3, true)
      pdf.setTextColor(...plainColor)
      pdf.text(rd.label, sColX[0] + sCols[0].w / 2, sy + summaryRowHNatural / 2, { align: 'center', baseline: 'middle' })
      setFont(6.3, isHighlighted)
      pdf.setTextColor(...plainColor)
      pdf.text(moneyThb(s?.quotationTotal ?? null), sColX[1] + sCols[1].w - 1, sy + summaryRowHNatural / 2, { align: 'right', baseline: 'middle' })
      pdf.text(moneyThb(cost), sColX[2] + sCols[2].w - 1, sy + summaryRowHNatural / 2, { align: 'right', baseline: 'middle' })
      pdf.text(moneyThb(revenue), sColX[3] + sCols[3].w - 1, sy + summaryRowHNatural / 2, { align: 'right', baseline: 'middle' })
      setFont(6.3, true)
      pdf.setTextColor(...(profit == null ? plainColor : profitColor))
      pdf.text(moneyThb(profit), sColX[4] + sCols[4].w - 1, sy + summaryRowHNatural / 2, { align: 'right', baseline: 'middle' })
      pdf.text(marginStr(profit, revenue), sColX[5] + sCols[5].w / 2, sy + summaryRowHNatural / 2, { align: 'center', baseline: 'middle' })
      sy += summaryRowHNatural
    }
    const summaryBottom = sy

    // claude_prompt.txt, Change 2, step 1: the group table itself, drawn
    // after the summary table (both start at boxTop; the summary table's
    // own fixed 27.5 mm height is already guaranteed to fit by the
    // whole-section check above, so it never needs its own page break).
    let gy = boxTop
    drawGroupHeaderRow(gy, headerRowH, headerLines)
    gy += headerRowH

    // claude_prompt.txt, Change 2, step 4: if the group table is taller
    // than the remaining space, continue its rows on a new page with its
    // header row repeated -- same "add a page, continue from the margin"
    // behaviour as the whole-section check above (no logo/title repeat).
    let groupTablePageBroke = false
    groupsForInfo.forEach((_g, idx) => {
      const { lines, rowH } = dataRowDefs[idx]
      if (gy + rowH > contentBottom) {
        pdf.addPage()
        groupTablePageBroke = true
        gy = margin
        drawGroupHeaderRow(gy, headerRowH, headerLines)
        gy += headerRowH
      }
      drawGroupDataRow(gy, rowH, lines)
      gy += rowH
    })
    const groupBottom = gy

    // If the group table continued onto a later page than the summary
    // table, the summary table's own bottom is on a page already behind
    // us and no longer relevant to where the next content should start.
    y = (groupTablePageBroke ? groupBottom : Math.max(groupBottom, summaryBottom)) + 2
  }

  drawTopHeader()
  drawTitleBand()
  drawTableHeader()
  const qnumSpanTop = y

  const rows = collectRows(quotation)
  for (const row of rows) {
    if (row.type === 'heading') drawHeadingRow(row)
    else if (row.type === 'part') drawPartRow(row)
    else if (row.type === 'description') drawDescriptionRow(row)
    else drawShippingRow(row)
  }
  drawTotalRow(quotation, rows)

  if (!tablePageBroke) {
    setBorder()
    pdf.rect(colX[0], qnumSpanTop, COLS[0].w, y - qnumSpanTop)
    setFont(7, true)
    const qLines = pdf.splitTextToSize(quotation.number, COLS[0].w - 2)
    const descLines = quotation.description ? pdf.splitTextToSize(quotation.description, COLS[0].w - 2) : []
    setFont(6.3, false)
    const descBlock = descLines.length ? [...qLines, ...descLines] : qLines
    const blockH = descBlock.length * 3
    const startY = qnumSpanTop + (y - qnumSpanTop) / 2 - blockH / 2 + 2.2
    setFont(7, true)
    pdf.text(qLines, colX[0] + COLS[0].w / 2, startY, { align: 'center', lineHeightFactor: 1.2 })
    if (descLines.length) {
      setFont(6, false)
      pdf.text(descLines, colX[0] + COLS[0].w / 2, startY + qLines.length * 3 + 1, { align: 'center', lineHeightFactor: 1.15 })
    }
  }

  y += 3
  ensureSpace(VALUE_BAND_H + 3 + 45)
  drawValueBand()
  y += 3
  drawInfoAndSummary(quotation)

  return pdf
}

export async function generateCostProfitPDF(quotation: CostProfitQuotation, basis: Basis): Promise<void> {
  const activeCompanies = await api.listCompanies()
  buildCostProfitPDFDoc(quotation, basis, undefined, activeCompanies).save(`Cost & Profit - ${quotation.number}.pdf`)
}
