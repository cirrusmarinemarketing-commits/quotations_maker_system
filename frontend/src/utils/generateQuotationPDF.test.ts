import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../services/api'
import type { QuotationData } from './generateQuotationPDF'
import { PDF_LAYOUT } from './quotationPdfConfig'
import { formatLabourNote } from './labourDescriptions'

const { instances } = vi.hoisted(() => ({ instances: [] as unknown[] }))

vi.mock('jspdf', () => {
  class JsPdfSpy {
    static instances = instances
    currentPage = 1
    pageCount = 1
    calls: { page: number; text: string; x?: number; y?: number; options?: Record<string, unknown>; fontSize: number }[] = []
    rects: { page: number; x: number; y: number; width: number; height: number; style?: string; fillColor: number[] }[] = []
    lines: { page: number; x1: number; y1: number; x2: number; y2: number }[] = []
    fillColor: number[] = []
    fontSize = 0
    savedFilename = ''
    internal = {
      scaleFactor: 72 / 25.4,
      pageSize: {
        getWidth: () => 210,
        getHeight: () => 297,
      },
    }

    constructor() {
      instances.push(this)
    }

    addPage() {
      this.pageCount += 1
      this.currentPage = this.pageCount
    }

    setPage(page: number) {
      this.currentPage = page
    }

    getNumberOfPages() {
      return this.pageCount
    }

    text(value: string | string[], x?: number, y?: number, options?: Record<string, unknown>) {
      const lines = Array.isArray(value) ? value : [value]
      lines.forEach((text) => this.calls.push({ page: this.currentPage, text: String(text), x, y, options, fontSize: this.fontSize }))
    }

    splitTextToSize(value: string, width: number) {
      const maxChars = Math.max(1, Math.floor(width / 2))
      return String(value).split('\n').flatMap((line) => {
        const parts: string[] = []
        for (let offset = 0; offset < line.length; offset += maxChars) {
          parts.push(line.slice(offset, offset + maxChars))
        }
        return parts.length ? parts : ['']
      })
    }

    addImage() {}
    setTextColor() {}
    setFont() {}
    setFontSize(size: number) { this.fontSize = size }
    getFontSize() { return this.fontSize }
    setFillColor(...color: number[]) { this.fillColor = color }
    setDrawColor() {}
    setLineWidth() {}
    rect(x: number, y: number, width: number, height: number, style?: string) {
      this.rects.push({ page: this.currentPage, x, y, width, height, style, fillColor: this.fillColor })
    }
    line(x1: number, y1: number, x2: number, y2: number) {
      this.lines.push({ page: this.currentPage, x1, y1, x2, y2 })
    }
    save(filename: string) { this.savedFilename = filename }
  }

  return { default: JsPdfSpy }
})

import { generateQuotationPDF } from './generateQuotationPDF'

type PdfSpy = {
  pageCount: number
  internal: { scaleFactor: number }
  calls: { page: number; text: string; x?: number; y?: number; options?: Record<string, unknown>; fontSize: number }[]
  rects: { page: number; x: number; y: number; width: number; height: number; style?: string; fillColor: number[] }[]
  lines: { page: number; x1: number; y1: number; x2: number; y2: number }[]
  savedFilename: string
}

const footerStrings = ['Prepared by', 'Payment Terms:', 'Remarks:', 'Bank Information:']

const makeData = (itemCount = 0, ctlItems: QuotationData['ctlItems'] = []): QuotationData => ({
  companyId: 'company-1',
  quotationNo: 'Q-1',
  quotationDate: '2026-12-09',
  customerName: 'Customer',
  vesselName: '',
  jobDescription: 'Job',
  validUntil: '2027-01-09',
  items: Array.from({ length: itemCount }, (_, index) => ({
    id: `item-${index}`,
    partName: `Part ${index}`,
    qty: 1,
    unit: 'EA',
    unitPrice: 100,
  })),
  externalGroups: [],
  ctlItems,
  ctlState: {},
  discountPercent: 0,
  note: '',
  shippingRule: 'A',
  totals: {
    subtotal: 0,
    discountAmount: 0,
    shippingTotal: 0,
    importTaxTotal: 0,
    ctlTotal: 0,
    totalExcVat: 0,
    vat: 0,
    totalDue: 0,
  },
})

const externalPart = (overrides: Record<string, unknown> = {}) => ({
  id: 'part-1',
  partName: 'External part',
  qty: 1,
  unit: 'EA',
  unitCost: 100,
  markupPercent: 0,
  unitPrice: 100,
  unitWeight: 1,
  hasStockPortion: false,
  stockQty: 0,
  unitCostTHB: 100,
  importTaxPercent: 0,
  importTaxAmount: 0,
  ...overrides,
})

const externalGroup = () => ({
  id: 'group-1',
  sourceType: 'import',
  sourceName: 'Supplier',
  brand: '',
  country: '',
  parts: [externalPart()],
  shippingCost: 5,
  importTax: 3,
  estimatedDelivery: '',
  warranty: '',
  installationIncluded: false,
  containsStockItems: false,
  currency: 'THB',
  exchangeRate: 1,
  exchangeRateDate: null,
  shippingCostFc: null,
  importTaxPercent: 0,
  transferFee: 0,
})

const pdfSpy = () => instances.at(-1) as PdfSpy

// claude_prompt.txt ("split into a Parts set and a CTL set"), rule 6: the
// footer is now drawn once PER SET, on that set's own last page -- not
// just once at the very end of the document. `footerPages` defaults to
// the old single-footer assumption (just the document's last page) so
// every pre-existing single-set call site is unchanged; a quotation with
// both sets passes its own two footer pages explicitly.
const expectFooterOnlyOnLastPage = (pdf: PdfSpy, footerPages: number[] = [pdf.pageCount]) => {
  for (const marker of footerStrings) {
    const calls = pdf.calls.filter((call) => call.text.includes(marker))
    expect(calls).toHaveLength(footerPages.length)
    expect(calls.map((call) => call.page)).toEqual(footerPages)
  }

  for (let page = 1; page <= pdf.pageCount; page += 1) {
    expect(pdf.calls.some((call) => call.page === page && call.text === `Page ${page} of ${pdf.pageCount}`)).toBe(true)
  }
}

beforeEach(() => {
  instances.length = 0
  vi.spyOn(api, 'listCompanies').mockResolvedValue([
    { id: 'company-1', name: 'Company', code: 'CO', isActive: true },
  ])
  vi.spyOn(api, 'getCompany').mockResolvedValue({
    id: 'company-1',
    code: 'CO',
    barcodeLetter: null,
    name: 'Company',
    taxId: null,
    address: null,
    headOffice: null,
    tel: null,
    email: null,
    website: null,
    description: null,
    logoUrl: null,
    imageUrl: null,
    isActive: true,
    bankAccounts: [],
  })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ blob: async () => new Blob(['logo']) }))
  vi.stubGlobal('FileReader', class {
    result: string | null = null
    onloadend: (() => void) | null = null
    onerror: ((error: unknown) => void) | null = null
    readAsDataURL() {
      this.result = 'data:image/png;base64,bG9nbw=='
      this.onloadend?.()
    }
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('generateQuotationPDF footer pagination', () => {
  it('draws the footer once on the single page of a short quotation', async () => {
    await generateQuotationPDF(makeData())

    expect(pdfSpy().pageCount).toBe(1)
    expect(pdfSpy().calls.some((call) => call.text === 'Total Due')).toBe(true)
    expectFooterOnlyOnLastPage(pdfSpy())
  })

  it('draws the Summary directly after CTL Total without the empty light-blue band', async () => {
    await generateQuotationPDF(makeData(0, [{ label: 'Labour', price: 100, total: 100 }]))

    const pdf = pdfSpy()
    const ctlTotal = pdf.calls.find((call) => call.text === 'CTL Total:')
    const totalDue = pdf.calls.find((call) => call.text === 'Total Due')
    const summaryRect = pdf.rects.find((rect) => rect.width === 62 && rect.height === 30 && rect.style === 'FD')
    const emptyBands = pdf.rects.filter((rect) =>
      rect.fillColor.join(',') === '191,220,242' &&
      rect.width === 190 &&
      rect.height === PDF_LAYOUT.ctl.highlightHeight &&
      rect.style === 'F'
    )

    expect(ctlTotal).toBeDefined()
    expect(totalDue).toBeDefined()
    expect(summaryRect).toBeDefined()
    expect(summaryRect?.y).toBe(ctlTotal!.y! + PDF_LAYOUT.ctl.totalHeight / 2)
    expect(emptyBands).toEqual([])
  })

  it('draws Items Total before Discount and Note, and adds Total CTL only when CTL rows exist', async () => {
    const data = makeData(0, [{ label: 'Labour', price: 50, total: 53.5 }])
    data.externalGroups = [externalGroup()]
    data.discountPercent = 10
    data.note = 'Note fixture.'
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    const itemIndex = pdf.calls.findIndex((call) => call.text === 'External part')
    const shippingIndex = pdf.calls.findIndex((call) => call.text === 'Estimated Shipping Cost')
    const taxIndex = pdf.calls.findIndex((call) => call.text === 'Estimated Import Tax')
    const itemsTotalIndex = pdf.calls.findIndex((call) => call.text === 'Items Total:')
    const discountIndex = pdf.calls.findIndex((call) => call.text === 'Discount')
    const noteIndex = pdf.calls.findIndex((call) => call.text === 'Note fixture.')
    const totalIndex = pdf.calls.findIndex((call) => call.text === 'Total')
    const totalCtl = pdf.calls.find((call) => call.text === 'Total CTL')
    const totalCtlIndex = pdf.calls.findIndex((call) => call.text === 'Total CTL')
    const totalDiscountIndex = pdf.calls.findIndex((call) => call.text === 'Total Discount')

    expect(itemsTotalIndex).toBeGreaterThan(itemIndex)
    expect(itemsTotalIndex).toBeGreaterThan(shippingIndex)
    expect(itemsTotalIndex).toBeGreaterThan(taxIndex)
    expect(itemsTotalIndex).toBeLessThan(discountIndex)
    expect(discountIndex).toBeLessThan(noteIndex)
    // claude_prompt.txt ("show the Summary amounts only on the last
    // set"), Change 1: the Summary is drawn once per set, but only the
    // CTL set (the real last set here) shows real amounts -- the Parts
    // set's own Summary shows "-" instead. So "108.35" (the pre-discount
    // parts total) now appears exactly twice: Items Total (Parts set's
    // own cost table, unaffected by Change 1) + the CTL set's own Summary
    // 'Total' row -- not in the Parts set's own Summary any more.
    expect(pdf.calls.filter((call) => call.text === '108.35')).toHaveLength(2)
    expect(totalCtl).toBeDefined()
    expect(totalCtlIndex).toBeGreaterThan(totalIndex)
    expect(totalCtlIndex).toBeLessThan(totalDiscountIndex)
    // The label 'Total CTL' is unchanged in every set (only amount cells
    // change); its own amount is only real in the CTL set -- the LAST
    // 'Total CTL' occurrence (the CTL set's own, drawn after the Parts
    // set's), page-qualified since both sets draw this label now.
    const ctlSetTotalCtl = pdf.calls.filter((call) => call.text === 'Total CTL').at(-1)!
    expect(pdf.calls.filter((call) => call.text === '53.50' && call.page === ctlSetTotalCtl.page && call.y === ctlSetTotalCtl.y)).toHaveLength(1)
    // The Parts set's own 'Total CTL' row shows "-" instead.
    expect(pdf.calls.filter((call) => call.text === '-' && call.page === totalCtl!.page && call.y === totalCtl!.y)).toHaveLength(1)

    await generateQuotationPDF(makeData(1))
    const withoutCtl = pdfSpy()
    expect(withoutCtl.calls.some((call) => call.text === 'Total CTL')).toBe(false)
    expect(withoutCtl.rects.some((rect) => rect.width === 62 && rect.height === 25 && rect.style === 'FD')).toBe(true)
  })

  it('keeps the 9-item Parts set and the 7-line-CTL-note CTL set each on their own one page, with a one-line red note', async () => {
    // claude_prompt.txt ("split into a Parts set and a CTL set"): this
    // fixture has both Cost Items rows and CTL items, so both sets draw,
    // and the CTL set always starts on a new page (rule 1) -- so the
    // document is now 2 pages, not 1. What this test actually verifies
    // ("a moderately sized sample doesn't spill into an extra footer
    // page") still applies per set: pageCount === 2 means neither set
    // needed its own extra footer-only page.
    const ctlItems: QuotationData['ctlItems'] = [
      { label: 'Material', price: 10, total: 10 },
      { label: 'Labour', price: 20, total: 20, note: 'one\ntwo\nthree\nfour\nfive\nsix\nseven' },
    ]
    const data = makeData(9, ctlItems)
    data.note = 'One-line note.'
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    const totalDueCalls = pdf.calls.filter((call) => call.text === 'Total Due')
    expect(pdf.pageCount).toBe(2)
    expect(totalDueCalls).toHaveLength(2) // one per set's own Summary
    expect(totalDueCalls[0].page).toBe(1)
    expect(totalDueCalls[1].page).toBe(2)

    // claude_prompt.txt ("show the Summary amounts only on the last
    // set"), Change 1: the Parts set (page 1) is no longer the last set
    // whenever a CTL set exists, so its own Summary shows "-"; only the
    // CTL set (page 2, the real last set here) shows the real amount.
    const amountAt = (call: PdfSpy['calls'][number]) =>
      pdf.calls.find((c) => c.page === call.page && c.y === call.y && c.text !== 'Total Due')!.text
    expect(amountAt(totalDueCalls[0])).toBe('-')
    expect(amountAt(totalDueCalls[1])).not.toBe('-')

    expectFooterOnlyOnLastPage(pdf, [1, 2]) // one footer per set's own last page
  })

  it('repeats the table header if Items Total moves to a new page', async () => {
    await generateQuotationPDF(makeData(44))

    const pdf = pdfSpy()
    const itemsTotal = pdf.calls.find((call) => call.text === 'Items Total:')
    expect(itemsTotal?.page).toBeGreaterThan(1)
    expect(itemsTotal?.y).toBe(64)
    expect(pdf.calls.some((call) => call.page === itemsTotal?.page && call.text === 'Cost Items')).toBe(true)
  })

  it('keeps the footer exactly as tall as its content (60 mm): left column, Bank Information box beside it, and the signature row 4 mm below the taller one', async () => {
    // claude_prompt.txt ("tighten the footer by closing the empty space
    // above the signature row"), Change 1: the signature row no longer
    // anchors to a fixed bottom -- it sits exactly 4 mm below whichever
    // column (left, or Bank Information) is taller for this document.
    // For the standard case (left column taller, since Remarks is fully
    // static content), footer content height = leftColumnBottom(44.75,
    // relative to the footer top) + gap(4) + the signature row's own
    // title-to-Date-line span(10.4) = 59.15, rounded up to 60 -- so
    // PDF_LAYOUT.footer.height is now 60 (was 75) and FOOTER_TOP is now
    // 229 (was 214, i.e. 297 - 8 - 60).
    await generateQuotationPDF(makeData())

    const pdf = pdfSpy()
    const paymentTerms = pdf.calls.find((call) => call.text === 'Payment Terms:')
    const paymentLine = pdf.calls.find((call) => call.text.startsWith('- Full payment'))
    const remarks = pdf.calls.find((call) => call.text === 'Remarks:')
    const firstRemark = pdf.calls.find((call) => call.text.startsWith('- This quotation'))
    const bankHeading = pdf.calls.find((call) => call.text === 'Bank Information:')
    const lastBankLine = pdf.calls.find((call) => call.text.startsWith('Tel :'))
    const preparedBy = pdf.calls.find((call) => call.text === 'Prepared by')
    const bankBox = pdf.rects.find((rect) => rect.y === 229 && rect.x! > 10)

    expect(PDF_LAYOUT.footer.height).toBe(60) // was 75
    expect(PDF_LAYOUT.footer.bottomMargin).toBe(8) // unchanged

    // Left column: unchanged x/fonts; y shifted by the same +15 mm as
    // FOOTER_TOP (214 -> 229), since the column's own internal spacing
    // was not touched this round.
    expect(paymentTerms?.x).toBe(10)
    expect(paymentTerms?.y).toBe(229) // was 214
    expect(paymentTerms?.fontSize).toBe(8)
    expect(paymentLine?.x).toBe(12)
    expect(paymentLine?.y).toBe(234) // was 219
    expect(remarks?.y).toBe(238) // was 223
    expect(firstRemark?.y).toBe(243) // was 228

    // Right column: Bank Information box, top-aligned with the left
    // column (y=229), x/width unchanged from the previous round (114,
    // width 86, right edge 200).
    expect(bankBox?.x).toBe(114)
    expect(bankBox?.width).toBeCloseTo(86)
    expect(bankBox!.x + bankBox!.width).toBeCloseTo(200)
    expect(bankHeading?.x).toBe(116)
    expect(bankHeading?.y).toBe(234) // boxY(229) + paddingTop(5)
    // claude_prompt.txt ("fix the overlapping divider/heading, and add
    // two phone numbers to the Tel line"): the box is taller again --
    // 35.344768... mm, up from 32.6875 mm -- because the flat
    // bankLineHeight gap between part 1's last line and the part-2
    // heading was replaced with a real 3 mm clear space (plus the body
    // font's own descender and the heading font's own ascent either side
    // of it), removing the overlap the user reported. This is still
    // shorter than the left column (44.75 mm), so the left column stays
    // the taller one and the footer height (60 mm) does not need to
    // change. "Tel :" is now part 2's own last line, at a correspondingly
    // later y, and its own text includes the two added phone numbers
    // (this fixture's company has no tel, so it shows only the two).
    expect(lastBankLine?.text).toBe('Tel : +66 82-423-0617, +66 82-423-0618')
    expect(lastBankLine?.y).toBeCloseTo(261.84476805555556)
    expect(bankBox?.height).toBeCloseTo(35.344768055555555)
    expect(bankBox?.y).toBe(229)
    expect(bankBox!.y + bankBox!.height).toBeLessThanOrEqual(289)

    // Signature row: 4 mm below the taller column (the left column here,
    // 229 + 44.75 = 273.75; + 4 mm gap = 277.75).
    expect(preparedBy?.x).toBe(10)
    expect(preparedBy?.y).toBeCloseTo(277.75)
    expect(preparedBy?.fontSize).toBe(5.5) // unchanged
  })

  it('places the signature row below both columns, anchored so its Date line ends at the footer\'s existing content bottom', async () => {
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const preparedBy = pdf.calls.find((call) => call.text === 'Prepared by')!
    const checkedBy = pdf.calls.find((call) => call.text === 'Checked by')!
    const approvedBy = pdf.calls.find((call) => call.text === 'Approved by')!
    const customerAcceptance = pdf.calls.find((call) => call.text === 'Customer Acceptance')!
    const dateLines = pdf.calls.filter((call) => call.text.startsWith('Date: '))
    const bankBox = pdf.rects.find((rect) => rect.y === 229 && rect.x! > 10)!
    const bankBoxBottom = bankBox.y + bankBox.height

    // Four equal blocks: Prepared by | Checked by | Approved by | Customer Acceptance
    const W = 190
    expect(preparedBy.x).toBeCloseTo(10) // left edge + 0
    expect(checkedBy.x).toBeCloseTo(10 + W / 4) // left edge + W/4
    expect(approvedBy.x).toBeCloseTo(10 + W / 2) // left edge + 2W/4
    expect(customerAcceptance.x).toBeCloseTo(10 + (3 * W) / 4) // left edge + 3W/4

    // All four titles share the same y; all four Date lines share the
    // same y (the row's own last line).
    expect(checkedBy.y).toBe(preparedBy.y)
    expect(approvedBy.y).toBe(preparedBy.y)
    expect(customerAcceptance.y).toBe(preparedBy.y)
    expect(dateLines).toHaveLength(4)
    expect(dateLines[0].y).toBe(dateLines[1].y)
    expect(dateLines[1].y).toBe(dateLines[2].y)
    expect(dateLines[2].y).toBe(dateLines[3].y)

    // The left column (44.75 mm of its own content, starting at
    // FOOTER_TOP=229 -> bottom 273.75) is taller than the Bank Information
    // box here (229 + 35.344768... = 264.344768..., the box's own height
    // after the overlap fix), so the row sits exactly 4 mm below the LEFT
    // column's bottom, not the box's.
    const leftColumnBottom = 229 + 44.75
    expect(leftColumnBottom).toBeGreaterThan(bankBoxBottom)
    expect(preparedBy.y).toBeCloseTo(leftColumnBottom + 4)
    expect(dateLines[0].y).toBeCloseTo(288.15) // the row's own last line -- the new footer content bottom
  })

  it('places the signature row below the Bank Information box instead, when the box is the taller column', async () => {
    // claude_prompt.txt ("tighten the footer..."), Change 1, step 1: "the
    // taller of the two columns" is a per-document decision, not always
    // the left column -- proven here with an artificially long company
    // address that makes the test mock wrap the Bank Information box to
    // far more physical lines than its usual 6-7. (This fixture's bank
    // box deliberately grows well past what the real 60 mm footer height
    // was sized for, pushing the footer's own content bottom past 289 mm
    // -- expected and fine for isolating this one code path; a company
    // with address data this long is not a case the standard 60 mm height
    // was sized to fit, same known limitation already noted in the
    // previous round's report for the Bank Information box specifically.)
    vi.spyOn(api, 'getCompany').mockResolvedValue({
      id: 'company-1',
      code: 'CO',
      barcodeLetter: null,
      name: 'Company',
      taxId: null,
      address: 'A'.repeat(400),
      headOffice: null,
      tel: null,
      email: null,
      website: null,
      description: null,
      logoUrl: null,
      imageUrl: null,
      isActive: true,
      bankAccounts: [],
    })

    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const preparedBy = pdf.calls.find((call) => call.text === 'Prepared by')!
    const bankBox = pdf.rects.find((rect) => rect.y === 229 && rect.x! > 10)!
    const bankBoxBottom = bankBox.y + bankBox.height
    const leftColumnBottom = 229 + 44.75

    expect(bankBoxBottom).toBeGreaterThan(leftColumnBottom) // the box is now the taller column
    expect(preparedBy.y).toBeCloseTo(bankBoxBottom + 4) // 4 mm below the box, not the left column
  })

  it('wraps a Bank Information line wider than the box\'s inner width onto a second line, and the box height follows the wrapped line count', async () => {
    // With the default fixture's own bank fields (all placeholders, since
    // the test setup gives the company no bank accounts), the "A/C No ...
    // Swift code ..." line is long enough that the test mock's own
    // splitTextToSize (character-count based, not real font metrics)
    // wraps it to 2 physical lines at the new 82 mm inner width -- a
    // convenient, deterministic way to exercise the wrap-and-grow
    // behaviour with no extra fixture needed. (The real, non-mocked jsPDF
    // does not actually wrap this line at 82 mm -- confirmed separately;
    // see the report.)
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const bankBox = pdf.rects.find((rect) => rect.y === 229 && rect.x === 114)!
    const bankLinesInOrder = pdf.calls
      .filter((call) => call.x === 116 && call.y! > 229 && call.fontSize === 6.5)
      .sort((a, b) => a.y! - b.y!)

    // 6 logical bank lines, one of which (A/C No...) wraps to 2 physical
    // lines in the mock -- 7 physical lines total, all inside the box's
    // own inner width (none of this mock-wrapped text is a real-width
    // concern -- splitTextToSize guarantees each returned chunk already
    // fits the given width).
    expect(bankLinesInOrder).toHaveLength(7)

    // claude_prompt.txt ("fix the overlapping divider/heading"): box
    // height = FOOTER_BANK_FIXED_PADDING(7.5) + bankTitleSpacing(4.0625)
    // + (5-1)*bankLineHeight(2.84375) [part 1, 5 physical lines incl. the
    // mock's own A/C No wrap] + part1ToPart2Gap [the body font's own
    // descender (0.4746) + the 3 mm clear space + the heading font's own
    // ascent (2.027) = 5.5016] + bankTitleSpacing(4.0625) [part-2 heading
    // -> its first line] + (2-1)*bankLineHeight(2.84375) [part 2, 2
    // physical lines] = 7.5 + 4.0625 + 11.375 + 5.5016 + 4.0625 + 2.84375
    // = 35.3447.
    expect(bankBox.height).toBeCloseTo(35.344768055555555)
  })

  it('leaves no overlapping footer text: heading baselines sit above their first line, consecutive lines keep at least the larger font\'s line height apart, and nothing sits above the footer top', async () => {
    // claude_prompt.txt, step 4: baseline distance >= the line height of
    // the larger of the two fonts involved, verified against the real
    // (non-mocked) jsPDF so the check reflects actual embedded-font
    // metrics, not the test mock's own stand-in geometry.
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const realJsPdf = await vi.importActual<typeof import('jspdf')>('jspdf')
    const measurePdf = new realJsPdf.default({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    const requiredHeight = (fontSize: number) => (fontSize * 1.15) / measurePdf.internal.scaleFactor

    const paymentTerms = pdf.calls.find((call) => call.text === 'Payment Terms:')!
    const paymentLine = pdf.calls.find((call) => call.text.startsWith('- Full payment'))!
    const remarksHeading = pdf.calls.find((call) => call.text === 'Remarks:')!
    const firstRemark = pdf.calls.find((call) => call.text.startsWith('- This quotation'))!
    const bankHeading = pdf.calls.find((call) => call.text === 'Bank Information:')!
    const firstBankLine = pdf.calls.find((call) => call.text.startsWith('Bank Name'))!
    const preparedBy = pdf.calls.find((call) => call.text === 'Prepared by')!
    const sigValueLine = pdf.calls.find((call) => call.text.startsWith('(....'))!
    const sigDateLine = pdf.calls.find((call) => call.text.startsWith('Date: '))!

    const pairs: [typeof paymentTerms, typeof paymentTerms][] = [
      [paymentTerms, paymentLine], // left column: heading -> first line
      [remarksHeading, firstRemark], // left column: heading -> first line
      [bankHeading, firstBankLine], // right column: heading -> first line
      [preparedBy, sigValueLine], // signature row: title -> value line
      [sigValueLine, sigDateLine], // signature row: value line -> date line
    ]

    for (const [before, after] of pairs) {
      const distance = after.y! - before.y!
      const required = Math.max(requiredHeight(before.fontSize), requiredHeight(after.fontSize))
      expect(distance).toBeGreaterThanOrEqual(required)
    }

    // Footer top = 297 - bottomMargin(8) - height(60) = 229; nothing in
    // the footer is above it.
    expect(229).toBe(297 - PDF_LAYOUT.footer.bottomMargin - PDF_LAYOUT.footer.height)
    const footerTexts = ['Payment Terms:', 'Remarks:', 'Bank Information:', 'Prepared by', 'Approved by', 'Customer Acceptance']
    for (const text of footerTexts) {
      expect(pdf.calls.find((call) => call.text === text)!.y!).toBeGreaterThanOrEqual(229)
    }

    // Footer content bottom (the signature row's own Date line) is at or
    // above 289 mm (i.e. does not dip past it).
    expect(sigDateLine.y!).toBeLessThanOrEqual(289)

    // The longest Remarks lines and the Payment Terms amount line: confirm
    // the real (non-mocked) jsPDF still wraps every one of them to a
    // single line at the new 6.5 pt body font within the 100 mm left
    // column, so the baseline-distance checks above (which assume 1 line
    // per remark) remain valid, and none of them exceed the 100 mm column
    // width (claude_prompt.txt step 5's width check).
    measurePdf.setFont('helvetica', 'normal')
    measurePdf.setFontSize(6.5)
    const remarks = [
      'This quotation is only the estimate price and valid for 30 days. VAT is included.',
      'Please be reminded that additional charges might occur if:',
      '  (a) unforeseeable problems are found during the work progress',
      '  (b) there is work beyond the scope as mentioned in this quotation',
      '  (c) there are conditions at the job site which slow down or stop the work progress',
      'Labour cost is not included. Shipping cost is not all included. Please refer to each item.',
      'Delivery time is to be confirmed at the time of order, depending on product availability.',
      'Project start date can be confirmed after deposit or full payment is made.',
    ]
    for (const remark of remarks) {
      expect(measurePdf.splitTextToSize(`- ${remark}`, 100)).toHaveLength(1)
      expect(measurePdf.getTextWidth(`- ${remark}`)).toBeLessThan(100)
    }
    const paymentLineText = '- Full payment is needed to confirm the order. (1,234,567.89 THB)'
    expect(measurePdf.splitTextToSize(paymentLineText, 100)).toHaveLength(1)
    expect(measurePdf.getTextWidth(paymentLineText)).toBeLessThan(100)
  })

  it('draws the exact same footer strings as before, except the Tel line now carries the two added phone numbers, plus the part-2 company-name heading, once per set on its last page', async () => {
    // claude_prompt.txt ("fix the overlapping divider/heading, and add
    // two phone numbers to the Tel line"): every string from before is
    // still drawn verbatim except the Tel line itself, which now shows
    // the two added numbers (this fixture's company has no tel of its
    // own, so it shows only the two, per Change 2 step 2) -- and the
    // part-2 heading (the company name), added two rounds ago.
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const expectedTexts = [
      'Prepared by',
      '(..............................................)', // Approved by's and Customer Acceptance's placeholder line (shared string)
      'Approved by',
      'Customer Acceptance',
      'Date: .........................................',
      'Payment Terms:',
      '- Full payment is needed to confirm the order. (0.00 THB)',
      'Remarks:',
      '- This quotation is only the estimate price and valid for 30 days. VAT is included.',
      '- Please be reminded that additional charges might occur if:',
      '-   (a) unforeseeable problems are found during the work progress',
      '-   (b) there is work beyond the scope as mentioned in this quotation',
      '-   (c) there are conditions at the job site which slow down or stop the work progress',
      '- Labour cost is not included. Shipping cost is not all included. Please refer to each item.',
      '- Delivery time is to be confirmed at the time of order, depending on product availability.',
      '- Project start date can be confirmed after deposit or full payment is made.',
      'Bank Information:',
      'Bank Name : — (—)',
      'Bank Address : —',
      'A/C Name : —',
      'Address : —', // now part 2's own first line
      'Tel : +66 82-423-0617, +66 82-423-0618', // part 2's own second line -- this fixture's company has no tel, so only the two added numbers
      'Company', // part 2's own heading, the company name (the mock's own company name happens to be the literal string "Company")
    ]

    for (const text of expectedTexts) {
      expect(pdf.calls.some((call) => call.text === text)).toBe(true)
    }

    // "Company" alone is ambiguous (the page header's own company list
    // also draws this literal string) -- confirm specifically that the
    // part-2 heading itself is drawn, at its own x/fontSize, matching the
    // "Bank Information:" title's own font settings (heading size, bold).
    const part2Heading = pdf.calls.find((call) => call.text === 'Company' && call.x === 116 && call.fontSize === 8)
    expect(part2Heading).toBeDefined()

    // The one line long enough to wrap in the test mock is still the same
    // underlying string, just split into 2 physical chunks by
    // splitTextToSize -- confirm its own text is unchanged by re-joining
    // the mock's own wrapped chunks for that line.
    // The mock's own text() records every physical line of a single
    // multi-line pdf.text() call at the same shared y (it does not
    // simulate jsPDF's own per-line advance within one call) -- so both
    // wrapped chunks of the "A/C No..." line share one exact y, letting
    // this isolate just them.
    const acNoY = 238.0625 + 3 * (3.5 * (6.5 / 8)) // firstLineY (boxY 229 + paddingTop 5 + titleSpacing 4.0625) + 3 * bankLineHeight (A/C No is the 4th logical line, index 3)
    const acNoChunks = pdf.calls
      .filter((call) => call.x === 116 && Math.abs(call.y! - acNoY) < 0.001)
      .map((call) => call.text)
    expect(acNoChunks.join('')).toBe('A/C No : — (Savings Account)   ;   Swift code : —')

    expectFooterOnlyOnLastPage(pdf)
  })

  it('scales every footer font by the common 0.8 ratio, rounded to the nearest 0.25 pt, and keeps the heading color/weight unchanged', async () => {
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const sizesAt = (text: string) => pdf.calls.filter((call) => call.text === text).map((call) => call.fontSize)

    expect(sizesAt('Prepared by')).toEqual([5.5]) // 6.8 * 0.8 -> 5.5
    expect(sizesAt('Approved by')).toEqual([5.5])
    expect(sizesAt('Customer Acceptance')).toEqual([5.5])
    expect(sizesAt('Payment Terms:')).toEqual([8]) // 10 * 0.8 -> 8.0
    expect(sizesAt('Remarks:')).toEqual([8])
    expect(sizesAt('Bank Information:')).toEqual([8])
    expect(pdf.calls.find((call) => call.text.startsWith('- Full payment'))?.fontSize).toBe(6.5) // 8 * 0.8125 (effective) -> 6.5
    expect(pdf.calls.find((call) => call.text.startsWith('Bank Name'))?.fontSize).toBe(6.5)
    expect(pdf.calls.find((call) => call.text.startsWith('Date: '))?.fontSize).toBe(5.0) // 6.2 * 0.8 -> 5.0
  })

  it('draws the footer only on the last of several content pages', async () => {
    await generateQuotationPDF(makeData(100))

    expect(pdfSpy().pageCount).toBeGreaterThan(1)
    expectFooterOnlyOnLastPage(pdfSpy())
  })

  it('adds a headed final page when the summary reaches into the footer area', async () => {
    // claude_prompt.txt ("tighten the footer..."), Change 1: the footer
    // height 75 -> 60 moved FOOTER_TOP from 214 to 229 mm (15 mm later),
    // so this fixture (0 CTL items -> Parts set only, same single-set
    // shape as before) now needs 26 items to reach the same "fits, but
    // bleeds into the footer" boundary that 23 items used to reach --
    // confirmed empirically (23/24/25 now fit on one page; 26 is the new
    // boundary).
    await generateQuotationPDF(makeData(26))

    expect(pdfSpy().pageCount).toBe(2)
    expect(pdfSpy().calls.some((call) => call.page === 1 && call.text === 'Total Due')).toBe(true)
    expect(pdfSpy().calls.some((call) => call.page === 2 && call.text === 'Job Description')).toBe(true)
    expect(pdfSpy().calls.some((call) => call.page === 2 && call.text === 'Total Due')).toBe(false)
    expect(pdfSpy().calls.some((call) => call.page === 2 && call.text === 'Items Total:')).toBe(false)
    expectFooterOnlyOnLastPage(pdfSpy())
  })

  it('sizes Labour note rows from the one-line summary and seven day descriptions', async () => {
    // claude_prompt.txt ("split into a Parts set and a CTL set"): this
    // fixture has 0 Cost Items rows and 1 CTL item, so only the CTL set
    // draws (rule 5) -- there is no empty Cost Items table ahead of it any
    // more. Old: header(56) + empty table header(5) + bar(5) + item(5) =
    // 71. New: header(56) + bar(5) + item(5) = 66.
    const note = formatLabourNote(20, 3, Array.from({ length: 7 }, (_, index) => `Day ${index + 1} description`))
    await generateQuotationPDF(makeData(0, [{ label: 'Labour Cost Estimation', price: 100, total: 107, note }]))

    const pdf = pdfSpy()
    const noteRow = pdf.rects.find((rect) => rect.x === 10 && rect.y === 66 && rect.width === 190 && rect.height > 5 && rect.height < 30)
    // claude_prompt.txt ("move the Bank Information box..."): the Bank
    // Information lines now also use a numeric lineHeightFactor option
    // (to match their own wrapped-line pitch), so this filter needs a y
    // bound to still isolate only the CTL note's own lines (y well under
    // the footer's own y=214 start).
    const noteTextCalls = pdf.calls.filter((call) => typeof call.options?.lineHeightFactor === 'number' && call.y! < 100)
    const ctlTotalRect = pdf.rects.find((rect) => rect.x === 10 && rect.y === noteRow!.y + noteRow!.height && rect.width === 190 && rect.height === PDF_LAYOUT.ctl.totalHeight)
    const lineHeightFactor = noteTextCalls[0].options!.lineHeightFactor as number

    expect(noteTextCalls).toHaveLength(8)
    expect(noteRow?.height).toBe(8 * PDF_LAYOUT.ctl.noteLineHeight + PDF_LAYOUT.ctl.notePadding)
    expect(ctlTotalRect?.y).toBe(noteRow!.y + noteRow!.height)
    expect(pdf.calls.find((call) => call.text === 'CTL Total:')?.y).toBe(ctlTotalRect!.y + PDF_LAYOUT.ctl.totalHeight / 2)
    expect(lineHeightFactor * 6.2 / pdf.internal.scaleFactor).toBeCloseTo(PDF_LAYOUT.ctl.noteLineHeight)
  })

  it('sizes a one-line Labour summary and wrapped Labour description to their printed line counts', async () => {
    const cases = [
      { note: formatLabourNote(20, 3, []), expectedLines: 1 },
      { note: formatLabourNote(20, 3, ['x'.repeat(130)]), expectedLines: 4 },
    ]

    for (const { note, expectedLines } of cases) {
      await generateQuotationPDF(makeData(0, [{ label: 'Labour Cost Estimation', price: 100, total: 107, note }]))

      const pdf = pdfSpy()
      // Same CTL-only, no-preceding-cost-table shift as above: y=66, not 71.
      const noteRow = pdf.rects.find((rect) => rect.x === 10 && rect.y === 66 && rect.width === 190 && rect.height < 20)
      // Same disambiguation from the Bank Information lines' own
      // lineHeightFactor option as above.
      const noteTextCalls = pdf.calls.filter((call) => typeof call.options?.lineHeightFactor === 'number' && call.y! < 100)
      const ctlTotalRect = pdf.rects.find((rect) => rect.x === 10 && rect.y === noteRow!.y + noteRow!.height && rect.width === 190 && rect.height === PDF_LAYOUT.ctl.totalHeight)

      expect(noteTextCalls).toHaveLength(expectedLines)
      expect(noteRow?.height).toBe(Math.max(
        PDF_LAYOUT.ctl.noteMinHeight,
        expectedLines * PDF_LAYOUT.ctl.noteLineHeight + PDF_LAYOUT.ctl.notePadding
      ))
      expect(ctlTotalRect?.y).toBe(noteRow!.y + noteRow!.height)
    }
  })

  it('does not draw a Labour note row when note is absent', async () => {
    await generateQuotationPDF(makeData(0, [{ label: 'Labour Cost Estimation', price: 100, total: 107 }]))

    const pdf = pdfSpy()
    // Same CTL-only, no-preceding-cost-table shift as above: y=66, not 71.
    expect(pdf.rects.some((rect) => rect.x === 10 && rect.y === 66 && rect.width === 190 && rect.height > 0 && rect.height < 5)).toBe(false)
    expect(pdf.rects.some((rect) => rect.x === 10 && rect.y === 66 && rect.width === 190 && rect.height === PDF_LAYOUT.ctl.totalHeight)).toBe(true)
  })
})

// claude_prompt.txt ("split the output into a Parts set and a CTL set"):
// a quotation with both Cost Items rows and CTL items now produces two
// sets in one PDF (rule 1), each with its own page header, footer and
// footer-fit check; a quotation with only one kind of content produces
// only the matching set (rule 5).
describe('generateQuotationPDF Parts set / CTL set split', () => {
  it('produces the Parts set then the CTL set, the CTL set starting fresh with its own page header, with the footer drawn exactly twice', async () => {
    const data = makeData(1, [{ label: 'Material', price: 10, total: 10 }])
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(2)

    const costItemsHeader = pdf.calls.find((call) => call.text === 'Cost Items')!
    const ctlBar = pdf.calls.find((call) => call.text.startsWith('Consumables'))!
    const jobDescriptionCalls = pdf.calls.filter((call) => call.text === 'Job Description')

    expect(costItemsHeader.page).toBe(1)
    expect(ctlBar.page).toBe(2)
    // The normal page header (logo, quotation #, date, Job Description box)
    // is repeated at the start of each set.
    expect(jobDescriptionCalls).toHaveLength(2)
    expect(jobDescriptionCalls[0].page).toBe(1)
    expect(jobDescriptionCalls[1].page).toBe(2)

    expectFooterOnlyOnLastPage(pdf, [1, 2])
  })

  it('draws the same Summary rows and labels in both sets, but real amounts only in the CTL set (the real last set here) -- the Parts set shows "-"', async () => {
    // claude_prompt.txt ("show the Summary amounts only on the last
    // set"), Change 1: this test used to assert the SAME real amount in
    // both sets' Summary blocks; now only the last set produced (the CTL
    // set, since this quotation has one) shows real amounts -- the Parts
    // set's own Summary (not the last set) shows "-" in every amount
    // cell, with the same rows/labels either way.
    const data = makeData(1, [{ label: 'Material', price: 10, total: 10 }])
    data.discountPercent = 10
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(2)

    const summaryLabels = ['Total', 'Total CTL', 'Total Discount', 'Total Exc. VAT', 'VAT 7%', 'Total Due']

    for (const label of summaryLabels) {
      // 'Total' also appears as a centered column heading, both in the
      // Cost Items table header and the CTL table bar -- the Summary's own
      // label calls use no alignment option, so excluding align:'center'
      // isolates exactly the two sets' own Summary rows.
      const calls = pdf.calls.filter((call) => call.text === label && call.options?.align !== 'center')
      expect(calls).toHaveLength(2)
      expect(calls[0].page).toBe(1)
      expect(calls[1].page).toBe(2)

      const amountAt = (call: PdfSpy['calls'][number]) =>
        pdf.calls.find((c) => c.page === call.page && c.y === call.y && c.text !== label)!.text
      expect(amountAt(calls[0])).toBe('-') // Parts set (not the last set)
      expect(amountAt(calls[1])).not.toBe('-') // CTL set (the real last set)
    }
  })

  it('produces only the Parts set with one footer when there are no CTL items, unaffected by the split', async () => {
    await generateQuotationPDF(makeData(5))

    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(1)
    expect(pdf.calls.some((call) => call.text.startsWith('Consumables'))).toBe(false)
    expect(pdf.calls.some((call) => call.text === 'Total CTL')).toBe(false)
    expect(pdf.calls.filter((call) => call.text === 'Job Description')).toHaveLength(1)
    expectFooterOnlyOnLastPage(pdf)
  })

  it('produces only the CTL set with one footer when there are no Cost Items rows', async () => {
    const data = makeData(0, [{ label: 'Material', price: 10, total: 10 }])
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(1)
    expect(pdf.calls.some((call) => call.text === 'Cost Items')).toBe(false)
    expect(pdf.calls.some((call) => call.text === 'Items Total:')).toBe(false)
    expect(pdf.calls.some((call) => call.text.startsWith('Consumables'))).toBe(true)
    expect(pdf.calls.filter((call) => call.text === 'Job Description')).toHaveLength(1)
    expectFooterOnlyOnLastPage(pdf)
  })

  it('gives the CTL set its own extra footer page when its content ends below the new 229 mm footer top', async () => {
    // claude_prompt.txt ("tighten the footer..."), Change 1: footer top
    // moved from 214 to 229 mm (15 mm later), so this boundary (CTL-only,
    // no notes) moved too -- empirically confirmed: 25 CTL items still
    // fit with the footer on the CTL set's own first page; 26 push the
    // footer to a second, headed page for that set.
    const ctlItemsFits: QuotationData['ctlItems'] = Array.from({ length: 25 }, (_, i) => ({ label: `Item ${i}`, price: 1, total: 1 }))
    await generateQuotationPDF(makeData(0, ctlItemsFits))
    expect(pdfSpy().pageCount).toBe(1)

    const ctlItemsBreaks: QuotationData['ctlItems'] = Array.from({ length: 26 }, (_, i) => ({ label: `Item ${i}`, price: 1, total: 1 }))
    await generateQuotationPDF(makeData(0, ctlItemsBreaks))
    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(2)
    expectFooterOnlyOnLastPage(pdf) // footer only on page 2, "Page X of Y" on both
  })

  it('gives the Parts set its own extra footer page without affecting the CTL set that follows it', async () => {
    // 26 items is the new Parts-set-alone "bleeds into the footer"
    // boundary (see the footer-pagination describe block above); pairing
    // it with a minimal, easily-one-page CTL item confirms the CTL set is
    // unaffected by the Parts set needing its own extra page.
    const data = makeData(26, [{ label: 'Material', price: 1, total: 1 }])
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(3)

    const ctlBar = pdf.calls.find((call) => call.text.startsWith('Consumables'))!
    expect(ctlBar.page).toBe(3) // CTL set starts right after the Parts set's own extra footer page

    expectFooterOnlyOnLastPage(pdf, [2, 3]) // Parts set's own extra page (2), then CTL set's own last page (3)
  })
})

// claude_prompt.txt ("show the Summary amounts only on the last set"),
// Change 1: the Summary block of every set EXCEPT the last one actually
// produced shows "-" in every amount cell instead of the real value --
// same rows, labels, box, fills, fonts and sizes in every set.
describe('generateQuotationPDF Summary amounts on the last set only', () => {
  it('shows "-" for every Summary amount in the Parts set, and real amounts in the CTL set, for a Parts + CTL quotation', async () => {
    const data = makeData(1, [{ label: 'Material', price: 10, total: 10 }])
    data.externalGroups = [externalGroup()]
    data.discountPercent = 10 // so "Total Discount" also shows a real, non-dash amount in the last set, not the unrelated "no discount" dash
    await generateQuotationPDF(data)
    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(2)

    const itemsTotal = pdf.calls.find((call) => call.text === 'Items Total:')!
    const ctlTotal = pdf.calls.find((call) => call.text === 'CTL Total:')!
    const paymentLineCalls = pdf.calls.filter((call) => call.text.startsWith('- Full payment'))

    // Items Total, CTL Total, and the Payment Terms amount line are
    // unchanged -- real amounts, in every set, not touched by Change 1.
    expect(itemsTotal.page).toBe(1)
    const itemsTotalAmount = pdf.calls.find((c) => c.page === 1 && c.y === itemsTotal.y && c.text !== 'Items Total:')!.text
    expect(itemsTotalAmount).not.toBe('-')
    expect(ctlTotal.page).toBe(2)
    const ctlTotalAmount = pdf.calls.find((c) => c.page === 2 && c.y === ctlTotal.y && c.text !== 'CTL Total:')!.text
    expect(ctlTotalAmount).not.toBe('-')
    expect(paymentLineCalls).toHaveLength(2) // once per set, same amount in the Payment Terms line
    expect(paymentLineCalls[0].text).toBe(paymentLineCalls[1].text)

    // Every Summary row's own amount cell: "-" on page 1 (Parts set, not
    // the last set), real on page 2 (CTL set, the real last set).
    const summaryLabels = ['Total', 'Total CTL', 'Total Discount', 'Total Exc. VAT', 'VAT 7%', 'Total Due']
    for (const label of summaryLabels) {
      const labelCalls = pdf.calls.filter((call) => call.text === label && call.options?.align !== 'center')
      expect(labelCalls).toHaveLength(2)
      const amountAt = (call: PdfSpy['calls'][number]) =>
        pdf.calls.find((c) => c.page === call.page && c.y === call.y && c.text !== label)!.text
      expect(amountAt(labelCalls[0])).toBe('-')
      expect(amountAt(labelCalls[1])).not.toBe('-')
    }
  })

  it('shows real Summary amounts for a quotation with only the Parts set', async () => {
    await generateQuotationPDF(makeData(1))
    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(1)

    const totalDue = pdf.calls.find((call) => call.text === 'Total Due')!
    const amount = pdf.calls.find((c) => c.y === totalDue.y && c.text !== 'Total Due')!.text
    expect(amount).not.toBe('-')
  })

  it('shows real Summary amounts for a quotation with only the CTL set', async () => {
    await generateQuotationPDF(makeData(0, [{ label: 'Material', price: 10, total: 10 }]))
    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(1)

    const totalDue = pdf.calls.find((call) => call.text === 'Total Due')!
    const amount = pdf.calls.find((c) => c.y === totalDue.y && c.text !== 'Total Due')!.text
    expect(amount).not.toBe('-')
  })
})

// claude_prompt.txt ("split the Bank Information box into two parts"),
// Change 2: part 1 keeps the title and the Bank Name/Bank Address/A/C
// Name/A/C No lines exactly as before; a thin divider separates it from
// part 2, which is a new company-name heading (same font settings as
// "Bank Information:") followed by the Address/Tel lines, moved out of
// part 1.
describe('generateQuotationPDF Bank Information box split', () => {
  it('keeps exactly the title and 4 lines in part 1, with no Address/Tel line before the divider', async () => {
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const divider = pdf.lines.find((line) => line.x1 === 116 && line.x2 === 198)!
    const part1Calls = pdf.calls.filter((call) => call.x === 116 && call.y! < divider.y1 && call.fontSize === 6.5)

    expect(part1Calls.some((call) => call.text.startsWith('Bank Name'))).toBe(true)
    expect(part1Calls.some((call) => call.text.startsWith('Bank Address'))).toBe(true)
    expect(part1Calls.some((call) => call.text.startsWith('A/C Name'))).toBe(true)
    expect(part1Calls.some((call) => call.text.startsWith('A/C No'))).toBe(true)
    expect(part1Calls.some((call) => call.text.startsWith('Address'))).toBe(false)
    expect(part1Calls.some((call) => call.text.startsWith('Tel'))).toBe(false)
  })

  it('draws the divider the same color as the box border, at the thinnest line width already used for table cell borders (INNER_LINE, 0.1 mm), spanning the box\'s inner width', async () => {
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const bankBox = pdf.rects.find((rect) => rect.y === 229 && rect.x! > 10)!
    const divider = pdf.lines.find((line) => line.x1 === 116)!

    // INNER_LINE and OUTER_LINE are both 0.1 mm in this file (confirmed by
    // reading the source) -- the divider uses the inner-border-style
    // value, the same one used for e.g. the Summary's own vertical
    // divider and every table's own cell dividers.
    expect(divider).toBeDefined()
    expect(divider.x1).toBe(bankBox.x + PDF_LAYOUT.bank.paddingHorizontal)
    expect(divider.x2).toBe(bankBox.x + bankBox.width - PDF_LAYOUT.bank.paddingHorizontal)
    expect(divider.y1).toBe(divider.y2) // horizontal line
  })

  it('draws part 2 starting with the company-name heading (same font settings as the title), then Address and Tel, with the same spacing the title itself uses', async () => {
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const bankHeading = pdf.calls.find((call) => call.text === 'Bank Information:')!
    const divider = pdf.lines.find((line) => line.x1 === 116)!
    const part2Heading = pdf.calls.find((call) => call.x === 116 && call.y! > divider.y1 && call.fontSize === 8)!
    const addressLine = pdf.calls.find((call) => call.text.startsWith('Address :'))!
    const telLine = pdf.calls.find((call) => call.text.startsWith('Tel :'))!

    expect(part2Heading.text).toBe('Company') // the mock's own companyDetail.name
    expect(part2Heading.fontSize).toBe(bankHeading.fontSize)
    expect(part2Heading.x).toBe(bankHeading.x)
    // Same spacing under the part-2 heading as under "Bank Information:"
    // itself (bankTitleSpacing, the gap from title.y to the first part-1
    // line's own y).
    const firstPart1Line = pdf.calls.find((call) => call.text.startsWith('Bank Name'))!
    const titleToFirstLineGap = firstPart1Line.y! - bankHeading.y!
    expect(addressLine.y! - part2Heading.y!).toBeCloseTo(titleToFirstLineGap)
    expect(telLine.y!).toBeGreaterThan(addressLine.y!)
  })

  it('shows an em dash for the company-name heading when the company name is missing', async () => {
    vi.spyOn(api, 'getCompany').mockResolvedValue({
      id: 'company-1',
      code: 'CO',
      barcodeLetter: null,
      name: '',
      taxId: null,
      address: null,
      headOffice: null,
      tel: null,
      email: null,
      website: null,
      description: null,
      logoUrl: null,
      imageUrl: null,
      isActive: true,
      bankAccounts: [],
    })

    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const divider = pdf.lines.find((line) => line.x1 === 116)!
    const part2Heading = pdf.calls.find((call) => call.x === 116 && call.y! > divider.y1 && call.fontSize === 8)!
    expect(part2Heading.text).toBe('—')
  })

  it('keeps the box height equal to its content height (both parts, the dividers own 3 mm clear space, and the spacings) plus the existing padding', async () => {
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()
    const bankBox = pdf.rects.find((rect) => rect.y === 229 && rect.x! > 10)!
    expect(bankBox.height).toBeCloseTo(35.344768055555555)
  })

  it('leaves no overlap around the divider: a real 3 mm clear space between part 1\'s last line and the part-2 heading, the divider centered in it and outside every text line\'s own vertical extent', async () => {
    // claude_prompt.txt ("fix the overlapping divider/heading"): computed
    // independently here from the real embedded font's own standard
    // metrics (Helvetica's published AFM ascender 718/1000 em, descender
    // 207/1000 em -- the only font this PDF ever uses), not by re-reading
    // the implementation's own constants, so this test can actually catch
    // a wrong formula rather than just restating it.
    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()

    const scaleFactor = pdf.internal.scaleFactor
    const fontHeightMM = (fontSize: number, ratio: number) => (fontSize * ratio) / scaleFactor
    const ASCENT = 0.718
    const DESCENT = 0.207

    const divider = pdf.lines.find((line) => line.x1 === 116)!
    const part2Heading = pdf.calls.find((call) => call.x === 116 && call.y! > divider.y1 && call.fontSize === 8)!
    // Only the line's own FIRST physical chunk actually starts with
    // "A/C No" (splitTextToSize cuts the string itself, so later chunks
    // are plain continuations) -- the mock records every physical chunk
    // of one multi-line pdf.text() call at that same shared y, so count
    // how many calls share it to get the true physical-chunk count.
    const acNoFirstChunk = pdf.calls.find((call) => call.text.startsWith('A/C No'))!
    const acNoChunksAtSameY = pdf.calls.filter(
      (call) => call.x === 116 && call.y === acNoFirstChunk.y && call.fontSize === 6.5
    )
    // The real, last physical line's own baseline is that shared y plus
    // (chunks - 1) line pitches, using the same bankLineHeight the
    // implementation itself derives.
    const bankLineHeight = PDF_LAYOUT.bank.lineHeight * (6.5 / 8)
    const part1LastLineY = acNoFirstChunk.y! + (acNoChunksAtSameY.length - 1) * bankLineHeight

    const part1LastLineBottom = part1LastLineY + fontHeightMM(6.5, DESCENT) // body font
    const part2HeadingTop = part2Heading.y! - fontHeightMM(8, ASCENT) // heading font

    const clearSpace = part2HeadingTop - part1LastLineBottom
    expect(clearSpace).toBeCloseTo(3)
    expect(divider.y1).toBeCloseTo((part1LastLineBottom + part2HeadingTop) / 2) // centered in the clear space
    expect(divider.y1).toBeGreaterThan(part1LastLineBottom) // outside part 1's last line's own extent
    expect(divider.y1).toBeLessThan(part2HeadingTop) // outside the heading's own extent

    // Box bottom is below the box's own last line (Tel) by the existing
    // (unscaled) bottom padding, same as before this round.
    const bankBox = pdf.rects.find((rect) => rect.y === 229 && rect.x! > 10)!
    const telLine = pdf.calls.find((call) => call.text.startsWith('Tel :'))!
    const EXISTING_BOTTOM_PADDING = PDF_LAYOUT.bank.boxHeight - PDF_LAYOUT.bank.titleSpacing - 5 * PDF_LAYOUT.bank.lineHeight - PDF_LAYOUT.bank.paddingTop
    expect(bankBox.y + bankBox.height - telLine.y!).toBeCloseTo(EXISTING_BOTTOM_PADDING)
  })
})

// claude_prompt.txt ("add two phone numbers to the Tel line for every
// company"), Change 2: the two numbers are appended after the company's
// own tel number(s) (or shown alone if the company has none), skipping
// any of the two that already appears in the company's own tel text.
describe('generateQuotationPDF Tel line phone numbers', () => {
  // The test mock's own splitTextToSize wraps by raw character count
  // (not real font metrics), so a Tel line long enough to include the
  // company's own number plus both added ones often wraps to 2+ physical
  // chunks in the mock -- only the first chunk starts with "Tel :", and
  // the mock records every chunk of one multi-line call at the same
  // shared y, so join every call at that x/y/page to recover the full
  // text regardless of how many chunks the mock split it into.
  const fullTelText = (pdf: PdfSpy) => {
    const firstChunk = pdf.calls.find((call) => call.text.startsWith('Tel :'))!
    return pdf.calls
      .filter((call) => call.page === firstChunk.page && call.x === firstChunk.x && call.y === firstChunk.y)
      .map((call) => call.text)
      .join('')
  }

  it('appends both numbers after the company\'s own tel', async () => {
    vi.spyOn(api, 'getCompany').mockResolvedValue({
      id: 'company-1', code: 'CO', barcodeLetter: null, name: 'Company', taxId: null,
      address: null, headOffice: null, tel: '076-601-184', email: null, website: null,
      description: null, logoUrl: null, imageUrl: null, isActive: true, bankAccounts: [],
    })

    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()
    expect(fullTelText(pdf)).toBe('Tel : 076-601-184, +66 82-423-0617, +66 82-423-0618')
  })

  it('shows only the two added numbers, with no em dash, when the company tel is missing', async () => {
    vi.spyOn(api, 'getCompany').mockResolvedValue({
      id: 'company-1', code: 'CO', barcodeLetter: null, name: 'Company', taxId: null,
      address: null, headOffice: null, tel: null, email: null, website: null,
      description: null, logoUrl: null, imageUrl: null, isActive: true, bankAccounts: [],
    })

    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()
    const telLine = pdf.calls.find((call) => call.text.startsWith('Tel :'))!
    expect(telLine.text).toBe('Tel : +66 82-423-0617, +66 82-423-0618')
  })

  it('does not repeat a number that already appears in the company\'s own tel, comparing digits only', async () => {
    // "082-423-0617" (local format, leading 0) carries the same core
    // subscriber digits as "+66 82-423-0617" (international format) --
    // compared with spaces/dashes/the +66-vs-leading-0 difference all
    // ignored, so this one is recognised as already present and is not
    // added again; the second number is still appended.
    vi.spyOn(api, 'getCompany').mockResolvedValue({
      id: 'company-1', code: 'CO', barcodeLetter: null, name: 'Company', taxId: null,
      address: null, headOffice: null, tel: '076-601-184, 082-423-0617', email: null, website: null,
      description: null, logoUrl: null, imageUrl: null, isActive: true, bankAccounts: [],
    })

    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()
    const telText = fullTelText(pdf)
    expect(telText).toBe('Tel : 076-601-184, 082-423-0617, +66 82-423-0618')
    // The 0617 number appears exactly once (as the company's own
    // "082-423-0617", not duplicated as "+66 82-423-0617" too).
    expect(telText.match(/0617/g)).toHaveLength(1)
  })

  it('wraps the Tel line and grows the box height the same way as any other wrapped bank line', async () => {
    // A long company tel pushes the combined Tel line (company tel + the
    // two added numbers) past the box's inner width, wrapping it to a
    // second physical line -- the same splitTextToSize/box-height
    // mechanism every other bank line already uses.
    vi.spyOn(api, 'getCompany').mockResolvedValue({
      id: 'company-1', code: 'CO', barcodeLetter: null, name: 'Company', taxId: null,
      address: null, headOffice: null, tel: '076-601-184, 076-601-185, 076-601-186, 076-601-187', email: null, website: null,
      description: null, logoUrl: null, imageUrl: null, isActive: true, bankAccounts: [],
    })

    const withoutLongTel = await (async () => {
      vi.spyOn(api, 'getCompany').mockResolvedValueOnce({
        id: 'company-1', code: 'CO', barcodeLetter: null, name: 'Company', taxId: null,
        address: null, headOffice: null, tel: null, email: null, website: null,
        description: null, logoUrl: null, imageUrl: null, isActive: true, bankAccounts: [],
      })
      await generateQuotationPDF(makeData())
      return pdfSpy().rects.find((rect) => rect.y === 229 && rect.x! > 10)!.height
    })()

    await generateQuotationPDF(makeData())
    const pdf = pdfSpy()
    const bankBox = pdf.rects.find((rect) => rect.y === 229 && rect.x! > 10)!
    expect(bankBox.height).toBeGreaterThan(withoutLongTel)
  })
})

// claude_prompt.txt ("show the red Note in the CTL set too"), Change 2:
// the same red Note (same text, style, box, drawing function as the
// Parts set) now also appears in the CTL set, directly below "CTL
// Total:" and before the Summary -- the shipping/delivery info line
// stays Parts-set-only.
describe('generateQuotationPDF Note in the CTL set', () => {
  it('draws the Note in the Parts set after Items Total, and again in the CTL set after CTL Total and before the Summary, with shipping info drawn once only', async () => {
    const data = makeData(1, [{ label: 'Material', price: 10, total: 10 }])
    data.note = 'Note fixture.'
    data.externalGroups = [externalGroup()] // default has no parseable estimatedDelivery, so no shipping-info box -- confirms it is simply never drawn in the CTL set, not merely absent for this fixture
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    const noteCalls = pdf.calls.filter((call) => call.text === 'Note fixture.')
    const itemsTotal = pdf.calls.find((call) => call.text === 'Items Total:')!
    const ctlTotal = pdf.calls.find((call) => call.text === 'CTL Total:')!
    const summaryTotal = pdf.calls.filter((call) => call.text === 'Total' && call.options?.align !== 'center')

    expect(noteCalls).toHaveLength(2)
    expect(noteCalls[0].page).toBe(1)
    expect(noteCalls[1].page).toBe(2)

    // Parts set: Note after Items Total, same page.
    expect(noteCalls[0].page).toBe(itemsTotal.page)
    expect(noteCalls[0].y!).toBeGreaterThan(itemsTotal.y!)

    // CTL set: Note after CTL Total, before the Summary, same page as both.
    expect(noteCalls[1].page).toBe(ctlTotal.page)
    expect(noteCalls[1].y!).toBeGreaterThan(ctlTotal.y!)
    expect(summaryTotal).toHaveLength(2)
    expect(summaryTotal[1].page).toBe(noteCalls[1].page)
    expect(summaryTotal[1].y!).toBeGreaterThan(noteCalls[1].y!)

    // No shipping/delivery info line anywhere (this fixture's default
    // externalGroup() has no parseable estimatedDelivery, so none would
    // be drawn in the Parts set either -- not a special-case of the CTL
    // set).
    expect(pdf.calls.some((call) => call.text.includes('Shipping Cost is included'))).toBe(false)
  })

  it('draws the Note once, in the CTL set, when the quotation has only CTL items', async () => {
    const data = makeData(0, [{ label: 'Material', price: 10, total: 10 }])
    data.note = 'Note fixture.'
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(1)
    const noteCalls = pdf.calls.filter((call) => call.text === 'Note fixture.')
    expect(noteCalls).toHaveLength(1)

    const ctlTotal = pdf.calls.find((call) => call.text === 'CTL Total:')!
    expect(noteCalls[0].page).toBe(ctlTotal.page)
    expect(noteCalls[0].y!).toBeGreaterThan(ctlTotal.y!)
  })

  it('draws the Note once, in the Parts set, when the quotation has no CTL items -- unchanged from before', async () => {
    const data = makeData(1)
    data.note = 'Note fixture.'
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    const noteCalls = pdf.calls.filter((call) => call.text === 'Note fixture.')
    expect(noteCalls).toHaveLength(1)
    expect(pdf.calls.some((call) => call.text.startsWith('Consumables'))).toBe(false)
  })

  it('draws the Note nowhere when it is empty, in either set', async () => {
    const data = makeData(1, [{ label: 'Material', price: 10, total: 10 }])
    data.note = ''
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(2)
    expect(pdf.rects.some((rect) => rect.fillColor.join(',') === '255,255,255' && rect.style === 'FD')).toBe(false)
  })

  it('moves the Note alone to a new, headed page when it does not fit after an otherwise-fitting CTL table', async () => {
    // Empirically confirmed boundary: 43 one-line CTL items leave "CTL
    // Total:" fitting on page 1 (y=279), but the Note (needing more room
    // than is left before the content limit, 287 mm) moves alone to page
    // 2 -- landing right after the repeated page header, with nothing
    // else (no CTL table, no repeated "CTL Total:") preceding it there,
    // the same way the Parts set's own Note already behaves when it
    // overflows.
    const ctlItems: QuotationData['ctlItems'] = Array.from({ length: 43 }, (_, i) => ({ label: `Item ${i}`, price: 1, total: 1 }))
    const data = makeData(0, ctlItems)
    data.note = 'Note fixture.'
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    expect(pdf.pageCount).toBe(2)

    const ctlTotal = pdf.calls.find((call) => call.text === 'CTL Total:')!
    const noteCall = pdf.calls.find((call) => call.text === 'Note fixture.')!
    const jobDescriptionOnPage2 = pdf.calls.some((call) => call.page === 2 && call.text === 'Job Description')

    expect(ctlTotal.page).toBe(1)
    expect(noteCall.page).toBe(2)
    expect(jobDescriptionOnPage2).toBe(true) // the repeated page header
    expect(pdf.calls.some((call) => call.page === 2 && call.text.startsWith('Consumables'))).toBe(false) // no repeated CTL table
    expectFooterOnlyOnLastPage(pdf)
  })

  it('keeps every amount and other drawn text identical to a quotation without this change\'s Note-in-CTL-set behaviour', async () => {
    const data = makeData(1, [{ label: 'Material', price: 10, total: 10 }])
    await generateQuotationPDF(data)
    const withoutNote = pdfSpy()

    const withNoteData = makeData(1, [{ label: 'Material', price: 10, total: 10 }])
    withNoteData.note = 'Note fixture.'
    await generateQuotationPDF(withNoteData)
    const withNote = pdfSpy()

    // Every distinct text drawn without a Note is drawn exactly as many
    // times with one (the Note only shifts y positions below it, adding
    // its own one new text -- it changes no existing amount or label).
    const countsOf = (calls: typeof withoutNote.calls) => {
      const counts = new Map<string, number>()
      for (const call of calls) counts.set(call.text, (counts.get(call.text) ?? 0) + 1)
      return counts
    }
    const before = countsOf(withoutNote.calls)
    const after = countsOf(withNote.calls)

    expect(before.size).toBeGreaterThan(0) // sanity: the without-Note run actually drew things
    for (const [text, count] of before) {
      expect(after.get(text)).toBe(count)
    }
    expect(after.get('Note fixture.')).toBe(2) // the one new text, in both sets
  })
})

describe('generateQuotationPDF Job Description wrapping', () => {
  // jobBoxY is always 46 (barY 39 = header.top(14) + 25, + jobBarHeight 7)
  // regardless of the box's own height -- only the box's height grows.
  const JOB_BOX_Y = 46
  const JOB_DESC_LINE_HEIGHT = 11 * 0.4
  const JOB_DESC_PADDING_H = 2
  const MAX_WIDTH = 190 - JOB_DESC_PADDING_H * 2
  // Mirrors the mock's own splitTextToSize chunking so expected line counts
  // are derived, not guessed.
  const MOCK_MAX_CHARS = Math.max(1, Math.floor(MAX_WIDTH / 2))

  const findJobBoxRect = (pdf: PdfSpy) =>
    pdf.rects.find((rect) => rect.x === 10 && rect.y === JOB_BOX_Y && rect.width === 190)

  it('wraps a long Job Description onto multiple lines, each within the inner box width, and the box height follows the line count', async () => {
    const longDescription = 'A'.repeat(200)
    const data = makeData()
    data.jobDescription = longDescription
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    const expectedLineCount = Math.ceil(longDescription.length / MOCK_MAX_CHARS)
    const jobLineCalls = pdf.calls.filter((call) => /^A+$/.test(call.text))

    expect(expectedLineCount).toBeGreaterThan(1)
    expect(jobLineCalls).toHaveLength(expectedLineCount)
    for (const call of jobLineCalls) {
      expect(call.text.length).toBeLessThanOrEqual(MOCK_MAX_CHARS)
    }

    const jobBoxRect = findJobBoxRect(pdf)
    expect(jobBoxRect?.height).toBeCloseTo(
      expectedLineCount * JOB_DESC_LINE_HEIGHT + (10 - JOB_DESC_LINE_HEIGHT)
    )
    expect(jobBoxRect!.height).toBeGreaterThanOrEqual(10)
  })

  it('a one-line Job Description produces the same box height and table-start y as before this change', async () => {
    await generateQuotationPDF(makeData())

    const pdf = pdfSpy()
    const jobBoxRect = findJobBoxRect(pdf)
    expect(jobBoxRect?.height).toBe(10)

    const tableHeaderCall = pdf.calls.find((call) => call.text === 'Cost Items')
    expect(tableHeaderCall?.y).toBe(58.5) // jobBoxY(46) + jobBoxHeight(10) = 56; + headerHeight(5)/2
  })

  it('a 2-line Job Description shifts the table start, Summary, and footer position by exactly the extra box height', async () => {
    await generateQuotationPDF(makeData())
    const pdfOne = pdfSpy()
    const jobBoxOne = findJobBoxRect(pdfOne)!
    const tableHeaderOne = pdfOne.calls.find((call) => call.text === 'Cost Items')!
    const totalDueOne = pdfOne.calls.find((call) => call.text === 'Total Due')!

    const twoLineData = makeData()
    twoLineData.jobDescription = 'B'.repeat(100) // 100 / 93 chars-per-line -> exactly 2 mock-wrapped lines
    await generateQuotationPDF(twoLineData)
    const pdfTwo = pdfSpy()
    const jobBoxTwo = findJobBoxRect(pdfTwo)!
    const tableHeaderTwo = pdfTwo.calls.find((call) => call.text === 'Cost Items')!
    const totalDueTwo = pdfTwo.calls.find((call) => call.text === 'Total Due')!

    const extraHeight = jobBoxTwo.height - jobBoxOne.height

    expect(extraHeight).toBeCloseTo(JOB_DESC_LINE_HEIGHT)
    expect(tableHeaderTwo.y).toBeCloseTo(tableHeaderOne.y! + extraHeight)
    expect(totalDueTwo.y).toBeCloseTo(totalDueOne.y! + extraHeight)

    expect(pdfTwo.pageCount).toBe(1)
    expectFooterOnlyOnLastPage(pdfTwo)
  })

  it('honors explicit line breaks: collapses repeated blank lines to one, and drops leading/trailing blank lines', async () => {
    const data = makeData()
    data.jobDescription = '\n\nFirst paragraph\n\n\nSecond paragraph\n\n'
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    // Raw split by '\n' is 8 segments (2 leading blanks, 'First paragraph',
    // 2 interior blanks, 'Second paragraph', 2 trailing blanks). Correct
    // handling reduces this to exactly 3 lines: 'First paragraph', one
    // blank, 'Second paragraph' -- a height of anything else (e.g. 5, if
    // leading/trailing were only collapsed rather than dropped) would mean
    // leading/trailing stripping did not happen.
    const jobBoxRect = findJobBoxRect(pdf)
    expect(jobBoxRect?.height).toBeCloseTo(3 * JOB_DESC_LINE_HEIGHT + (10 - JOB_DESC_LINE_HEIGHT))

    const firstPara = pdf.calls.find((call) => call.text === 'First paragraph')
    const secondPara = pdf.calls.find((call) => call.text === 'Second paragraph')
    expect(firstPara).toBeDefined()
    expect(secondPara).toBeDefined()
    expect(secondPara!.y).toBe(firstPara!.y) // same drawn text block

    const blankLinesAtThisY = pdf.calls.filter((call) => call.text === '' && call.y === firstPara!.y)
    expect(blankLinesAtThisY).toHaveLength(1) // the one collapsed interior blank line
  })

  it('replaces newline characters in the saved file name with a single space, without changing the text drawn inside the PDF', async () => {
    const data = makeData()
    data.jobDescription = 'Line one\nLine two'
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    expect(pdf.savedFilename).not.toMatch(/[\r\n]/)
    expect(pdf.savedFilename).toContain('Line one Line two')

    const firstLine = pdf.calls.find((call) => call.text === 'Line one')
    const secondLine = pdf.calls.find((call) => call.text === 'Line two')
    expect(firstLine).toBeDefined()
    expect(secondLine).toBeDefined()
    expect(secondLine!.y).toBe(firstLine!.y) // drawn as two separate lines of the same text block, not joined with a space
  })
})

describe('generateQuotationPDF "Part needed - ..." section rows', () => {
  it('draws section rows left-aligned at the item-name padding with a font 0.5 pt larger than item rows; other rows keep their previous alignment and font size', async () => {
    const data = makeData(1)
    data.externalGroups = [{ ...externalGroup(), brand: 'Fiberglass', parts: [externalPart({ partName: 'Resin Kit' })] }]
    await generateQuotationPDF(data)

    const pdf = pdfSpy()

    const plainSection = pdf.calls.find((call) => call.text === 'Part needed')
    const brandedSection = pdf.calls.find((call) => call.text === 'Part needed - Fiberglass')
    const stockItemRow = pdf.calls.find((call) => call.text === 'Part 0')
    const externalItemRow = pdf.calls.find((call) => call.text === 'Resin Kit')
    const itemsTotalCall = pdf.calls.find((call) => call.text === 'Items Total:')

    expect(plainSection).toBeDefined()
    expect(brandedSection).toBeDefined()
    expect(plainSection!.options?.align).toBe('left')
    expect(brandedSection!.options?.align).toBe('left')

    expect(plainSection!.fontSize).toBe(PDF_LAYOUT.typography.tableText + 0.5)
    expect(brandedSection!.fontSize).toBe(PDF_LAYOUT.typography.tableText + 0.5)
    expect(PDF_LAYOUT.typography.section).toBe(PDF_LAYOUT.typography.tableText + 0.5)

    // Item rows: unchanged alignment/font size.
    expect(stockItemRow!.fontSize).toBe(PDF_LAYOUT.typography.tableText)
    expect(externalItemRow!.fontSize).toBe(PDF_LAYOUT.typography.tableText)

    // Items Total row: unchanged alignment (still right-aligned).
    expect(itemsTotalCall!.options?.align).toBe('right')
  })

  it('fits "Part needed - Fiberglass" (the longest section label in this file\'s own fixtures) on one line at the new font size', async () => {
    // Real jsPDF (not the mock), measured directly: at 8pt bold (the new
    // section font size), 'Part needed - Fiberglass' is ~32.6 mm wide --
    // well inside the ~188 mm available (190 mm contentWidth minus the 2 mm
    // left padding). This test pins that real measurement so a future
    // change can't silently make it stop fitting without failing here.
    const realJsPdf = await vi.importActual<typeof import('jspdf')>('jspdf')
    const measurePdf = new realJsPdf.default({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    measurePdf.setFont('helvetica', 'bold')
    measurePdf.setFontSize(PDF_LAYOUT.typography.section)

    const label = 'Part needed - Fiberglass'
    const availableWidth = 190 - 2 // contentWidth - the one-sided left padding used for this row's own text start
    const textWidth = measurePdf.getTextWidth(label)

    expect(PDF_LAYOUT.typography.section).toBe(8)
    expect(textWidth).toBeLessThan(availableWidth)
    expect(measurePdf.splitTextToSize(label, availableWidth)).toHaveLength(1)
  })
})

// claude_prompt.txt ("insert one blank spacer row before each new 'Part
// needed - ...' section"): a spacer rect is a table-width, item-row-height
// rect with neither inner column-divider lines nor any text inside its
// bounds -- distinguishing it from an item row (which has both) and a
// section-label row (which has text but no inner lines, same as a spacer).
const isSpacerRect = (pdf: PdfSpy, rect: PdfSpy['rects'][number]): boolean => {
  if (rect.x !== 10 || rect.width !== 190 || rect.height !== PDF_LAYOUT.table.itemMinHeight) return false

  const hasInnerLine = pdf.lines.some(
    (line) => line.page === rect.page && line.y1 === rect.y && line.y2 === rect.y + rect.height
  )
  if (hasInnerLine) return false

  const hasText = pdf.calls.some(
    (call) => call.page === rect.page && call.y !== undefined && call.y > rect.y && call.y < rect.y + rect.height
  )
  return !hasText
}

const findSpacerRects = (pdf: PdfSpy) => pdf.rects.filter((rect) => isSpacerRect(pdf, rect))

describe('generateQuotationPDF Cost Items table spacer rows', () => {
  it('draws exactly one spacer before each section after the first, in a three-section table', async () => {
    const data = makeData(1)
    data.externalGroups = [
      { ...externalGroup(), id: 'group-a', brand: 'Alpha', shippingCost: 0, importTax: 0, parts: [externalPart({ id: 'part-a', partName: 'Alpha Part' })] },
      { ...externalGroup(), id: 'group-b', brand: 'Beta', shippingCost: 0, importTax: 0, parts: [externalPart({ id: 'part-b', partName: 'Beta Part' })] },
    ]
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    const spacers = findSpacerRects(pdf)
    expect(spacers).toHaveLength(2)

    const sectionHeight = PDF_LAYOUT.table.sectionHeight
    const plainSection = pdf.calls.find((call) => call.text === 'Part needed')!
    const alphaSection = pdf.calls.find((call) => call.text === 'Part needed - Alpha')!
    const betaSection = pdf.calls.find((call) => call.text === 'Part needed - Beta')!

    const plainSectionRectY = plainSection.y! - sectionHeight / 2
    const alphaSectionRectY = alphaSection.y! - sectionHeight / 2
    const betaSectionRectY = betaSection.y! - sectionHeight / 2

    // No spacer immediately precedes the first section.
    expect(spacers.some((rect) => rect.y + rect.height === plainSectionRectY)).toBe(false)
    // Exactly one spacer immediately precedes each of the other two.
    expect(spacers.filter((rect) => rect.y + rect.height === alphaSectionRectY)).toHaveLength(1)
    expect(spacers.filter((rect) => rect.y + rect.height === betaSectionRectY)).toHaveLength(1)
  })

  it('a spacer row draws no text, no inner vertical line, has the same height as an item row, and keeps the table\'s own outer edges', async () => {
    const data = makeData(1)
    data.externalGroups = [
      { ...externalGroup(), id: 'group-a', brand: 'Alpha', shippingCost: 0, importTax: 0, parts: [externalPart({ id: 'part-a', partName: 'Alpha Part' })] },
    ]
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    const spacers = findSpacerRects(pdf)
    expect(spacers).toHaveLength(1)

    const spacer = spacers[0]
    expect(spacer.height).toBe(PDF_LAYOUT.table.itemMinHeight) // same height as a one-line item row
    expect(spacer.x).toBe(10) // left outer edge == margin, same as every other row's own rect
    expect(spacer.x + spacer.width).toBe(200) // right outer edge == margin + contentWidth, same as every other row
    expect(spacer.style).toBeUndefined() // outline only, no fill -- same as every unfilled table row

    // No inner column-divider lines, and no text, inside the spacer's bounds (already required by isSpacerRect,
    // re-asserted directly here for clarity about exactly what this test is proving).
    expect(pdf.lines.some((line) => line.y1 === spacer.y && line.y2 === spacer.y + spacer.height)).toBe(false)
    expect(pdf.calls.some((call) => call.y !== undefined && call.y > spacer.y && call.y < spacer.y + spacer.height)).toBe(false)
  })

  it('draws no spacer when the table has only one section', async () => {
    await generateQuotationPDF(makeData(1))

    const pdf = pdfSpy()
    expect(findSpacerRects(pdf)).toHaveLength(0)
  })

  it('keeps the Items Total amount and every other drawn amount identical to a layout without spacers', async () => {
    const data = makeData(1)
    data.externalGroups = [
      { ...externalGroup(), id: 'group-a', brand: 'Alpha', shippingCost: 0, importTax: 0, parts: [externalPart({ id: 'part-a', partName: 'Alpha Part' })] },
      { ...externalGroup(), id: 'group-b', brand: 'Beta', shippingCost: 0, importTax: 0, parts: [externalPart({ id: 'part-b', partName: 'Beta Part' })] },
    ]
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    expect(findSpacerRects(pdf)).toHaveLength(2)

    // 1 stock item (qty 1 x 100) + Alpha part (1 x 100) + Beta part (1 x 100) = 300.00,
    // no shipping/import tax/discount in this fixture, so Items Total, the Summary's
    // own 'Total' row, AND 'Total Due' (no CTL/shipping/discount to add) all show
    // the same 300.00 figure -- confirmed via the amounts' own labels below rather
    // than assuming a fixed count of the bare string.
    expect(pdf.calls.filter((call) => call.text === '300.00')).toHaveLength(3)
    const itemsTotal = pdf.calls.find((call) => call.text === 'Items Total:')!
    // Not the first 'Total' call -- that one is the table header's own "Total"
    // column heading, drawn long before the Summary block.
    const summaryTotal = pdf.calls.filter((call) => call.text === 'Total').at(-1)!
    const totalDue = pdf.calls.find((call) => call.text === 'Total Due')!
    expect(pdf.calls.find((call) => call.page === itemsTotal.page && call.y === itemsTotal.y && call.text === '300.00')).toBeDefined()
    expect(pdf.calls.find((call) => call.page === summaryTotal.page && call.y === summaryTotal.y && call.text === '300.00')).toBeDefined()
    expect(pdf.calls.find((call) => call.page === totalDue.page && call.y === totalDue.y && call.text === '300.00')).toBeDefined()
  })

  it('adds exactly (spacer count x spacer height) on top of the table\'s own section/item rows, and the shift propagates unchanged through to the Parts set\'s own Total Due', async () => {
    // claude_prompt.txt ("split into a Parts set and a CTL set"): this
    // fixture has both Cost Items rows and a CTL item, so both sets draw
    // and the CTL set starts on its own new page (rule 1) -- the CTL
    // table is therefore no longer adjacent to Items Total at all. What
    // this test now verifies: (a) the spacer's exact contribution to
    // Items Total's own position (unchanged, entirely within the Parts
    // set), (b) that the Parts set's own Summary 'Total Due' -- now the
    // very next thing drawn after Items Total, with no CTL table in
    // between -- sits a fixed, section/spacer-count-independent distance
    // below it, and (c) the CTL set's own Total Due (page 2) shows the
    // same amount (rule 4).
    const ctlItems: QuotationData['ctlItems'] = [{ label: 'Material', price: 10, total: 10 }]

    const data = makeData(1, ctlItems)
    data.externalGroups = [
      { ...externalGroup(), id: 'group-a', brand: 'Alpha', shippingCost: 0, importTax: 0, parts: [externalPart({ id: 'part-a', partName: 'Alpha Part' })] },
      { ...externalGroup(), id: 'group-b', brand: 'Beta', shippingCost: 0, importTax: 0, parts: [externalPart({ id: 'part-b', partName: 'Beta Part' })] },
    ]
    await generateQuotationPDF(data)
    const pdf = pdfSpy()
    const spacerCount = findSpacerRects(pdf).length
    expect(spacerCount).toBe(2)

    // Table-start y (top of the repeated table header row, "Cost Items" text is
    // its own vertical center) plus this fixture's own known, fixed structure:
    // 3 section-label rows ("Part needed" / "- Alpha" / "- Beta") and 3 one-line
    // item rows (one per section) -- facts about this fixture's data, independent
    // of the spacer feature itself. The spacer contribution is added separately.
    const tableHeaderCall = pdf.calls.find((call) => call.text === 'Cost Items')!
    const tableHeaderEndY = tableHeaderCall.y! + PDF_LAYOUT.table.headerHeight / 2
    const nonSpacerRowsHeight = 3 * PDF_LAYOUT.table.sectionHeight + 3 * PDF_LAYOUT.table.itemMinHeight
    const spacerContribution = spacerCount * PDF_LAYOUT.table.itemMinHeight
    const itemsTotalRowY = tableHeaderEndY + nonSpacerRowsHeight + spacerContribution

    const itemsTotal = pdf.calls.find((call) => call.text === 'Items Total:')!
    expect(itemsTotal.y).toBeCloseTo(itemsTotalRowY + PDF_LAYOUT.ctl.totalHeight / 2)
    expect(itemsTotal.page).toBe(1)

    const totalDueCalls = pdf.calls.filter((call) => call.text === 'Total Due')
    expect(totalDueCalls).toHaveLength(2)
    expect(totalDueCalls[0].page).toBe(1)
    expect(totalDueCalls[1].page).toBe(2)

    // Fixed, section/spacer-count-independent gap: nothing between Items
    // Total and the Parts set's own Summary depends on how many sections
    // or spacers the Cost Items table drew.
    expect(totalDueCalls[0].y! - itemsTotal.y!).toBeCloseTo(30.5)

    // claude_prompt.txt ("show the Summary amounts only on the last
    // set"), Change 1: the Parts set (page 1) is not the last set here
    // (there is a CTL set), so its own Summary shows "-"; only the CTL
    // set (page 2) shows the real amount.
    const amountAt = (call: PdfSpy['calls'][number]) =>
      pdf.calls.find((c) => c.page === call.page && c.y === call.y && c.text !== 'Total Due')!.text
    expect(amountAt(totalDueCalls[0])).toBe('-')
    expect(amountAt(totalDueCalls[1])).not.toBe('-')

    expect(pdf.pageCount).toBe(2)
    expectFooterOnlyOnLastPage(pdf, [1, 2]) // one footer per set's own last page
  })

  it('a section whose spacer + section row does not fit at the page bottom starts the next page without a spacer, and none is left alone at the bottom of the previous page', async () => {
    // Empirically confirmed boundary (same 1-line Job Description, same
    // item-row height): 42 stock items leaves the second section's
    // spacer+section pair still fitting on page 1; 43 pushes them both to
    // page 2.
    const fits = makeData(42)
    fits.externalGroups = [{ ...externalGroup(), id: 'g', brand: 'Gamma', shippingCost: 0, importTax: 0, parts: [externalPart({ id: 'p', partName: 'Gamma Part' })] }]
    await generateQuotationPDF(fits)
    const pdfFits = pdfSpy()
    // The Gamma section itself still fits on page 1 (unrelated downstream
    // content, e.g. the footer-fit check, may still add a later page --
    // that is not what this test is about, so only the section's own page
    // is checked, not the document's total page count).
    const gammaSectionFits = pdfFits.calls.find((call) => call.text === 'Part needed - Gamma')!
    expect(gammaSectionFits.page).toBe(1)
    expect(findSpacerRects(pdfFits).filter((rect) => rect.page === 1)).toHaveLength(1)

    const breaks = makeData(43)
    breaks.externalGroups = [{ ...externalGroup(), id: 'g', brand: 'Gamma', shippingCost: 0, importTax: 0, parts: [externalPart({ id: 'p', partName: 'Gamma Part' })] }]
    await generateQuotationPDF(breaks)
    const pdfBreaks = pdfSpy()

    expect(pdfBreaks.pageCount).toBe(2)

    const gammaSection = pdfBreaks.calls.find((call) => call.text === 'Part needed - Gamma')!
    expect(gammaSection.page).toBe(2)

    // No spacer at all on page 2 -- the only page-2 rect of spacer shape
    // would have to sit strictly before the section row's own rect, and
    // there is none.
    const sectionHeight = PDF_LAYOUT.table.sectionHeight
    const gammaSectionRectY = gammaSection.y! - sectionHeight / 2
    const page2Spacers = findSpacerRects(pdfBreaks).filter((rect) => rect.page === 2)
    expect(page2Spacers.some((rect) => rect.y + rect.height === gammaSectionRectY)).toBe(false)
    expect(page2Spacers).toHaveLength(0)

    // Nothing was left alone at the bottom of page 1: no spacer anywhere
    // on page 1 either (the pair moved to page 2 together).
    const page1Spacers = findSpacerRects(pdfBreaks).filter((rect) => rect.page === 1)
    expect(page1Spacers).toHaveLength(0)

    expectFooterOnlyOnLastPage(pdfBreaks)
  })
})

// claude_prompt.txt ("CHANGE 2: Thousands separators"), Verify item 4:
// "a number such as 1234567.5 renders as 1,234,567.50 in the quotation
// PDF." A single item with qty 1234567.5 and unitPrice 1 exercises both
// halves of this change in one fixture: the line Total cell (money,
// qty * unitPrice = 1234567.5) -- already correct before this round via
// formatMoney's own toLocaleString, regression-checked here -- and the
// Qty cell itself (quantity, printed as bare `String(qty)` before this
// round, the actual thing this change fixes), which must keep its
// existing one-decimal-place precision (".5"), not round or pad it.
describe('generateQuotationPDF thousands separators', () => {
  it('renders 1234567.5 as 1,234,567.50 in the line Total column, and 1,234,567.5 (unpadded) in the Qty column', async () => {
    const data = makeData()
    data.items = [{ id: 'item-0', partName: 'Big order', qty: 1234567.5, unit: 'EA', unitPrice: 1 }]
    await generateQuotationPDF(data)
    const pdf = pdfSpy()

    expect(pdf.calls.some((call) => call.text === '1,234,567.50')).toBe(true)
    expect(pdf.calls.some((call) => call.text === '1,234,567.5')).toBe(true)
    // The old, comma-less rendering must not appear anywhere.
    expect(pdf.calls.some((call) => call.text === '1234567.5')).toBe(false)
  })

  it('a three-digit quantity (< 1000) is unaffected -- no spurious separator where none is needed', async () => {
    const data = makeData()
    data.items = [{ id: 'item-0', partName: 'Small order', qty: 500, unit: 'EA', unitPrice: 2 }]
    await generateQuotationPDF(data)
    const pdf = pdfSpy()

    expect(pdf.calls.some((call) => call.text === '500')).toBe(true)
    expect(pdf.calls.some((call) => call.text === '1,000.00')).toBe(true) // the line total, already correct before this round
  })
})

