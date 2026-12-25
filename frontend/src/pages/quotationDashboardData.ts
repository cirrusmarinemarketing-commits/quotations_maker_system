// Pure aggregation for QuotationDashboard (no React, no I/O) so it can be unit-tested.

export type DashboardQuotation = {
  id: string
  number: string
  status: string
  currency?: string | null
  total: string | number
  issueDate?: string | null
  issue_date?: string | null
  validUntil?: string | null
  valid_until?: string | null
  customerName?: string | null
  customer_name?: string | null
  createdAt?: string | null
  workStatus?: string | null
  work_status?: string | null
}

export const STATUSES = ['draft', 'sent', 'accepted', 'rejected', 'expired'] as const
export type QuotationStatus = (typeof STATUSES)[number]

const toCents = (v: string | number) => Math.round(Number(v || 0) * 100)
export const statusOf = (q: DashboardQuotation) => q.status.toLowerCase()
export const issueDateOf = (q: DashboardQuotation) => (q.issueDate || q.issue_date || '').slice(0, 10)
export const validUntilOf = (q: DashboardQuotation) => (q.validUntil || q.valid_until || '').slice(0, 10)
export const customerOf = (q: DashboardQuotation) => q.customerName || q.customer_name || '—'
// An accepted quotation whose job was cancelled counts nowhere (not accepted, not in win rate)
export const isCancelledJob = (q: DashboardQuotation) => statusOf(q) === 'accepted' && (q.workStatus || q.work_status) === 'cancelled'

// Bangkok calendar date (YYYY-MM-DD).
export function bangkokToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(now)
}

function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86400000)
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export type DashboardData = {
  count: number
  cancelledCount: number // accepted quotations whose job was cancelled, left out of every figure below
  countByStatus: Record<QuotationStatus, number>
  valueByStatus: Record<QuotationStatus, number>
  acceptedValue: number
  awaitingValue: number
  winRate: number | null // accepted / (accepted + rejected + expired), percent; cancelled jobs in neither
  monthly: { label: string; value: number; previous: number }[]
  topCustomers: { name: string; value: number; count: number }[]
  expiringSoon: { id: string; number: string; customer: string; total: number; validUntil: string; daysLeft: number; status: string }[]
  recent: { id: string; number: string; customer: string; total: number; status: string; issueDate: string }[]
}

// Every quotation counts (no currency filter); figures are shown as THB.
export function buildDashboard(rows: DashboardQuotation[], today: string = bangkokToday(), months = 7): DashboardData {
  const allRows = rows
  const countByStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<QuotationStatus, number>
  const centsByStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<QuotationStatus, number>
  let cancelledCount = 0
  for (const q of allRows) {
    if (isCancelledJob(q)) {
      cancelledCount += 1
      continue
    }
    const s = statusOf(q) as QuotationStatus
    if (!(s in countByStatus)) continue
    countByStatus[s] += 1
    centsByStatus[s] += toCents(q.total)
  }
  const decided = countByStatus.accepted + countByStatus.rejected + countByStatus.expired

  // Accepted value per issue month: last `months` months up to the current Bangkok month, vs the same month a year earlier.
  const currentMonth = today.slice(0, 7)
  const acceptedByMonth = new Map<string, number>()
  for (const q of allRows) {
    if (statusOf(q) !== 'accepted' || isCancelledJob(q)) continue
    const m = issueDateOf(q).slice(0, 7)
    acceptedByMonth.set(m, (acceptedByMonth.get(m) ?? 0) + toCents(q.total))
  }
  const monthly = Array.from({ length: months }, (_, i) => {
    const m = shiftMonth(currentMonth, i - (months - 1))
    const [y, mm] = m.split('-').map(Number)
    const label = new Date(Date.UTC(y, mm - 1, 1)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
    return { label, value: (acceptedByMonth.get(m) ?? 0) / 100, previous: (acceptedByMonth.get(shiftMonth(m, -12)) ?? 0) / 100 }
  })

  const byCustomer = new Map<string, { cents: number; count: number }>()
  for (const q of allRows) {
    if (statusOf(q) !== 'accepted' || isCancelledJob(q)) continue
    const c = customerOf(q)
    const cur = byCustomer.get(c) ?? { cents: 0, count: 0 }
    byCustomer.set(c, { cents: cur.cents + toCents(q.total), count: cur.count + 1 })
  }
  const topCustomers = [...byCustomer.entries()]
    .map(([name, v]) => ({ name, value: v.cents / 100, count: v.count }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    .slice(0, 5)

  // Draft / Sent that are still valid and expire within the next 7 days (today counts as 0 days left).
  const expiringSoon = allRows
    .filter((q) => ['draft', 'sent'].includes(statusOf(q)) && validUntilOf(q))
    .map((q) => ({
      id: q.id,
      number: q.number,
      customer: customerOf(q),
      total: toCents(q.total) / 100,
      validUntil: validUntilOf(q),
      daysLeft: daysBetween(today, validUntilOf(q)),
      status: statusOf(q),
    }))
    .filter((q) => q.daysLeft >= 0 && q.daysLeft <= 7)
    .sort((a, b) => a.daysLeft - b.daysLeft || a.number.localeCompare(b.number))

  const recent = [...allRows]
    .sort((a, b) => (b.createdAt || issueDateOf(b)).localeCompare(a.createdAt || issueDateOf(a)))
    .slice(0, 10)
    .map((q) => ({ id: q.id, number: q.number, customer: customerOf(q), total: toCents(q.total) / 100, status: statusOf(q), issueDate: issueDateOf(q) }))

  return {
    count: allRows.length,
    cancelledCount,
    countByStatus,
    valueByStatus: Object.fromEntries(STATUSES.map((s) => [s, centsByStatus[s] / 100])) as Record<QuotationStatus, number>,
    acceptedValue: centsByStatus.accepted / 100,
    awaitingValue: centsByStatus.sent / 100,
    winRate: decided > 0 ? (countByStatus.accepted / decided) * 100 : null,
    monthly,
    topCustomers,
    expiringSoon,
    recent,
  }
}
