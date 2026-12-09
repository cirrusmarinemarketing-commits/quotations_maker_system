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
    calls: { page: number; text: string; y?: number; options?: Record<string, unknown> }[] = []
    rects: { page: number; x: number; y: number; width: number; height: number; style?: string; fillColor: number[] }[] = []
    fillColor: number[] = []
    fontSize = 0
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
      lines.forEach((text) => this.calls.push({ page: this.currentPage, text: String(text), y, options }))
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
    line() {}
    save() {}
  }

  return { default: JsPdfSpy }
})

import { generateQuotationPDF } from './generateQuotationPDF'

type PdfSpy = {
  pageCount: number
  internal: { scaleFactor: number }
  calls: { page: number; text: string; y?: number; options?: Record<string, unknown> }[]
  rects: { page: number; x: number; y: number; width: number; height: number; style?: string; fillColor: number[] }[]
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

