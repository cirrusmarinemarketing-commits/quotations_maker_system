import { CTL_CONFIG, type LabourStaffCounts } from './ctlConfig'
import type { CtlItemKey } from './quotationPdfConfig'

export type CtlPriceRow = {
  price: number
  priceOverridden?: boolean
  days: number
  ratePerDay: number
  workingHoursPerDay: number
}

export type CtlPriceContext = {
  staffCounts: LabourStaffCounts
  workDays: number
  location: string
}

export function restoreCtlPriceState(saved?: { price?: number; priceOverridden?: boolean }): {
  price: number
  priceOverridden?: boolean
} {
  if (!saved) return { price: 0, priceOverridden: false }

  return {
    price: saved.price ?? 0,
    ...(typeof saved.priceOverridden === 'boolean' ? { priceOverridden: saved.priceOverridden } : {}),
  }
}

export function saveCtlPriceState<T extends CtlPriceRow>(row: T, price: number, total: number): T & {
  price: number
  total: number
} {
  return { ...row, price, total }
}

export function calculateCtlBasePrice(
  key: CtlItemKey,
  row: CtlPriceRow,
  context: CtlPriceContext,
): number {
  const staffCount = Object.values(context.staffCounts).reduce((sum, count) => sum + count, 0)
  const labourRateTotal = CTL_CONFIG.labour.rates.reduce(
    (sum, item) => sum + item.rate * (context.staffCounts[item.key] || 0),
    0,
  )

  if (key === 'consumable') return staffCount * CTL_CONFIG.consum.ratePerPersonPerDay * context.workDays
  if (key === 'traveling') {
    if (context.location === 'Boat Lagoon' || context.location === 'Royal Phuket Marina') return 0
    return labourRateTotal * context.workDays
  }
  if (key === 'gasoline') return row.ratePerDay * row.days
  if (key === 'labour') return labourRateTotal * row.workingHoursPerDay * context.workDays
  return row.price
}

export function getEffectiveCtlBasePrice(
  key: CtlItemKey,
  row: CtlPriceRow,
  context: CtlPriceContext,
): number {
  // Missing marker means a legacy saved value. Preserve it until an input
  // affecting that formula changes; new and explicitly calculated rows use
  // priceOverridden: false and follow the current formula.
  if (row.priceOverridden === true || row.priceOverridden === undefined) return row.price
  return calculateCtlBasePrice(key, row, context)
}

export function parseManualCtlPrice(value: string): number | null {
  if (value.trim() === '') return null
  const price = Number(value)
  return Number.isFinite(price) && price >= 0 ? price : null
}
