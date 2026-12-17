import { describe, expect, it } from 'vitest'
import type { ExternalGroup, ExternalPart } from './externalPartsAllocation'
import { buildQuotationRows, computeQuotationTotals } from './quotationRows'

const makePart = (
  overrides: Partial<ExternalPart> = {}
): ExternalPart => ({
  id: 'part',
  partName: 'Bearing',
  qty: 1,
  unit: 'EA',
  unitCost: 1,
  markupPercent: 0,
  unitPrice: 10,
  unitWeight: 1,
  hasStockPortion: false,
  stockQty: 0,
  unitCostTHB: 1,
  importTaxPercent: 0,
  importTaxAmount: 0,
  ...overrides,
})

const makeGroup = (
  parts: ExternalPart[],
  overrides: Partial<ExternalGroup> = {}
): ExternalGroup => ({
  id: 'group',
  sourceType: 'import',
  sourceName: 'Supplier',
  supplierId: null,
  brand: '',
  country: '',
  parts,
  shippingCost: 0,
  importTax: 0,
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
  ...overrides,
})

const externalRows = (groups: ExternalGroup[]) =>
  buildQuotationRows([], groups, 'A').pdfRows.filter((row) => row.kind === 'external-part')

describe('buildQuotationRows external part merge keys', () => {
  it('merges equal normalized names, units, and cent prices in first-seen order', () => {
    const rows = externalRows([makeGroup([
      makePart({
        id: 'first',
        partName: '  Bearing ',
        qty: 2,
        unit: 'EA',
        unitPrice: 10,
        hasStockPortion: true,
        stockQty: 1,
      }),
      makePart({ id: 'second', partName: 'bearing', qty: 3, unit: 'EA', unitPrice: 10 }),
      makePart({ id: 'third', partName: 'Bearing', qty: 1, unit: 'EA', unitPrice: 20 }),
      makePart({ id: 'fourth', partName: 'Bearing', qty: 4, unit: 'SET', unitPrice: 10 }),
    ])])

    expect(rows.map((row) => row.kind === 'external-part' && row.part.id)).toEqual([
      'first', 'third', 'fourth',
    ])
    expect(rows.map((row) => row.kind === 'external-part' && [row.part.qty, row.part.quotationQty])).toEqual([
      [5, 4], [1, 1], [4, 4],
    ])
    expect(rows.map((row) => row.kind === 'external-part' && row.part.unitPrice)).toEqual([10, 20, 10])
  })

  it('keeps displayed part amounts aligned with the pre-discount Summary Total, including shipping and import tax rows', () => {
    const groups = [
      makeGroup([
        makePart({ id: 'one', partName: 'Bearing', qty: 1, unitPrice: 10 }),
        makePart({ id: 'two', partName: 'bearing', qty: 1, unitPrice: 20 }),
        makePart({ id: 'three', partName: ' Bearing ', qty: 1, unitPrice: 10 }),
      makePart({ id: 'four', partName: 'Bearing', qty: 1, unit: 'SET', unitPrice: 7 }),
      ], { shippingCost: 5, importTax: 3 }),
    ]
    const rows = buildQuotationRows([], groups, 'A').pdfRows
    const totals = computeQuotationTotals([], groups, 0, 0, 'A')
    const displayedAmount = rows.reduce((sum, row) => {
      if (row.kind === 'external-part') return sum + row.part.quotationQty * row.part.unitPrice
      if (row.kind === 'external-shipping' || row.kind === 'import-tax') return sum + row.amount
      return sum
    }, 0)

    expect(rows.filter((row) => row.kind === 'external-part')).toHaveLength(3)
    expect(totals.partsSubtotal + totals.shippingTotal + totals.importTaxTotal).toBe(55.35)
    expect(displayedAmount).toBe(55.35)
  })
})
