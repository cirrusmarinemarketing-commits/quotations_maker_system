import { describe, expect, it } from 'vitest'
import { vi } from 'vitest'
import type { jsPDF } from 'jspdf'
import type {
  CostProfitDiscountScenario,
  CostProfitGroup,
  CostProfitLine,
  CostProfitQuotation,
} from '../services/api'
import { SARABUN_BOLD_BASE64 } from '../assets/fonts/sarabunBase64'
import { buildCostProfitPDFDoc } from './generateCostProfitPDF'

type PdfSpy = {
  calls: { text: string; x?: number; y?: number; options?: Record<string, unknown> }[]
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

const render = (quotation: CostProfitQuotation): PdfSpy => {
  const calls: PdfSpy['calls'] = []
  const pdf = {
    internal: { pageSize: { getHeight: () => 210 } },
    addFileToVFS() {},
    addFont() {},
    addImage() {},
    addPage() {},
    setDrawColor() {},
    setFillColor() {},
    setFont(_font: string, _style: string) {},
    setFontSize(_size: number) {},
    setLineWidth() {},
    setTextColor() {},
    rect() {},
    text(value: string | string[], x?: number, y?: number, options?: Record<string, unknown>) {
      const lines = Array.isArray(value) ? value : [value]
      lines.forEach((text) => calls.push({ text: String(text), x, y, options }))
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
  return { calls, pdf }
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
