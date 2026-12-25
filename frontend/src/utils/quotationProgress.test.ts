import { describe, expect, it } from 'vitest'
import { getProgressActions, hasProgress, matchesProgressFilter, paymentStatusLabel, workStatusLabel } from './quotationProgress'

const accepted = (paymentStatus: 'unpaid' | 'deposit_paid' | 'paid_in_full', workStatus: 'in_progress' | 'completed' | 'cancelled') => ({
  status: 'accepted',
  paymentStatus,
  workStatus,
})
const has = (...codes: string[]) => (code: string) => codes.includes(code)

describe('labels', () => {
  it('maps every value and returns an empty string for none', () => {
    expect(paymentStatusLabel('deposit_paid')).toBe('Deposit paid')
    expect(paymentStatusLabel('paid_in_full')).toBe('Paid in full')
    expect(workStatusLabel('in_progress')).toBe('In progress')
    expect(workStatusLabel('cancelled')).toBe('Cancelled')
    expect(paymentStatusLabel(null)).toBe('')
  })
})

describe('hasProgress', () => {
  it('is true only for accepted quotations that carry both values', () => {
    expect(hasProgress(accepted('unpaid', 'in_progress'))).toBe(true)
    expect(hasProgress({ status: 'ACCEPTED', paymentStatus: 'unpaid', workStatus: 'in_progress' })).toBe(true)
    expect(hasProgress({ status: 'accepted', paymentStatus: null, workStatus: null })).toBe(false)
    expect(hasProgress({ status: 'sent' })).toBe(false)
  })
})

describe('matchesProgressFilter', () => {
  it('passes everything when both filters are all', () => {
    expect(matchesProgressFilter({ status: 'draft' }, 'all', 'all')).toBe(true)
  })

  it('keeps only accepted quotations once a payment or job filter is set', () => {
    expect(matchesProgressFilter({ status: 'draft' }, 'unpaid', 'all')).toBe(false)
    expect(matchesProgressFilter({ status: 'sent' }, 'all', 'in_progress')).toBe(false)
    expect(matchesProgressFilter(accepted('unpaid', 'in_progress'), 'unpaid', 'all')).toBe(true)
    expect(matchesProgressFilter(accepted('unpaid', 'in_progress'), 'paid_in_full', 'all')).toBe(false)
  })

  it('combines both filters', () => {
    expect(matchesProgressFilter(accepted('paid_in_full', 'completed'), 'paid_in_full', 'completed')).toBe(true)
    expect(matchesProgressFilter(accepted('paid_in_full', 'cancelled'), 'paid_in_full', 'completed')).toBe(false)
  })
})

describe('getProgressActions', () => {
  it('offers nothing on a quotation that is not accepted', () => {
    expect(getProgressActions({ status: 'sent' }, has('sales.payment', 'sales.fulfill'))).toEqual({
      canChangePayment: false,
      canComplete: false,
      canCancel: false,
      note: '',
    })
  })

  it('open job with both permissions: payment and cancel, complete only when paid in full', () => {
    const unpaid = getProgressActions(accepted('deposit_paid', 'in_progress'), has('sales.payment', 'sales.fulfill'))
    expect(unpaid).toMatchObject({ canChangePayment: true, canComplete: false, canCancel: true })
    expect(unpaid.note).toMatch(/paid in full/)
    const paid = getProgressActions(accepted('paid_in_full', 'in_progress'), has('sales.payment', 'sales.fulfill'))
    expect(paid).toEqual({ canChangePayment: true, canComplete: true, canCancel: true, note: '' })
  })

  it('each permission unlocks only its own controls', () => {
    expect(getProgressActions(accepted('paid_in_full', 'in_progress'), has('sales.payment'))).toMatchObject({
      canChangePayment: true,
      canComplete: false,
      canCancel: false,
    })
    expect(getProgressActions(accepted('paid_in_full', 'in_progress'), has('sales.fulfill'))).toMatchObject({
      canChangePayment: false,
      canComplete: true,
      canCancel: true,
    })
    expect(getProgressActions(accepted('unpaid', 'in_progress'), has()).note).toMatch(/permission/)
  })

  it('completed and cancelled jobs are locked even with every permission', () => {
    for (const work of ['completed', 'cancelled'] as const) {
      const actions = getProgressActions(accepted('paid_in_full', work), has('sales.payment', 'sales.fulfill'))
      expect(actions).toMatchObject({ canChangePayment: false, canComplete: false, canCancel: false })
      expect(actions.note).toMatch(/locked/)
    }
  })
})
