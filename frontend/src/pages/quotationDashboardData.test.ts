import { describe, expect, it } from 'vitest'
import { buildDashboard, type DashboardQuotation } from './quotationDashboardData'

const q = (o: Partial<DashboardQuotation> & { id: string; status: string; total: number }): DashboardQuotation => ({
  number: o.id.toUpperCase(),
  currency: 'THB',
  issueDate: '2026-12-01',
  customerName: 'A',
  createdAt: `2026-12-01T00:00:0${o.id.length}Z`,
  ...o,
})

const rows: DashboardQuotation[] = [
  q({ id: 'a1', status: 'accepted', total: 1000.1, customerName: 'Alpha', issueDate: '2026-12-03' }),
  q({ id: 'a2', status: 'accepted', total: 2000.2, customerName: 'Beta', issueDate: '2026-11-10' }),
  q({ id: 'a3', status: 'accepted', total: 500, customerName: 'Alpha', issueDate: '2025-12-15' }),
  q({ id: 'r1', status: 'rejected', total: 300 }),
  q({ id: 'e1', status: 'expired', total: 100 }),
  q({ id: 's1', status: 'sent', total: 700, validUntil: '2026-12-25' }),
  q({ id: 's2', status: 'sent', total: 50, validUntil: '2027-01-10' }),
  q({ id: 'd1', status: 'draft', total: 10, valid_until: '2026-12-31' }),
  q({ id: 'd2', status: 'draft', total: 10, validUntil: '2026-12-24' }),
]

describe('buildDashboard', () => {
  const d = buildDashboard(rows, '2026-12-25')

  it('counts and sums every quotation', () => {
    expect(d.count).toBe(9)
    expect(d.acceptedValue).toBe(3500.3)
    expect(d.awaitingValue).toBe(750)
    expect(d.countByStatus).toEqual({ draft: 2, sent: 2, accepted: 3, rejected: 1, expired: 1 })
  })

  it('does not filter by currency (a USD-marked quotation is counted too)', () => {
    const withUsd = buildDashboard([...rows, q({ id: 'u1', status: 'accepted', total: 99999, currency: 'USD' })], '2026-12-25')
    expect(withUsd.count).toBe(10)
    expect(withUsd.acceptedValue).toBe(103499.3)
    expect(withUsd.countByStatus.accepted).toBe(4)
  })

  it('win rate = accepted / (accepted + rejected + expired)', () => {
    expect(d.winRate).toBe(60)
    expect(buildDashboard([q({ id: 'x', status: 'sent', total: 1 })], '2026-12-25').winRate).toBeNull()
  })

  it('monthly accepted value for the last 7 months with last year as previous', () => {
    expect(d.monthly.map((m) => m.label)).toEqual(['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
    expect(d.monthly[6]).toEqual({ label: 'Dec', value: 1000.1, previous: 500 })
    expect(d.monthly[5]).toEqual({ label: 'Nov', value: 2000.2, previous: 0 })
  })

  it('top customers by accepted value', () => {
    expect(d.topCustomers).toEqual([
      { name: 'Beta', value: 2000.2, count: 1 },
      { name: 'Alpha', value: 1500.1, count: 2 },
    ])
  })

  it('expiring soon: draft/sent, today..+7 days, already-past excluded', () => {
    expect(d.expiringSoon.map((e) => [e.number, e.daysLeft])).toEqual([
      ['S1', 0],
      ['D1', 6],
    ])
  })

  it('recent: latest first, max 10', () => {
    expect(d.recent.length).toBe(9)
  })

  describe('a cancelled job counts nowhere', () => {
    const withCancelled = [
      ...rows,
      q({ id: 'c1', status: 'accepted', total: 4000, customerName: 'Gamma', issueDate: '2026-12-10', workStatus: 'cancelled' }),
      q({ id: 'c2', status: 'accepted', total: 100, customerName: 'Alpha', issueDate: '2026-11-01', work_status: 'cancelled' }),
      q({ id: 'k1', status: 'accepted', total: 10, customerName: 'Beta', issueDate: '2026-12-02', workStatus: 'completed' }),
    ]
    const c = buildDashboard(withCancelled, '2026-12-25')

    it('not in accepted count / value, but in the total count', () => {
      expect(c.count).toBe(12)
      expect(c.cancelledCount).toBe(2)
      expect(c.countByStatus.accepted).toBe(4)
      expect(c.acceptedValue).toBe(3510.3)
      expect(c.valueByStatus.accepted).toBe(3510.3)
    })

    it('win rate leaves it out of both numerator and denominator', () => {
      expect(c.winRate).toBeCloseTo((4 / 6) * 100)
    })

    it('not in monthly values or top customers', () => {
      expect(c.monthly[6]).toEqual({ label: 'Dec', value: 1010.1, previous: 500 })
      expect(c.monthly[5]).toEqual({ label: 'Nov', value: 2000.2, previous: 0 })
      expect(c.topCustomers.map((t) => t.name)).not.toContain('Gamma')
      expect(c.topCustomers.find((t) => t.name === 'Alpha')).toEqual({ name: 'Alpha', value: 1500.1, count: 2 })
    })
  })
})
