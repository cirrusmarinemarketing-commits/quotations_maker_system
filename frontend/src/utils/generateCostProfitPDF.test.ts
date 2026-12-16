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
  calls: { text: string; x?: number; y?: number; options?: Record<string, unknown>; page: number; fontSize: number; fontStyle: string }[]
  rects: { x: number; y: number; width: number; height: number; style?: string; fillColor: number[]; page: number }[]
  pageCount: number
  pdf: {
    setFont: (font: string, style: string) => void
    setFontSize: (size: number) => void
    splitTextToSize: (text: string, width: number) => string[]
  }
}

// claude_prompt.txt ("value band, 'Cost' cell"): the new label ("Cost Inc.
// Transfer Fee & Import Tax") wraps to exactly 2 lines in its cell (38.78
// mm: COLS[6] 'unit' 11.08 + COLS[7] 'sell' 27.7) with the real embedded
// Sarabun font at the unchanged label font size (7 pt, not bold) -- see
// the report. The value band therefore grows by exactly one extra
// label-line height. This file's own crude mock `splitTextToSize` (used by
// `render()` below -- a deliberately rough per-character-count splitter,
// not real font metrics, same limitation the 'Mark up (%)' column-header
// tests already document) wraps this particular label to a DIFFERENT line
// count than the real font, which is large enough to flip a page-break
// decision that would not actually happen in a real PDF -- so the two
// geometry tests below that read this growth use `renderRealWithGeometry`
// (real jsPDF + real font), not the mock, and this constant.
const PT_TO_MM_TEST = 25.4 / 72
const VALUE_BAND_GROWTH = 7 * 1.3 * PT_TO_MM_TEST
const VALUE_BAND_H = 12 + VALUE_BAND_GROWTH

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

// A user-shaped fixture: 11 part lines across 4 external groups (one THB,
// one foreign with full rate data, one with no currency/transfer-fee data
// at all, one more foreign group) -- each group gets one heading row
// (Change 1) directly above its own 2-3 part rows.
const userShapedQuotation = (): CostProfitQuotation =>
  makeMultiGroupQuotation([
    { ...group([partLine(100), partLine(100), partLine(100)], 'external'), sourceName: 'Supplier A', currency: 'USD', exchangeRate: 35.5, actualExchangeRate: 35.6, transferFee: 500, exchangeRateDate: '2026-12-01' },
    { ...group([partLine(100), partLine(100), partLine(100)], 'external'), sourceName: 'Supplier B', currency: 'THB', actualExchangeRate: 1, transferFee: 0, exchangeRateDate: null },
    { ...group([partLine(100), partLine(100)], 'external'), sourceName: 'Supplier C', currency: null, transferFee: null },
    { ...group([partLine(100), partLine(100), partLine(100)], 'external'), sourceName: 'Supplier D', currency: 'JPY', exchangeRate: 0.25, actualExchangeRate: 0.26, transferFee: 200, exchangeRateDate: '2026-11-15' },
  ])

// claude_prompt.txt (this round), Tests, item 3: "a fixture shaped like
// QTS261208003 (11 part lines, 4 external groups all named 'P'Pia' with
// markups 30, 30, 54, 54, all THB)".
const qtsShapedQuotation = (): CostProfitQuotation =>
  makeMultiGroupQuotation([
    { ...group([{ ...partLine(100), markupPercent: 30 }, { ...partLine(100), markupPercent: 30 }, { ...partLine(100), markupPercent: 30 }], 'external'), sourceName: "P'Pia", currency: 'THB', actualExchangeRate: 1, transferFee: 0, exchangeRateDate: null },
    { ...group([{ ...partLine(100), markupPercent: 30 }, { ...partLine(100), markupPercent: 30 }, { ...partLine(100), markupPercent: 30 }], 'external'), sourceName: "P'Pia", currency: 'THB', actualExchangeRate: 1, transferFee: 0, exchangeRateDate: null },
    { ...group([{ ...partLine(100), markupPercent: 54 }, { ...partLine(100), markupPercent: 54 }, { ...partLine(100), markupPercent: 54 }], 'external'), sourceName: "P'Pia", currency: 'THB', actualExchangeRate: 1, transferFee: 0, exchangeRateDate: null },
    { ...group([{ ...partLine(100), markupPercent: 54 }, { ...partLine(100), markupPercent: 54 }], 'external'), sourceName: "P'Pia", currency: 'THB', actualExchangeRate: 1, transferFee: 0, exchangeRateDate: null },
  ])

const render = (quotation: CostProfitQuotation): PdfSpy => {
  const calls: PdfSpy['calls'] = []
  const rects: PdfSpy['rects'] = []
  let currentPage = 1
  let pageCount = 1
  let fillColor: number[] = []
  let fontSize = 0
  let fontStyle = 'normal'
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
    setFont(_font: string, style: string) { fontStyle = style },
    setFontSize(size: number) { fontSize = size },
    setLineWidth() {},
    setTextColor() {},
    rect(x: number, y: number, width: number, height: number, style?: string) {
      rects.push({ x, y, width, height, style, fillColor, page: currentPage })
    },
    text(value: string | string[], x?: number, y?: number, options?: Record<string, unknown>) {
      const lines = Array.isArray(value) ? value : [value]
      lines.forEach((text) => calls.push({ text: String(text), x, y, options, page: currentPage, fontSize, fontStyle }))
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

// Renders through the real jsPDF + embedded Sarabun font (not the mock's
// crude character-count splitter above), recording every text() call --
// used only where a test needs an exact, unsplit cell string, since the
// real font wraps by word, not by a fixed character count (see e.g. the
// report's own measurement: "Currency" alone needed 9.78 mm vs the mock's
// per-character guess).
const renderReal = async (quotation: CostProfitQuotation): Promise<{ text: string; x?: number; y?: number }[]> => {
  const realJsPdf = await vi.importActual<typeof import('jspdf')>('jspdf')
  const pdf = new realJsPdf.default({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const calls: { text: string; x?: number; y?: number }[] = []
  pdf.text = ((value: string | string[], x?: number, y?: number) => {
    const lines = Array.isArray(value) ? value : [value]
    lines.forEach((text) => calls.push({ text: String(text), x, y }))
    return pdf
  }) as typeof pdf.text
  buildCostProfitPDFDoc(quotation, 'quoted', pdf)
  return calls
}

// claude_prompt.txt ("value band, 'Cost' cell"): like `renderReal` above,
// but also captures rect() calls and page count -- needed only by the two
// value-band/lower-section geometry tests below, which must measure the
// REAL wrap of the new Cost label (the mock's own crude splitTextToSize
// wraps it differently -- see VALUE_BAND_GROWTH's own comment -- and that
// difference is large enough to change a page-break decision that would
// not actually occur with the real font in a real PDF).
const renderRealWithGeometry = async (
  quotation: CostProfitQuotation,
): Promise<{ calls: { text: string; x?: number; y?: number }[]; rects: { x: number; y: number; width: number; height: number }[]; pageCount: number }> => {
  const realJsPdf = await vi.importActual<typeof import('jspdf')>('jspdf')
  const pdf = new realJsPdf.default({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const calls: { text: string; x?: number; y?: number }[] = []
  const rects: { x: number; y: number; width: number; height: number }[] = []
  let pageCount = 1
  pdf.text = ((value: string | string[], x?: number, y?: number) => {
    const lines = Array.isArray(value) ? value : [value]
    lines.forEach((text) => calls.push({ text: String(text), x, y }))
    return pdf
  }) as typeof pdf.text
  const originalRect = pdf.rect.bind(pdf)
  pdf.rect = ((x: number, y: number, w: number, h: number, style?: string) => {
    rects.push({ x, y, width: w, height: h })
    return originalRect(x, y, w, h, style)
  }) as typeof pdf.rect
  const originalAddPage = pdf.addPage.bind(pdf)
  pdf.addPage = ((...args: Parameters<typeof pdf.addPage>) => {
    pageCount += 1
    return originalAddPage(...args)
  }) as typeof pdf.addPage
  buildCostProfitPDFDoc(quotation, 'quoted', pdf)
  return { calls, rects, pageCount }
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

// claude_prompt.txt (this round): Change 1 ("Total Cost Price THB column,
// Total row") and Change 2 ("value band, 'Cost' cell"), verified together
// against the task's own worked example (QTS261216001: 3,718.21 +
// 10,726.69 part costs + 1,350.00 transfer fee + 1,226.00 import tax =
// 17,020.90 full cost).
describe('Cost & Profit PDF: Total Cost Price THB column excludes transfer fee & import tax; value band Cost cell keeps the full cost under its new label', () => {
  // Two part lines whose own per-unit THB cost sums to the task's
  // 14,444.90 parts-only figure; the group's `transferFee` (1,350) and the
  // quotation's `twoTotals.cost*`/`totals.passThroughImportTax` (the full
  // 17,020.90 cost, and the 1,226 import tax folded into it) stand in for
  // the backend-computed full-cost figures this PDF never recomputes
  // itself -- same division of responsibility as every other fixture in
  // this file (the frontend reads these totals, it doesn't derive them).
  const worked = (): CostProfitQuotation => {
    const revenue = 20_000
    const totalCost = 17_020.90
    const profit = revenue - totalCost
    return {
      id: 'quotation-1',
      number: 'QTS261216001',
      description: null,
      issueDate: '2026-12-16',
      updatedAt: '2026-12-16',
      status: 'draft',
      statusDate: '2026-12-16',
      statusDateEstimated: false,
      totals: {
        revenueIncVat: revenue,
        costQuoted: totalCost,
        costBank: totalCost,
        profitQuoted: profit,
        profitBank: profit,
        bufferGain: 0,
        linesWithoutCost: 0,
        passThroughImportTax: 1_226,
        passThroughShipping: { cost: 0, priceIncVat: 0 },
      },
      twoTotals: { quotationTotal: revenue, revenue, costQuoted: totalCost, costBank: totalCost, profitQuoted: profit, profitBank: profit },
      reconcile: { headerTotal: revenue, computedIncVat: revenue, diff: 0 },
      discount: null,
      discountPercent: null,
      discountScenarios: [0, 10, 15, 20].map((d) => scenario(d, 999)),
      profitExcelBasisQuoted: 0,
      profitExcelBasisBank: 0,
      groups: [{
        ...group(
          [
            // partLine(100), not partLine(0): a 0 unitPriceIncVat would
            // make isDescriptionLine() true (same zero-priced-line
            // predicate used throughout this file), reclassifying the row
            // as a 'description' row that collectRows renders with no
            // Total-Cost-Price-THB cell at all -- the 100 here is an
            // unrelated placeholder price, not part of the worked example.
            { ...partLine(100), unitCostThb: 3_718.21, qty: 1 },
            { ...partLine(100), unitCostThb: 10_726.69, qty: 1 },
          ],
          'external',
        ),
        sourceName: 'Supplier X',
        transferFee: 1_350,
      }],
    }
  }

  it('Total row: Total Cost Price THB cell sums only the printed part-row costs (14,444.90), not the full cost (17,020.90) -- transfer fee and import tax excluded', () => {
    const pdf = render(worked())
    const row = totalRowCalls(pdf)
    expect(row.map((call) => call.text)).toContain('14,444.90THB')
    expect(row.map((call) => call.text)).not.toContain('17,020.90THB')
  })

  it('value band: Cost cell keeps the full cost (17,020.90), unchanged, under the new label', async () => {
    const pdf = render(worked())
    expect(pdf.calls.some((call) => call.text === '17,020.90THB')).toBe(true)

    // Real font (not the mock -- see VALUE_BAND_GROWTH's own comment):
    // wraps to exactly the 2 lines measured and reported.
    const realCalls = await renderReal(worked())
    const firstLine = realCalls.find((call) => call.text === 'Cost Inc. Transfer Fee & Import')!
    expect(firstLine).toBeDefined()
    expect(realCalls.some((call) => call.text === 'Tax' && Math.abs(call.y! - firstLine.y! - (7 * 1.3 * (25.4 / 72))) < 0.01)).toBe(true)
    expect(realCalls.some((call) => call.text === '17,020.90THB')).toBe(true)
  })

  it('does not change Profit, Margin, Net sales, Quotation total, Discount, or the row values of the Total Cost Price column', () => {
    const pdf = render(worked())
    // Profit = revenue (20,000) - full cost (17,020.90) = 2,979.10 (2,979.0999999999985 before toLocaleString's own rounding);
    // Margin = profit / revenue * 100, rounded half-up to 3 decimals --
    // 14.895%, not the hand-rounded 14.896%, because of that same
    // floating-point remainder (verified against the actual formula, not
    // assumed).
    expect(pdf.calls.some((call) => call.text === '2,979.10THB')).toBe(true)
    expect(pdf.calls.some((call) => call.text === '14.895%')).toBe(true)
    expect(pdf.calls.some((call) => call.text === '20,000.00THB')).toBe(true) // Quotation total
    expect(pdf.calls.some((call) => call.text === '—' && call.fontSize === 9.5)).toBe(true) // Discount, unset -> em dash
    // The row-level Total Cost Price THB cells (not the Total row) are
    // unchanged: still each line's own unitCostThb * qty.
    expect(pdf.calls.some((call) => call.text === '3,718.21THB')).toBe(true)
    expect(pdf.calls.some((call) => call.text === '10,726.69THB')).toBe(true)
  })
})

// claude_prompt.txt (this round), Change 1: one heading row per external
// supplier group, inserted directly before that group's own lines; stock
// lines (no supplier) get none.
describe('Cost & Profit PDF main table heading rows', () => {
  // A stock group (no heading expected) followed by one external group
  // (one heading expected, its sourceName) -- distinct part names let the
  // tests check ordering precisely.
  const stockThenExternalQuotation = (): CostProfitQuotation =>
    makeMultiGroupQuotation([
      { ...group([{ ...partLine(50), name: 'Stock Part' }], 'stock'), sourceName: 'In stock' },
      {
        ...group([{ ...partLine(100), name: 'Acme Part 1' }, { ...partLine(100), name: 'Acme Part 2' }], 'external'),
        sourceName: 'Acme Supplier',
      },
    ])

  it("inserts one heading row (the group's sourceName) directly before that group's own part rows, and none for a stock group", () => {
    const pdf = render(stockThenExternalQuotation())

    const headingCalls = pdf.calls.filter((call) => call.text === 'Acme Supplier')
    expect(headingCalls).toHaveLength(1) // one heading, not one per line

    expect(pdf.calls.some((call) => call.text === 'In stock')).toBe(false) // stock group: no heading

    const stockPart = pdf.calls.find((call) => call.text === 'Stock Part')!
    const acmePart1 = pdf.calls.find((call) => call.text === 'Acme Part 1')!
    const acmePart2 = pdf.calls.find((call) => call.text === 'Acme Part 2')!
    const heading = headingCalls[0]
    // Order preserved: stock part row, then the heading, then the
    // external group's own part rows -- directly before them, not
    // somewhere else in the table.
    expect(stockPart.y!).toBeLessThan(heading.y!)
    expect(heading.y!).toBeLessThan(acmePart1.y!)
    expect(acmePart1.y!).toBeLessThan(acmePart2.y!)
  })

  // The text y jsPDF receives is the vertically-centred baseline within
  // the row, not the row's own top -- so a row's rect is found by whether
  // it SPANS that y, not by exact y equality.
  const rectsCovering = (rects: PdfSpy['rects'], y: number) =>
    rects.filter((r) => y >= r.y - 1e-6 && y <= r.y + r.height + 1e-6)

  it('draws the heading row as one outer-bordered box spanning the Part lists column to the last column, with no column divider inside it', () => {
    const pdf = render(stockThenExternalQuotation())
    const heading = pdf.calls.find((call) => call.text === 'Acme Supplier')!
    // Exactly one rect (besides the merged Quotation # box at x===8, which
    // spans every row including this one) covers the heading row's own y
    // -- a single span, not one rect per column the way every other row
    // draws (drawRowCells loops one rect per column from COLS[1] onward).
    const rectsAtHeadingY = rectsCovering(pdf.rects, heading.y!).filter((r) => r.x !== 8)
    expect(rectsAtHeadingY).toHaveLength(1)
    expect(rectsAtHeadingY[0].style).toBeUndefined() // border only, no fill ('F')

    // A normal part row (e.g. the stock line) draws one rect per column
    // instead -- more than 1 covering its own y -- confirming the heading
    // row's single-rect span is the heading-specific behaviour, not a
    // general mock quirk.
    const stockPart = pdf.calls.find((call) => call.text === 'Stock Part')!
    const rectsAtStockPartY = rectsCovering(pdf.rects, stockPart.y!)
    expect(rectsAtStockPartY.length).toBeGreaterThan(1)
  })

  it('draws the heading row at a font 0.5 pt larger than part rows, bold, with no blank spacer row, and a height equal to a normal single-line part row', () => {
    const pdf = render(stockThenExternalQuotation())
    const heading = pdf.calls.find((call) => call.text === 'Acme Supplier')!
    const stockPart = pdf.calls.find((call) => call.text === 'Stock Part')!

    expect(heading.fontStyle).toBe('bold')
    expect(heading.fontSize).toBeCloseTo(stockPart.fontSize + 0.5)

    const headingRect = rectsCovering(pdf.rects, heading.y!)[0]!
    const stockPartRect = rectsCovering(pdf.rects, stockPart.y!).find((r) => r.x === 28.775)!
    expect(headingRect.height).toBeCloseTo(stockPartRect.height)

    // No blank spacer row: the heading rect's own top sits exactly where
    // the previous row's bottom ended (no gap).
    expect(headingRect.y).toBeCloseTo(stockPartRect.y + stockPartRect.height)
  })

  it("covers the heading rows with the merged Quotation # cell (drawn after the row loop, spanning the table's own start to end)", () => {
    const pdf = render(stockThenExternalQuotation())
    const heading = pdf.calls.find((call) => call.text === 'Acme Supplier')!
    const acmePart2 = pdf.calls.find((call) => call.text === 'Acme Part 2')!
    // The merged box (drawn once, after the whole row loop, with no fill)
    // is the TALLEST x===8/width===20.775 rect -- the table header's own
    // Quotation # cell (drawn earlier, fill+border) is much shorter.
    const qnumRect = pdf.rects
      .filter((r) => r.x === 8 && Math.abs(r.width - 20.775) < 1e-6)
      .sort((a, b) => b.height - a.height)[0]!
    expect(qnumRect.y).toBeLessThanOrEqual(heading.y!)
    expect(qnumRect.y + qnumRect.height).toBeGreaterThanOrEqual(acmePart2.y! + 1)
  })
})

// claude_prompt.txt ("finish the lower section (supplier-group table +
// discount summary table)"), Change 2 -- the one-row-per-group table and
// the unstretched summary table, already implemented a previous round, now
// corrected: the final column widths (see GROUP_COLS in the source file)
// and the THB-group SCB/Trans Fee cell texts.
describe('Cost & Profit PDF lower section (one row per supplier group)', () => {
  it('draws one row per external group -- the header row plus exactly one row per group, not the old repeated multi-row block', () => {
    const pdf = render(userShapedQuotation()) // 4 external groups
    const groupColRects = pdf.rects.filter((r) => r.x === 8 && r.width === 20)
    // Column 0 draws 2 rects per row (a filled rect, then a bordered
    // rect -- the same fill+border pattern used throughout this file),
    // so 1 header row + 4 group rows = 5 rows x 2 rects = 10.
    expect(groupColRects).toHaveLength(2 * (1 + 4))
  })

  it("keeps today's single-row, em-dash fallback when there is no external group", () => {
    const pdf = render(makeMultiLineQuotation([1_000])) // single stock group, no external group
    const groupColRects = pdf.rects.filter((r) => r.x === 8 && r.width === 20)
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
    // "Date" is short enough that the test mock's own character-count
    // splitTextToSize never wraps it, and no data-row value in this
    // fixture coincidentally equals it, so an exact-text match reliably
    // finds just the one header cell.
    expect(pdf.calls.filter((call) => call.text === 'Date')).toHaveLength(1)

    // "Mark up (%)" (11 chars) DOES get chopped by the mock's crude
    // char-count splitter at the new, narrower 12 mm Markup column (real
    // Sarabun wraps it cleanly by word instead -- confirmed by the
    // real-font test below). The header is the only place this column's
    // text is ever centre-aligned (data rows are right-aligned), so its
    // fragments all share one unique x; reconstructing by that x proves
    // there is exactly one occurrence, not one per group.
    const markupHeaderX = 109 + 12 / 2 // groupColX[5] + GROUP_COLS[5].w / 2
    const markupHeaderText = pdf.calls
      .filter((call) => Math.abs(call.x! - markupHeaderX) < 0.01)
      .sort((a, b) => a.y! - b.y!)
      .map((call) => call.text)
      .join('')
    expect(markupHeaderText).toBe('Mark up (%)')
  })

  it('never carries a "(...THB)" suffix on any label, and "THBTHB" appears nowhere -- including for a THB group (this round, Change 2 step 2)', () => {
    // A THB group plus two foreign-currency groups. Previously, a THB
    // group's SCB cell used the foreign-group formula with cur === 'THB',
    // literally rendering "THBTHB (...)" -- this round's fix (SCB cell is
    // exactly "1" for a THB group) removes that; this test now covers the
    // THB case directly instead of excluding it.
    const pdf = render(makeMultiGroupQuotation([
      { ...group([partLine(100)], 'external'), sourceName: 'Supplier T', currency: 'THB', actualExchangeRate: 1, transferFee: 0, exchangeRateDate: null },
      { ...group([partLine(100)], 'external'), sourceName: 'Supplier A', currency: 'USD', exchangeRate: 35.5, actualExchangeRate: 35.6, transferFee: 100, exchangeRateDate: '2026-12-01' },
      { ...group([partLine(100)], 'external'), sourceName: 'Supplier B', currency: 'EUR', exchangeRate: 38, actualExchangeRate: 38.2, transferFee: 100, exchangeRateDate: '2026-12-01' },
    ]))
    expect(pdf.calls.some((call) => call.text.includes('THBTHB'))).toBe(false)
    expect(pdf.calls.some((call) => /\(\w{3}THB\)/.test(call.text))).toBe(false)
  })

  it('shows exactly "1" in the SCB cell and "0.00 THB" in the Trans Fee cell for a THB group, leaving the Date cell unchanged (real font -- the mock\'s own crude character-count splitter would wrongly chop these even though they fit)', async () => {
    const calls = await renderReal(makeMultiGroupQuotation([
      { ...group([partLine(100)], 'external'), sourceName: 'Supplier T', currency: 'THB', actualExchangeRate: 1, transferFee: null, exchangeRateDate: null },
    ]))
    expect(calls.some((call) => call.text === '1')).toBe(true) // THB group's SCB cell
    expect(calls.some((call) => call.text === '0.00 THB')).toBe(true) // THB group's Trans Fee cell (even though transferFee is null here)
    expect(calls.some((call) => call.text === 'THB - no exchange rate date')).toBe(true) // Date cell, unchanged
    expect(calls.some((call) => call.text === '—')).toBe(true) // THB group's QT Maker cell, unchanged ('—')
  })

  it("leaves a foreign-currency group's own QT Maker/SCB/Trans Fee/Date formulas unchanged (same source code path as before; real font)", async () => {
    // groupValues()'s isForeign branch (the only code path that produces
    // these texts) is untouched by this round's edits. Real font (not the
    // mock) because even a 1-letter fake currency code's own formula text
    // is long enough that the mock's crude character-count splitter would
    // chop it regardless of whether it actually fits.
    const calls = await renderReal(makeMultiGroupQuotation([
      { ...group([partLine(100)], 'external'), sourceName: 'S', currency: 'A', exchangeRate: 1, actualExchangeRate: 1, transferFee: 0, exchangeRateDate: '2026-12-01' },
    ]))
    expect(calls.some((call) => call.text === 'ATHB ( A : ฿1)')).toBe(true) // QT Maker, isForeign branch, fits on one line
    // SCB's own formula text ("ATHB (A:฿1)", 12.68 mm) is long enough that
    // it wraps even with a 1-letter fake currency code (14 mm column, 10.47
    // mm available) -- real, not a mock artifact (see the report's open
    // items), so this checks the unchanged formula produced the right
    // wrapped fragments rather than asserting a one-line fit it can't make.
    expect(calls.some((call) => call.text === 'ATHB')).toBe(true)
    expect(calls.some((call) => call.text === '(A:฿1)')).toBe(true)
    expect(calls.some((call) => call.text === '01/12/2026')).toBe(true) // Date, unchanged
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
    const groupHeaderRect = pdf.rects.find((r) => r.x === 8 && r.width === 20)!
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

    // "Date" (not "Supplier"): at the 20 mm Supplier column, the mock's
    // crude character-count splitter chops each row's own "Supplier 0".."19"
    // into an 8-char "Supplier" fragment plus a remainder, so counting
    // "Supplier" calls would count data rows, not header repeats.
    const dateHeaderCalls = pdf.calls.filter((call) => call.text === 'Date')
    expect(dateHeaderCalls.length).toBeGreaterThanOrEqual(2) // repeated at least once
    const pages = new Set(dateHeaderCalls.map((call) => call.page))
    expect(pages.size).toBe(dateHeaderCalls.length) // each repeat on its own, distinct page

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
    // claude_prompt.txt (this round), Change 2, step 1: the task's own
    // literal widths, except SCB (12->14) and Discount (16->14) -- at
    // 12 mm, the SCB header's own longest word ("Currency") needed 9.78 mm
    // of only 8.47 mm available, and still 8.63 mm vs 8.47 mm even at the
    // 6.0 pt floor, so width (not font) had to move; see the report.
    const groupCols = [
      { label: 'Supplier', w: 20 },
      { label: 'Currency in QT Maker with Buffer', w: 18 },
      { label: 'Currency in SCB Web Site', w: 14 },
      { label: 'Date', w: 34 },
      { label: 'Trans Fee', w: 15 },
      { label: 'Mark up (%)', w: 12 },
      { label: 'Discount from supplier (%)', w: 14 },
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

  it('reports the measured y of the end of the Total row, the value band, and the bottom of the lower section (user-shaped fixture: 11 part lines, 4 external groups)', async () => {
    // Real jsPDF + real font (not the mock -- see VALUE_BAND_GROWTH's own
    // comment): the mock's crude splitter wraps the new Cost label to a
    // different, larger line count than the real font does, which pushes
    // the lower section onto a second page that would not actually happen
    // in a real rendered PDF.
    const pdf = await renderRealWithGeometry(userShapedQuotation())

    const totalRow = pdf.calls.find((call) => call.text === 'Total Inc. VAT')!
    const valueBandRects = pdf.rects.filter((r) => Math.abs(r.height - VALUE_BAND_H) < 1e-6)
    const valueBandBottom = Math.max(...valueBandRects.map((r) => r.y + r.height))
    const groupRects = pdf.rects.filter((r) => r.x === 8 && r.width === 20)
    const groupBottom = Math.max(...groupRects.map((r) => r.y + r.height))
    const summaryRects = pdf.rects.filter((r) => r.x === 138)
    const summaryBottom = Math.max(...summaryRects.map((r) => r.y + r.height))
    const lowerSectionBottom = Math.max(groupBottom, summaryBottom)

    // Pinned to the values measured and reported for this exact fixture
    // (see the report). Switching this test from the mock-based `render()`
    // to the real-font `renderRealWithGeometry()` also changed `totalRow.y`
    // itself (124.07298611111118, not the old mock-pinned 127.0539583333334)
    // -- that previous number was always a MOCK artifact (the mock's own
    // crude wrap of the main table's heading rows differs from the real
    // font), not a real-world measurement, so it is replaced here rather
    // than offset.
    //
    // claude_prompt.txt ("say so in the report, including whether it
    // changes where the lower section starts or breaks"): for THIS
    // fixture, confirmed (cross-checked against jsPDF's own
    // `getNumberOfPages()`), growing the value band by `VALUE_BAND_GROWTH`
    // (~3.21 mm, one extra Cost-label line) is enough to flip
    // `drawInfoAndSummary`'s own conservative pre-check (header row + the
    // FIRST group row + the summary table's fixed height, not the fixture's
    // real total) from "fits" to "doesn't fit" -- pushing the entire lower
    // section onto a second page, where before this round it rendered on
    // page 1 (old pageCount 1, old lowerSectionBottom 195.62780555555563,
    // only 6.37 mm of headroom under contentBottom(202) -- less than
    // enough margin to absorb even this one extra line). This is a real
    // rendering change for quotations already this close to the page-1
    // limit, not a test artifact; the task did not ask for the pre-check's
    // own conservative margin to be retuned, so it is reported here, not
    // changed.
    expect(totalRow.y).toBeCloseTo(124.07298611111118)
    expect(valueBandBottom).toBeCloseTo(144.8320833333334)
    expect(pdf.pageCount).toBe(2)
    expect(lowerSectionBottom).toBeCloseTo(56.00599999999999)
    expect(lowerSectionBottom).toBeLessThanOrEqual(202) // content bottom (now on page 2)
  })

  // claude_prompt.txt (this round), Tests, item 3: the required real-font,
  // one-line-per-data-cell check, scoped to the exact fixture the task
  // names (QTS261208003-shaped), plus the same y measurements as above for
  // this fixture.
  it('fits every lower-table data cell on one line at 6.8 pt with the real embedded Sarabun font, and reports the measured y values (QTS261208003-shaped fixture: 11 part lines, 4 external groups all named "P\'Pia", markups 30/30/54/54, all THB)', async () => {
    const realJsPdf = await vi.importActual<typeof import('jspdf')>('jspdf')
    const measurePdf = new realJsPdf.default({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    measurePdf.addFileToVFS('Sarabun-Bold.ttf', SARABUN_BOLD_BASE64)
    measurePdf.addFont('Sarabun-Bold.ttf', 'Sarabun', 'bold')
    measurePdf.addFileToVFS('Sarabun-Regular.ttf', SARABUN_REGULAR_BASE64)
    measurePdf.addFont('Sarabun-Regular.ttf', 'Sarabun', 'normal')
    const PT_TO_MM = 25.4 / 72
    const PAD_H = 5 * PT_TO_MM

    const dataCells: { col: { w: number }; bold: boolean; text: string }[] = [
      { col: { w: 20 }, bold: true, text: "P'Pia" }, // Supplier (bold, like the header/label cells)
      { col: { w: 18 }, bold: false, text: '—' }, // Currency in QT Maker with Buffer
      { col: { w: 14 }, bold: false, text: '1' }, // Currency in SCB Web Site
      { col: { w: 34 }, bold: false, text: 'THB - no exchange rate date' }, // Date
      { col: { w: 15 }, bold: false, text: '0.00 THB' }, // Trans Fee
      { col: { w: 12 }, bold: false, text: '30%' }, // Mark up (%)
      { col: { w: 12 }, bold: false, text: '54%' }, // Mark up (%), the other value this fixture uses
    ]
    for (const c of dataCells) {
      measurePdf.setFont('Sarabun', c.bold ? 'bold' : 'normal')
      measurePdf.setFontSize(6.8)
      const avail = c.col.w - 2 * PAD_H
      const lines = measurePdf.splitTextToSize(c.text, avail)
      expect(lines).toHaveLength(1) // stays one line, not wrapped
      expect(measurePdf.getTextWidth(c.text)).toBeLessThanOrEqual(avail)
    }

    // Real jsPDF + real font here too, for the same reason as the fixture
    // above.
    const pdf = await renderRealWithGeometry(qtsShapedQuotation())
    const totalRow = pdf.calls.find((call) => call.text === 'Total Inc. VAT')!
    const valueBandRects = pdf.rects.filter((r) => Math.abs(r.height - VALUE_BAND_H) < 1e-6)
    const valueBandBottom = Math.max(...valueBandRects.map((r) => r.y + r.height))
    const groupRects = pdf.rects.filter((r) => r.x === 8 && r.width === 20)
    const groupBottom = Math.max(...groupRects.map((r) => r.y + r.height))
    const summaryRects = pdf.rects.filter((r) => r.x === 138)
    const summaryBottom = Math.max(...summaryRects.map((r) => r.y + r.height))
    const lowerSectionBottom = Math.max(groupBottom, summaryBottom)

    // Pinned to the values measured and reported for this exact fixture
    // (see the report). Same real-font switch as the other fixture above
    // (`totalRow.y` is the same real-font value for both fixtures -- the
    // main table above the value band doesn't depend on which fixture's
    // lower-section data follows it). Unlike the other fixture, THIS one
    // has enough headroom (old lowerSectionBottom 183.15358333333344, 18.85
    // mm of margin under contentBottom(202)) that `VALUE_BAND_GROWTH`
    // (~3.21 mm) does not flip the pre-check -- the lower section still
    // renders entirely on page 1, just `VALUE_BAND_GROWTH` lower than
    // before.
    expect(totalRow.y).toBeCloseTo(124.07298611111118)
    expect(valueBandBottom).toBeCloseTo(144.8320833333334)
    expect(pdf.pageCount).toBe(1)
    expect(lowerSectionBottom).toBeCloseTo(183.15358333333344 + VALUE_BAND_GROWTH)
    expect(lowerSectionBottom).toBeLessThanOrEqual(202) // content bottom
  })
})
