import { describe, expect, it } from 'vitest'
import { computeCtlTotal } from './quotationPdfConfig'
import {
  calculateCtlBasePrice,
  getEffectiveCtlBasePrice,
  parseManualCtlPrice,
  restoreCtlPriceState,
  saveCtlPriceState,
} from './ctlPricing'
import { DEFAULT_LABOUR_STAFF } from './ctlConfig'
import { hasPartOrLabour } from '../quotationSaveValidation'

const baseRow = {
  price: 0,
  ratePerDay: 0,
  days: 1,
  workingHoursPerDay: 8,
}

describe('computeCtlTotal', () => {
  it.each([
    [1900, 2033],
    [7500, 8025],
    [15200, 16264],
    [3200, 3424],
    [4000, 4280],
    [4800, 5136],
    [6400, 6848],
    [300, 321],
    [600, 642],
  ])('calculates exact VAT for %s', (price, expected) => {
    expect(computeCtlTotal(price)).toBe(expected)
  })

  it('keeps ceiling-to-satang behavior when VAT has fractional satang', () => {
    expect(computeCtlTotal(0.01)).toBe(0.02)
    expect(computeCtlTotal(1.15)).toBe(1.24)
  })
})

describe('CTL base price calculation', () => {
  const staffCounts = {
    ...DEFAULT_LABOUR_STAFF,
    staff400: 1,
    teamLeader800: 1,
  }
  const context = { staffCounts, workDays: 2, location: 'Chalong' }

  it('matches the Excel Chalong example', () => {
    const prices = [
      calculateCtlBasePrice('consumable', baseRow, context),
      calculateCtlBasePrice('traveling', baseRow, context),
      calculateCtlBasePrice('gasoline', { ...baseRow, ratePerDay: 500, days: 2 }, context),
      calculateCtlBasePrice('labour', baseRow, context),
    ]

    expect(prices).toEqual([1200, 2400, 1000, 19200])
    expect(prices.reduce((sum, price) => sum + computeCtlTotal(price), 0)).toBe(25466)
  })

  it.each(['Boat Lagoon', 'Royal Phuket Marina'])('sets Traveling to zero at %s', (location) => {
    expect(calculateCtlBasePrice('traveling', baseRow, { ...context, location })).toBe(0)
  })

  it('matches the Excel Boat Lagoon example with Traveling and Gasoline at zero', () => {
    const boatLagoon = { ...context, location: 'Boat Lagoon' }
    const consumable = calculateCtlBasePrice('consumable', baseRow, boatLagoon)
    const traveling = calculateCtlBasePrice('traveling', baseRow, boatLagoon)
    const gasoline = calculateCtlBasePrice('gasoline', { ...baseRow, ratePerDay: 0, days: 2 }, boatLagoon)
    const labour = calculateCtlBasePrice('labour', baseRow, boatLagoon)

    expect([consumable, traveling, gasoline, labour]).toEqual([1200, 0, 0, 19200])
    expect([consumable, traveling, gasoline, labour].reduce((sum, price) => sum + computeCtlTotal(price), 0)).toBe(21828)
  })

  it('keeps Traveling nonzero at a location without the exemption', () => {
    expect(calculateCtlBasePrice('traveling', baseRow, context)).toBe(2400)
  })
})

describe('manual CTL price overrides', () => {
  const context = {
    staffCounts: { ...DEFAULT_LABOUR_STAFF, staff400: 1 },
    workDays: 2,
    location: 'Chalong',
  }

  it('keeps an overridden row price when calculation inputs change', () => {
    const row = { ...baseRow, price: 987.65, priceOverridden: true }
    expect(getEffectiveCtlBasePrice('consumable', row, context)).toBe(987.65)
    expect(getEffectiveCtlBasePrice('consumable', row, { ...context, workDays: 5, location: 'Ao Yon' })).toBe(987.65)
  })

  it('Reset clears the override and restores the calculated row price', () => {
    const row = { ...baseRow, price: 987.65, priceOverridden: false }
    expect(getEffectiveCtlBasePrice('consumable', row, context)).toBe(600)
  })

  it('does not let one row override affect another row', () => {
    const overriddenGasoline = { ...baseRow, price: 50, ratePerDay: 500, days: 2, priceOverridden: true }
    expect(getEffectiveCtlBasePrice('gasoline', overriddenGasoline, context)).toBe(50)
    expect(calculateCtlBasePrice('consumable', baseRow, context)).toBe(600)
  })

  it('uses an overridden price for its total and the Part-or-cost rule', () => {
    const row = { ...baseRow, price: 1900, priceOverridden: true }
    const price = getEffectiveCtlBasePrice('gasoline', row, context)
    const total = computeCtlTotal(price)
    const ctlTotal = total + computeCtlTotal(300)

    expect(price).toBe(1900)
    expect(total).toBe(2033)
    expect(ctlTotal).toBe(2354)
    expect(hasPartOrLabour({
      items: [],
      externalGroups: [],
      ctlItems: [{ key: 'gasoline', included: true, price }],
    })).toBe(true)
  })

  it('preserves a stored legacy price when the saved row has no override marker', () => {
    const legacyRow = { ...baseRow, price: 1234.56 }
    expect(getEffectiveCtlBasePrice('traveling', legacyRow, { ...context, location: 'Boat Lagoon' })).toBe(1234.56)
  })

  it('round-trips an overridden price and leaves old unmarked rows calculated at their stored price', () => {
    const overridden = saveCtlPriceState({ ...baseRow, priceOverridden: true }, 987.65, computeCtlTotal(987.65))
    const reloadedOverride = restoreCtlPriceState(JSON.parse(JSON.stringify(overridden)))
    expect(reloadedOverride).toEqual({ price: 987.65, priceOverridden: true })
    expect(getEffectiveCtlBasePrice('consumable', { ...baseRow, ...reloadedOverride }, context)).toBe(987.65)

    const oldSaved = JSON.parse(JSON.stringify(saveCtlPriceState(baseRow, 600, computeCtlTotal(600))))
    const reloadedOld = restoreCtlPriceState(oldSaved)
    expect(reloadedOld).toEqual({ price: 600 })
    expect(getEffectiveCtlBasePrice('consumable', { ...baseRow, ...reloadedOld }, context)).toBe(600)
  })

  it('treats a missing saved row as a new calculated row', () => {
    expect(restoreCtlPriceState()).toEqual({ price: 0, priceOverridden: false })
  })

  it('accepts nonnegative numeric input, including more than two decimals', () => {
    expect(parseManualCtlPrice('12.345')).toBe(12.345)
    expect(parseManualCtlPrice('0')).toBe(0)
  })

  it.each(['', '  ', '-1', 'abc', 'Infinity'])('rejects invalid input %j', (value) => {
    expect(parseManualCtlPrice(value)).toBeNull()
  })
})
