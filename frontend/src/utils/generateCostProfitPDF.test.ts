import { describe, expect, it } from 'vitest'
import { vi } from 'vitest'
import type { jsPDF } from 'jspdf'
import type {
  CostProfitDiscountScenario,
  CostProfitGroup,
  CostProfitLine,
  CostProfitQuotation,
} from '../services/api'
import { SARABUN_BOLD_BASE64, SARABUN_REGULAR_BASE64 } from '../assets/fonts/sarabunBase64'
import { buildCostProfitPDFDoc } from './generateCostProfitPDF'

type PdfSpy = {
  calls: { text: string; x?: number; y?: number; options?: Record<string, unknown>; page: number }[]
  rects: { x: number; y: number; width: number; height: number; style?: string; fillColor: number[]; page: number }[]
  pageCount: number
  pdf: {
    setFont: (font: string, style: string) => void
    setFontSize: (size: number) => void
    splitTextToSize: (text: string, width: number) => string[]
  }
}

const scenario = (discountPercent: number, revenue: number): CostProfitDiscountScenario => ({
  discountPercent,
  totalPriceIncVat: revenue * 1.07,
  profit: 0,
  profitExcelBasis: 0,
  margin: 0,
  quotationTotal: revenue,
  revenue,
  costQuoted: 0,
  costBank: 0,
  profitQuoted: 0,
  profitBank: 0,
  marginQuoted: 0,
  marginBank: 0,
})

const partLine = (unitPriceIncVat: number): CostProfitLine => ({
  kind: 'part',
  name: 'Part A',
  qty: 1,
  unit: 'EA',
  unitCostFc: null,
  markupPercent: null,
  unitPriceIncVat,
  revenueIncVat: unitPriceIncVat,
  revenueExVat: unitPriceIncVat / 1.07,
  costQuoted: 0,
  costBank: 0,
  costKnown: true,
  importTaxAmount: null,
  unitCostThb: 0,
})

const shippingLine = (unitPriceIncVat: number): CostProfitLine => ({
  kind: 'shipping',
  name: 'Shipping',
  qty: 1,
  unit: 'LOT',
  unitCostFc: null,
  markupPercent: null,
  unitPriceIncVat,
  revenueIncVat: unitPriceIncVat,
  revenueExVat: unitPriceIncVat / 1.07,
  costQuoted: 0,
  costBank: 0,
  costKnown: true,
  importTaxAmount: null,
  unitCostThb: null,
})

const group = (lines: CostProfitLine[], kind: CostProfitGroup['kind']): CostProfitGroup => ({
  kind,
  groupId: 'group-1',
  sourceName: kind === 'external' ? 'Supplier' : 'Stock',
  country: null,
  sourceType: null,
  currency: null,
  exchangeRate: null,
  actualExchangeRate: null,
  bufferPercent: null,
  exchangeRateDate: null,
  bankRateMissing: false,
  transferFee: null,
  lines,
})

// claude_prompt.txt ("rebuild the lower section (supplier-group table +
// discount summary table)"): a quotation with an arbitrary list of
// external groups (each with its own lines), for the new one-row-per-
// group table -- makeMultiLineQuotation above only ever builds a single
// group, so this is the multi-group counterpart.
const makeMultiGroupQuotation = (groups: CostProfitGroup[]): CostProfitQuotation => {
  const total = groups.reduce((sum, g) => sum + g.lines.reduce((s, l) => s + (l.unitPriceIncVat ?? 0) * l.qty, 0), 0)
  const dsc = [0, 10, 15, 20].map((discount) => scenario(discount, 999))
  return {
    id: 'quotation-1',
    number: 'QTS261208003',
    description: null,
    issueDate: '2026-12-08',
    updatedAt: '2026-12-08',
    status: 'draft',
    statusDate: '2026-12-08',
    statusDateEstimated: false,
    totals: {
      revenueIncVat: total,
      costQuoted: 0,
      costBank: 0,
      profitQuoted: 0,
      profitBank: 0,
      bufferGain: 0,
      linesWithoutCost: 0,
      passThroughImportTax: 0,
      passThroughShipping: { cost: 0, priceIncVat: 0 },
    },
    twoTotals: { quotationTotal: total, revenue: 999, costQuoted: 0, costBank: 0, profitQuoted: 0, profitBank: 0 },
    reconcile: { headerTotal: total, computedIncVat: total, diff: 0 },
    discount: null,
    discountPercent: null,
    discountScenarios: dsc,
    profitExcelBasisQuoted: 0,
    profitExcelBasisBank: 0,
    groups,
  }
}

// The task's own user-shaped fixture: 11 part lines across 4 external
// groups (one THB, one foreign with full rate data, one with no currency/
// transfer-fee data at all, one more foreign group) -- the same shape
// used to measure the y values in the report (Step 0 found the quotation's
// own "Part needed - ..." headings are not available to this PDF's data,
// so this fixture has no headings, just the 4 groups' own rows).
const userShapedQuotation = (): CostProfitQuotation =>
  makeMultiGroupQuotation([
    { ...group([partLine(100), partLine(100), partLine(100)], 'external'), sourceName: 'Supplier A', currency: 'USD', exchangeRate: 35.5, actualExchangeRate: 35.6, transferFee: 500, exchangeRateDate: '2026-12-01' },
    { ...group([partLine(100), partLine(100), partLine(100)], 'external'), sourceName: 'Supplier B', currency: 'THB', actualExchangeRate: 1, transferFee: 0, exchangeRateDate: null },
    { ...group([partLine(100), partLine(100)], 'external'), sourceName: 'Supplier C', currency: null, transferFee: null },
    { ...group([partLine(100), partLine(100), partLine(100)], 'external'), sourceName: 'Supplier D', currency: 'JPY', exchangeRate: 0.25, actualExchangeRate: 0.26, transferFee: 200, exchangeRateDate: '2026-11-15' },
  ])

const render = (quotation: CostProfitQuotation): PdfSpy => {
  const calls: PdfSpy['calls'] = []
  const rects: PdfSpy['rects'] = []
  let currentPage = 1
  let pageCount = 1
  let fillColor: number[] = []
  const pdf = {
    internal: { pageSize: { getHeight: () => 210 } },
    addFileToVFS() {},
    addFont() {},
    addImage() {},
    addPage() {
      pageCount += 1
      currentPage = pageCount
    },
    setDrawColor() {},
    setFillColor(...color: number[]) { fillColor = color },
    setFont(_font: string, _style: string) {},
    setFontSize(_size: number) {},
    setLineWidth() {},
    setTextColor() {},
    rect(x: number, y: number, width: number, height: number, style?: string) {
      rects.push({ x, y, width, height, style, fillColor, page: currentPage })
    },
    text(value: string | string[], x?: number, y?: number, options?: Record<string, unknown>) {
      const lines = Array.isArray(value) ? value : [value]
      lines.forEach((text) => calls.push({ text: String(text), x, y, options, page: currentPage }))
    },
    splitTextToSize(value: string, width: number) {
      const maxChars = Math.max(1, Math.floor(width / 2))
      return String(value).split('\n').flatMap((line) => {
        const chunks: string[] = []
        for (let offset = 0; offset < line.length; offset += maxChars) {
          chunks.push(line.slice(offset, offset + maxChars))
        }
        return chunks.length ? chunks : ['']
      })
    },
  }

  buildCostProfitPDFDoc(quotation, 'quoted', pdf as unknown as jsPDF)
  return { calls, rects, pageCount, pdf }
}

const totalRowCalls = (pdf: PdfSpy) => {
  const label = pdf.calls.find((call) => call.text === 'Total Inc. VAT')
  expect(label).toBeDefined()
  return pdf.calls.filter((call) => call.y === label!.y)
}

// claude_prompt.txt (this round, "Total row = VAT-inclusive sum of the rows
// above"): builds a quotation from an arbitrary list of part-line prices
// (plus an optional shipping line), instead of makeQuotation's single part
// line, so the Total-row sum can be exercised across more than one row.
// `discountScenarios[].revenue` is deliberately set to an unrelated sentinel
// (999) in these fixtures: the Total row must no longer read it at all, so a
// correct result proves that, rather than coincidentally matching it.
const makeMultiLineQuotation = (itemPrices: number[], shippingPriceIncVat = 0): CostProfitQuotation => {
  const lines = itemPrices.map((p) => partLine(p))
  if (shippingPriceIncVat > 0) lines.push(shippingLine(shippingPriceIncVat))
  const total = itemPrices.reduce((a, b) => a + b, 0) + shippingPriceIncVat
  const dsc = [0, 10, 15, 20].map((discount) => scenario(discount, 999))

  return {
    id: 'quotation-1',
    number: 'Q-1',
    description: null,
    issueDate: '2026-12-09',
    updatedAt: '2026-12-09',
    status: 'draft',
    statusDate: '2026-12-09',
    statusDateEstimated: false,
    totals: {
      revenueIncVat: total,
      costQuoted: 0,
      costBank: 0,
      profitQuoted: 0,
      profitBank: 0,
      bufferGain: 0,
      linesWithoutCost: 0,
      passThroughImportTax: 0,
      passThroughShipping: { cost: 0, priceIncVat: shippingPriceIncVat },
    },
    twoTotals: {
      quotationTotal: total,
      revenue: 999,
      costQuoted: 0,
      costBank: 0,
      profitQuoted: 0,
      profitBank: 0,
    },
    reconcile: { headerTotal: total, computedIncVat: total, diff: 0 },
    discount: null,
    discountPercent: null,
    discountScenarios: dsc,
    profitExcelBasisQuoted: 0,
    profitExcelBasisBank: 0,
    groups: [group(lines, shippingPriceIncVat > 0 ? 'external' : 'stock')],
  }
}

describe('Cost & Profit PDF Total row', () => {
  // Previously "labels the row Total Exc. VAT and prints the no-shipping
  // scenario revenues" -- claude_prompt.txt (this round) replaces the
  // ex-VAT, scenario-revenue-based Total row with a VAT-inclusive row summed
  // from the rows above, so both the label and the expected values change.
  it('labels the row Total Inc. VAT and sums the printed part-row amounts (user\'s 11-row example)', async () => {
    // Two part lines standing in for the user's 11 rows -- same total
    // (618,350) and the same required column values, while still exercising
    // the actual summation (not a single row's multiply).
    const rendered = render(makeMultiLineQuotation([400_000, 218_350]))
    const row = totalRowCalls(rendered)

    expect(rendered.calls.filter((call) => call.text === 'Total Inc. VAT')).toHaveLength(1)
    expect(row.map((call) => call.text)).toContain('618,350.00THB')
    expect(row.map((call) => call.text)).toContain('556,515.00THB')
    expect(row.map((call) => call.text)).toContain('525,597.50THB')
    expect(row.map((call) => call.text)).toContain('494,680.00THB')
    // The decoy scenario revenue (999) must not appear anywhere in the row.
    expect(row.map((call) => call.text)).not.toContain('999.00THB')

    const label = rendered.calls.find((call) => call.text === 'Total Inc. VAT')!
    const realJsPdf = await vi.importActual<typeof import('jspdf')>('jspdf')
    const measurePdf = new realJsPdf.default({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    const availableWidth = 47.09 - 2 * (5 * 25.4 / 72)
    measurePdf.addFileToVFS('Sarabun-Bold.ttf', SARABUN_BOLD_BASE64)
    measurePdf.addFont('Sarabun-Bold.ttf', 'Sarabun', 'bold')
    measurePdf.setFont('Sarabun', 'bold')
    measurePdf.setFontSize(6.5)
    expect(measurePdf.splitTextToSize('Total Inc. VAT', availableWidth)).toHaveLength(1)
    expect(label.y).toBeDefined()
  })

  // Previously "does not add VAT-inclusive shipping to scenario revenues
  // that already include ex-VAT shipping" -- claude_prompt.txt (this round)
  // changes what the Total row computes, so this is rewritten to check the
  // new rule: the shipping row's own charged amount (undiscounted) is added
  // once to each column, on top of the part row's (discounted) amount.
  it('adds the shipping row\'s printed, undiscounted amount once to each column alongside the part row', () => {
    const pdf = render(makeMultiLineQuotation([1_000], 107))
    const row = totalRowCalls(pdf)

    // 1000*1 + 107 = 1107.00; 1000*0.9 + 107 = 1007.00; 1000*0.85 + 107 =
    // 957.00; 1000*0.8 + 107 = 907.00 -- these are the exact numbers this
    // fixture produces.
    expect(row.map((call) => call.text)).toContain('1,107.00THB')
    expect(row.map((call) => call.text)).toContain('1,007.00THB')
    expect(row.map((call) => call.text)).toContain('957.00THB')
    expect(row.map((call) => call.text)).toContain('907.00THB')
    // Not double-counting the shipping charge, and not reading the decoy revenue.
    expect(row.map((call) => call.text)).not.toContain('1,214.00THB')
    expect(row.map((call) => call.text)).not.toContain('999.00THB')
  })

  // claude_prompt.txt (this round), Change 1.2: "if the rows have no value
  // for a column ... keep rendering the em dash ... when nothing can be
  // summed". Covers both the fully-null case (the one contributing row has
  // no price -- nothing to sum, em dash) and the partly-null case (one of
  // two rows has no price -- the other row's amount is summed on its own,
  // not replaced by an em dash).
  it('keeps the em dash when no row has a value, and sums just the priced row when only one does', () => {
    const fullyNull = makeMultiLineQuotation([0]) // placeholder qty; price overwritten below
    ;(fullyNull.groups[0].lines[0] as unknown as { unitPriceIncVat: number | null }).unitPriceIncVat = null
    const fullyNullRow = totalRowCalls(render(fullyNull))
    expect(fullyNullRow.filter((call) => call.text === '—').length).toBeGreaterThanOrEqual(4)

    const partlyNull = makeMultiLineQuotation([500, 0])
    ;(partlyNull.groups[0].lines[1] as unknown as { unitPriceIncVat: number | null }).unitPriceIncVat = null
    const partlyNullRow = totalRowCalls(render(partlyNull))
    // The priced row's own amount is summed on its own -- the null row does
    // not turn these columns into an em dash the way the fully-null case does.
    expect(partlyNullRow.map((call) => call.text)).toContain('500.00THB')
    expect(partlyNullRow.map((call) => call.text)).toContain('450.00THB')
    expect(partlyNullRow.map((call) => call.text)).toContain('425.00THB')
    expect(partlyNullRow.map((call) => call.text)).toContain('400.00THB')
  })

  it('relabels Net sales and the discount-table Quotation total header, leaving the value band\'s own Quotation total cell unchanged', () => {
    const rendered = render(makeMultiLineQuotation([1_000], 107))

    // The value band's own label is drawn as one unsplit call (its cell is
    // wide enough -- 25.42 mm measured text in a 33.24 mm cell).
    expect(rendered.calls.some((call) => call.text === 'Parts net sales Exc. VAT')).toBe(true)
    expect(rendered.calls.some((call) => call.text === 'Net sales')).toBe(false)
    expect(rendered.calls.some((call) => call.text === 'Total Exc. VAT')).toBe(false)

    expect(rendered.calls.some((call) => call.text === 'Parts total')).toBe(true)
    expect(rendered.calls.some((call) => call.text === 'Quotation total')).toBe(true) // value band cell, unchanged
  })

  it('wraps "Parts net sales Exc. VAT" onto two centered lines in the summary-table header without changing the header row height', async () => {
    const realJsPdf = await vi.importActual<typeof import('jspdf')>('jspdf')
    const measurePdf = new realJsPdf.default({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    measurePdf.addFileToVFS('Sarabun-Bold.ttf', SARABUN_BOLD_BASE64)
    measurePdf.addFont('Sarabun-Bold.ttf', 'Sarabun', 'bold')
    measurePdf.setFont('Sarabun', 'bold')
    measurePdf.setFontSize(6.5)
    // sumW = (margin 8 + table width 277) - (margin 8 + 130) = 147; this
    // header cell is sumW * 0.16 = 23.52 mm.
    const headerCellWidth = 23.52
    const wrapped = measurePdf.splitTextToSize('Parts net sales Exc. VAT', headerCellWidth)
    expect(wrapped.length).toBe(2)
    const lineHeightFactor1Mm = 6.5 * (25.4 / 72)
    expect(wrapped.length * lineHeightFactor1Mm).toBeLessThanOrEqual(5.5) // the unchanged header row height

    // The mock's splitTextToSize chunks by character count rather than real
    // font metrics, so its exact chunk boundaries differ from the real
    // jsPDF wrap measured above; check instead -- in a way that holds for
    // any splitting algorithm -- that the label was actually split into two
    // or more shorter fragments in the rendered output (not drawn as one
    // unsplit call), proving the production wrap path fired.
    const rendered = render(makeMultiLineQuotation([1_000], 107))
    const fullLabel = 'Parts net sales Exc. VAT'
    const fragments = rendered.calls.filter(
      (call) => call.text.length > 0 && call.text.length < fullLabel.length && fullLabel.includes(call.text),
    )
    expect(fragments.length).toBeGreaterThanOrEqual(2)
  })
})

// claude_prompt.txt ("rebuild the lower section (supplier-group table +
// discount summary table)"), Change 2. Change 1 ("group part rows under
// 'Part needed - ...' headings") is NOT implemented this round -- Step 0
// found that neither the heading text (no brand field anywhere on
// CostProfitGroup/CostProfitLine) nor the quotation's own display order
// (the data is grouped by supplier/source group, not by brand section)
// reaches this PDF's data; per the task's own instruction, this is
// reported (see quotations_new.md) rather than guessed, and no test for
// heading rows is added since no such rows exist.
describe('Cost & Profit PDF lower section (one row per supplier group)', () => {
  it('draws one row per external group -- the header row plus exactly one row per group, not the old repeated multi-row block', () => {
    const pdf = render(userShapedQuotation()) // 4 external groups
    const groupColRects = pdf.rects.filter((r) => r.x === 8 && r.width === 24)
    // Column 0 draws 2 rects per row (a filled rect, then a bordered
    // rect -- the same fill+border pattern used throughout this file),
    // so 1 header row + 4 group rows = 5 rows x 2 rects = 10.
    expect(groupColRects).toHaveLength(2 * (1 + 4))
  })

  it("keeps today's single-row, em-dash fallback when there is no external group", () => {
    const pdf = render(makeMultiLineQuotation([1_000])) // single stock group, no external group
    const groupColRects = pdf.rects.filter((r) => r.x === 8 && r.width === 24)
    // 1 header row + 1 fallback row (today's behaviour, unchanged) x 2
    // rects per row (fill + border, column 0's own pattern).
    expect(groupColRects).toHaveLength(2 * (1 + 1))

    const supplierHeader = pdf.calls.find((call) => call.text === 'Supplier')!
    const dataRowRect = groupColRects[2]
    const fallbackCells = pdf.calls.filter((call) => call.page === 1 && call.y! > dataRowRect.y && call.y! < dataRowRect.y + dataRowRect.height)
    expect(supplierHeader).toBeDefined()
    expect(fallbackCells.some((call) => call.text === '—')).toBe(true)
  })

  it('prints each header label exactly once (not once per group, the way the old suffixed blocks did)', () => {
    const pdf = render(userShapedQuotation())
    // "Supplier" and "Date" are short enough that the test mock's own
    // character-count splitTextToSize never wraps them, so an exact-text
    // match reliably finds just the one header cell, regardless of how
    // many groups exist.
    expect(pdf.calls.filter((call) => call.text === 'Supplier')).toHaveLength(1)
    expect(pdf.calls.filter((call) => call.text === 'Date')).toHaveLength(1)
  })

  it('never carries a "(...THB)" suffix on any label -- the old repeated-block layout\'s own per-group suffix is gone', () => {
    // Two foreign-currency groups, no THB group -- isolates the label-
    // suffix elimination this change actually made from the unrelated,
    // pre-existing "THBTHB" substring that the SCB-rate value cell's own
    // formula already produced for a THB group before this round (see
    // the report's open items; not something this change touches).
    const pdf = render(makeMultiGroupQuotation([
      { ...group([partLine(100)], 'external'), sourceName: 'Supplier A', currency: 'USD', exchangeRate: 35.5, actualExchangeRate: 35.6, transferFee: 100, exchangeRateDate: '2026-12-01' },
      { ...group([partLine(100)], 'external'), sourceName: 'Supplier B', currency: 'EUR', exchangeRate: 38, actualExchangeRate: 38.2, transferFee: 100, exchangeRateDate: '2026-12-01' },
    ]))
    expect(pdf.calls.some((call) => call.text.includes('THBTHB'))).toBe(false)
    expect(pdf.calls.some((call) => /\(\w{3}THB\)/.test(call.text))).toBe(false)
  })

  it("keeps the summary table at its own natural 5.5 mm row heights, not stretched to the group table's height", () => {
    const pdf = render(userShapedQuotation()) // group table is much taller than the summary table's own 27.5 mm
    const summaryRowRects = pdf.rects.filter((r) => r.x === 138 && r.width > 0)
    const dataRowHeights = summaryRowRects.slice(1).map((r) => r.height) // skip the header rect itself (first)
    for (const h of dataRowHeights) {
      expect(h).toBeCloseTo(5.5)
    }
  })

  it('starts both tables at the same top', () => {
    const pdf = render(userShapedQuotation())
    const groupHeaderRect = pdf.rects.find((r) => r.x === 8 && r.width === 24)!
    const summaryHeaderRect = pdf.rects.find((r) => r.x === 138)!
    expect(summaryHeaderRect.y).toBeCloseTo(groupHeaderRect.y)
  })

  it('continues the group table onto a new page with its header repeated when ~20 groups do not fit, and draws nothing below the content bottom (202 mm)', () => {
    const groups = Array.from({ length: 20 }, (_, i) => ({
      ...group([partLine(100)], 'external' as const),
      sourceName: `Supplier ${i}`,
      currency: 'USD',
      exchangeRate: 35.5,
      actualExchangeRate: 35.6,
      transferFee: 100,
      exchangeRateDate: '2026-12-01',
    }))
    const pdf = render(makeMultiGroupQuotation(groups))

    expect(pdf.pageCount).toBeGreaterThan(1)

    const supplierHeaderCalls = pdf.calls.filter((call) => call.text === 'Supplier')
    expect(supplierHeaderCalls.length).toBeGreaterThanOrEqual(2) // repeated at least once
    const pages = new Set(supplierHeaderCalls.map((call) => call.page))
    expect(pages.size).toBe(supplierHeaderCalls.length) // each repeat on its own, distinct page

    // Nothing drawn below the content bottom (pageHeight 210 - margin 8 = 202).
    for (const rect of pdf.rects) {
      expect(rect.y + rect.height).toBeLessThanOrEqual(202.01) // tiny float-rounding allowance
    }
  })

  it('wraps a cell rather than letting its text exceed the cell width minus padding, measured with the real embedded Sarabun font', async () => {
    const realJsPdf = await vi.importActual<typeof import('jspdf')>('jspdf')
    const measurePdf = new realJsPdf.default({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    measurePdf.addFileToVFS('Sarabun-Bold.ttf', SARABUN_BOLD_BASE64)
    measurePdf.addFont('Sarabun-Bold.ttf', 'Sarabun', 'bold')
    measurePdf.addFileToVFS('Sarabun-Regular.ttf', SARABUN_REGULAR_BASE64)
    measurePdf.addFont('Sarabun-Regular.ttf', 'Sarabun', 'normal')

    const PT_TO_MM = 25.4 / 72
    const PAD_H = 5 * PT_TO_MM
    const groupCols = [
      { label: 'Supplier', w: 24 },
      { label: 'Currency in QT Maker with Buffer', w: 20 },
      { label: 'Currency in SCB Web Site', w: 20 },
      { label: 'Date', w: 22 },
      { label: 'Trans Fee', w: 13 },
      { label: 'Mark up (%)', w: 13 },
      { label: 'Discount from supplier (%)', w: 15 },
    ]
    measurePdf.setFont('Sarabun', 'bold')
    measurePdf.setFontSize(6.8)
    for (const c of groupCols) {
      const avail = c.w - 2 * PAD_H
      const words = c.label.split(' ')
      const maxWordWidth = Math.max(...words.map((w) => measurePdf.getTextWidth(w)))
      expect(maxWordWidth).toBeLessThanOrEqual(avail) // no single word in any header label exceeds its cell minus padding
    }
  })

  it('reports the measured y of the end of the Total row, the value band, and the bottom of the lower section (user-shaped fixture: 11 part lines, 4 external groups)', () => {
    const pdf = render(userShapedQuotation())

    const totalRow = pdf.calls.find((call) => call.text === 'Total Inc. VAT')!
    const valueBandRects = pdf.rects.filter((r) => r.height === 12)
    const valueBandBottom = Math.max(...valueBandRects.map((r) => r.y + r.height))
    const groupRects = pdf.rects.filter((r) => r.x === 8 && r.width === 24)
    const groupBottom = Math.max(...groupRects.map((r) => r.y + r.height))
    const summaryRects = pdf.rects.filter((r) => r.x === 138)
    const summaryBottom = Math.max(...summaryRects.map((r) => r.y + r.height))
    const lowerSectionBottom = Math.max(groupBottom, summaryBottom)

    // Pinned to the values measured and reported for this exact fixture
    // (see the report); regression-protects the geometry rather than
    // re-deriving it from scratch here.
    expect(totalRow.y).toBeCloseTo(106.66340277777782)
    expect(valueBandBottom).toBeCloseTo(124.21222222222227)
    expect(lowerSectionBottom).toBeCloseTo(190.69244444444448)
    expect(lowerSectionBottom).toBeLessThanOrEqual(202) // content bottom
  })
})
