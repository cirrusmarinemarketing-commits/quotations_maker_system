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
    calls: { page: number; text: string; y?: number; options?: Record<string, unknown>; fontSize: number }[] = []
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

    text(value: string | string[], _x?: number, y?: number, options?: Record<string, unknown>) {
      const lines = Array.isArray(value) ? value : [value]
      lines.forEach((text) => this.calls.push({ page: this.currentPage, text: String(text), y, options, fontSize: this.fontSize }))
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
  calls: { page: number; text: string; y?: number; options?: Record<string, unknown>; fontSize: number }[]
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

const expectFooterOnlyOnLastPage = (pdf: PdfSpy) => {
  for (const marker of footerStrings) {
    const calls = pdf.calls.filter((call) => call.text.includes(marker))
    expect(calls).toHaveLength(1)
    expect(calls[0].page).toBe(pdf.pageCount)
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
    expect(pdf.calls.filter((call) => call.text === '108.35')).toHaveLength(2)
    expect(totalCtl).toBeDefined()
    expect(totalCtlIndex).toBeGreaterThan(totalIndex)
    expect(totalCtlIndex).toBeLessThan(totalDiscountIndex)
    expect(pdf.calls.filter((call) => call.text === '53.50' && call.y === totalCtl?.y)).toHaveLength(1)

    await generateQuotationPDF(makeData(1))
    const withoutCtl = pdfSpy()
    expect(withoutCtl.calls.some((call) => call.text === 'Total CTL')).toBe(false)
    expect(withoutCtl.rects.some((rect) => rect.width === 62 && rect.height === 25 && rect.style === 'FD')).toBe(true)
  })

  it('keeps the 9-item, 7-line CTL-note sample on one page with a one-line red note', async () => {
    const ctlItems: QuotationData['ctlItems'] = [
      { label: 'Material', price: 10, total: 10 },
      { label: 'Labour', price: 20, total: 20, note: 'one\ntwo\nthree\nfour\nfive\nsix\nseven' },
    ]
    const data = makeData(9, ctlItems)
    data.note = 'One-line note.'
    await generateQuotationPDF(data)

    const pdf = pdfSpy()
    const totalDue = pdf.calls.find((call) => call.text === 'Total Due')!
    expect(pdf.pageCount).toBe(1)
    expect(totalDue.y! + 7.5).toBe(202.5)
    expectFooterOnlyOnLastPage(pdf)
  })

  it('repeats the table header if Items Total moves to a new page', async () => {
    await generateQuotationPDF(makeData(44))

    const pdf = pdfSpy()
    const itemsTotal = pdf.calls.find((call) => call.text === 'Items Total:')
    expect(itemsTotal?.page).toBeGreaterThan(1)
    expect(itemsTotal?.y).toBe(64)
    expect(pdf.calls.some((call) => call.page === itemsTotal?.page && call.text === 'Cost Items')).toBe(true)
  })

  it('keeps footer text at the same 204 mm top and bank box bottom within 289 mm', async () => {
    await generateQuotationPDF(makeData())

    const pdf = pdfSpy()
    const preparedBy = pdf.calls.find((call) => call.text === 'Prepared by')
    const paymentTerms = pdf.calls.find((call) => call.text === 'Payment Terms:')
    const paymentLine = pdf.calls.find((call) => call.text.startsWith('- Full payment'))
    const remarks = pdf.calls.find((call) => call.text === 'Remarks:')
    const firstRemark = pdf.calls.find((call) => call.text.startsWith('- This quotation'))
    const bankHeading = pdf.calls.find((call) => call.text === 'Bank Information:')
    const lastBankLine = pdf.calls.find((call) => call.text.startsWith('Tel :'))
    const bankBox = pdf.rects.find((rect) => rect.width === 190 && rect.height === PDF_LAYOUT.bank.boxHeight)

    expect(PDF_LAYOUT.footer.height).toBe(85)
    expect(PDF_LAYOUT.footer.bottomMargin).toBe(8)
    expect(preparedBy?.y).toBe(204)
    expect(paymentTerms?.y).toBe(204)
    expect(paymentLine?.y).toBe(209)
    expect(remarks?.y).toBe(213)
    expect(firstRemark?.y).toBe(218)
    expect(bankHeading?.y).toBe(262)
    expect(lastBankLine?.y).toBe(284.5)
    expect(bankBox?.y! + bankBox!.height).toBe(287)
    expect(bankBox?.y! + bankBox!.height).toBeLessThanOrEqual(289)
  })

  it('draws the footer only on the last of several content pages', async () => {
    await generateQuotationPDF(makeData(100))

    expect(pdfSpy().pageCount).toBeGreaterThan(1)
    expectFooterOnlyOnLastPage(pdfSpy())
  })

  it('adds a headed final page when the summary reaches into the footer area', async () => {
    await generateQuotationPDF(makeData(21))

    expect(pdfSpy().pageCount).toBe(2)
    expect(pdfSpy().calls.some((call) => call.page === 1 && call.text === 'Total Due')).toBe(true)
    expect(pdfSpy().calls.some((call) => call.page === 2 && call.text === 'Job Description')).toBe(true)
    expect(pdfSpy().calls.some((call) => call.page === 2 && call.text === 'Total Due')).toBe(false)
    expect(pdfSpy().calls.some((call) => call.page === 2 && call.text === 'Items Total:')).toBe(false)
    expectFooterOnlyOnLastPage(pdfSpy())
  })

  it('sizes Labour note rows from the one-line summary and seven day descriptions', async () => {
    const note = formatLabourNote(20, 3, Array.from({ length: 7 }, (_, index) => `Day ${index + 1} description`))
    await generateQuotationPDF(makeData(0, [{ label: 'Labour Cost Estimation', price: 100, total: 107, note }]))

    const pdf = pdfSpy()
    const noteRow = pdf.rects.find((rect) => rect.x === 10 && rect.y === 71 && rect.width === 190 && rect.height > 5 && rect.height < 30)
    const noteTextCalls = pdf.calls.filter((call) => typeof call.options?.lineHeightFactor === 'number')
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
      const noteRow = pdf.rects.find((rect) => rect.x === 10 && rect.y === 71 && rect.width === 190 && rect.height < 20)
      const noteTextCalls = pdf.calls.filter((call) => typeof call.options?.lineHeightFactor === 'number')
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
    expect(pdf.rects.some((rect) => rect.x === 10 && rect.y === 71 && rect.width === 190 && rect.height > 0 && rect.height < 5)).toBe(false)
    expect(pdf.rects.some((rect) => rect.x === 10 && rect.y === 71 && rect.width === 190 && rect.height === PDF_LAYOUT.ctl.totalHeight)).toBe(true)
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

  it('adds exactly (spacer count x spacer height) on top of the table\'s own section/item rows, and the shift propagates unchanged through the CTL table and Summary to Total Due', async () => {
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

    // Nothing between Items Total and the CTL table / Summary depends on the Cost
    // Items table's own section/spacer count, so these gaps are fixed constants --
    // asserting them here confirms the shift propagates downstream undistorted.
    const ctlBar = pdf.calls.find((call) => call.text === 'Consumables / Transportation / Labour Cost (CTL Cost)')!
    expect(ctlBar.y! - itemsTotal.y!).toBeCloseTo(5.5)

    const totalDue = pdf.calls.find((call) => call.text === 'Total Due')!
    expect(totalDue.y! - itemsTotal.y!).toBeCloseTo(46.5)

    expect(pdf.pageCount).toBe(1)
    expectFooterOnlyOnLastPage(pdf)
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
