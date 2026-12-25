import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CircleCheck, Clock, FileText, Percent, RefreshCw, Send } from 'lucide-react'
import {
  DataCard,
  RevenueOverviewCard,
  SalesByCategoryCard,
  StatCard,
  StatusBadge,
  cn,
  formatCurrency,
  formatNumber,
} from '@/components/ui/admin-dashboard-cards'
import '@/components/ui/dashboard-theme.css'
import { api } from '../services/api'
import { STATUSES, buildDashboard, currenciesOf, type DashboardQuotation } from './quotationDashboardData'

type QuotationDashboardProps = {
  onBack: () => void
  onView: (quotationId: string) => void
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  sent: 'Sent',
  accepted: 'Accepted',
  rejected: 'Rejected',
  expired: 'Expired',
}

const STATUS_COLOR: Record<string, string> = {
  draft: 'var(--color-chart-5)',
  sent: 'var(--color-chart-1)',
  accepted: 'var(--color-chart-2)',
  rejected: 'var(--color-destructive)',
  expired: 'var(--color-chart-3)',
}

const STATUS_TONE: Record<string, 'success' | 'warning' | 'destructive' | 'info' | 'neutral'> = {
  draft: 'neutral',
  sent: 'info',
  accepted: 'success',
  rejected: 'destructive',
  expired: 'warning',
}

function formatDate(key: string): string {
  if (!key) return '—'
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function QuotationDashboard({ onBack, onView }: QuotationDashboardProps) {
  const [rows, setRows] = useState<DashboardQuotation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [currency, setCurrency] = useState<string>('THB')

  const [reloadKey, setReloadKey] = useState(0)

  const load = () => {
    setLoading(true)
    setReloadKey((k) => k + 1)
  }

  // Same response handling as QuotationList.loadQuotations (bare array or { quotations }).
  useEffect(() => {
    let active = true
    api
      .listQuotations()
      .then((result: unknown) => {
        if (!active) return
        const list = Array.isArray(result)
          ? result
          : Array.isArray((result as { quotations?: unknown })?.quotations)
            ? (result as { quotations: DashboardQuotation[] }).quotations
            : []
        setRows(list as DashboardQuotation[])
        setError(null)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load quotations')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  const currencies = useMemo(() => currenciesOf(rows), [rows])
  const activeCurrency = currencies.includes(currency) ? currency : currencies[0] ?? 'THB'
  const data = useMemo(() => buildDashboard(rows, activeCurrency), [rows, activeCurrency])
  const money = (n: number) => formatCurrency(n, activeCurrency)

  const statusShares = STATUSES.filter((s) => data.valueByStatus[s] > 0).map((s) => ({
    label: `${STATUS_LABEL[s]} (${data.countByStatus[s]})`,
    value: data.valueByStatus[s],
    color: STATUS_COLOR[s],
  }))
  const maxCustomer = Math.max(...data.topCustomers.map((c) => c.value), 1)

  return (
    <div className="qt-dashboard min-h-screen bg-background">
      <div className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-5 lg:p-6">
        <div className="flex flex-col gap-3 border-b border-border/70 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Quotations / Dashboard</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Quotation Dashboard</h1>
            {data.otherCurrencyCount > 0 && !loading && (
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                Figures in {activeCurrency}; {formatNumber(data.otherCurrencyCount)} quotation(s) in other currencies are not included.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-border/80 bg-card px-3 text-[13px] font-medium text-foreground shadow-xs hover:bg-muted"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Quotation list
            </button>
            <label className="flex h-8 items-center gap-1.5 rounded-lg border border-border/80 bg-card px-2.5 text-[13px] font-medium text-muted-foreground shadow-xs">
              Currency
              <select
                value={activeCurrency}
                onChange={(e) => setCurrency(e.target.value)}
                disabled={currencies.length <= 1}
                className="h-6 rounded-md text-[13px] font-semibold text-foreground"
              >
                {(currencies.length ? currencies : ['THB']).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-border/80 bg-card px-3 text-[13px] font-medium text-foreground shadow-xs hover:bg-muted disabled:opacity-60"
            >
              <RefreshCw className={cn('h-3.5 w-3.5 text-muted-foreground', loading && 'animate-spin')} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        {error ? (
          <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-[13px] text-destructive">
            <strong>Could not load quotations.</strong> {error}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 items-stretch gap-3.5 min-[520px]:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Quotations"
                value={formatNumber(data.count)}
                hint={`${data.countByStatus.draft} draft · ${data.countByStatus.sent} sent`}
                icon={FileText}
                accent="chart-1"
                loading={loading}
              />
              <StatCard
                label="Accepted value"
                value={money(data.acceptedValue)}
                hint={`${data.countByStatus.accepted} accepted`}
                icon={CircleCheck}
                accent="chart-2"
                loading={loading}
              />
              <StatCard
                label="Win rate"
                value={data.winRate === null ? '—' : `${data.winRate.toFixed(1)}%`}
                hint="accepted ÷ (accepted + rejected + expired)"
                icon={Percent}
                accent="chart-4"
                loading={loading}
              />
              <StatCard
                label="Awaiting reply"
                value={money(data.awaitingValue)}
                hint={`${data.countByStatus.sent} sent, not answered`}
                icon={Send}
                accent="chart-3"
                loading={loading}
              />
            </div>

            <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
              <div className="flex h-full flex-col lg:col-span-2">
                <RevenueOverviewCard
                  title="Accepted value by month"
                  description={`Accepted quotations by issue month (${activeCurrency}), dashed line = same month last year`}
                  data={data.monthly}
                  currency={activeCurrency}
                  loading={loading}
                  className="h-full"
                />
              </div>
              <div className="flex h-full flex-col">
                <SalesByCategoryCard
                  title="Value by status"
                  description="Quotation total per status (count in brackets)"
                  data={statusShares}
                  currency={activeCurrency}
                  loading={loading}
                  className="h-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
              <DataCard title="Top customers" description="By accepted value" loading={loading}>
                {data.topCustomers.length === 0 ? (
                  <p className="py-10 text-center text-[13px] text-muted-foreground">No accepted quotations yet.</p>
                ) : (
                  <ul className="space-y-3">
                    {data.topCustomers.map((c, i) => (
                      <li key={c.name} className="space-y-1">
                        <div className="flex items-center justify-between gap-3 text-[13px]">
                          <span className="truncate font-medium text-foreground">{c.name}</span>
                          <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                            {money(c.value)} · {c.count}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <div
                            className={cn('h-full rounded-full', ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5'][i % 5])}
                            style={{ width: `${Math.round((c.value / maxCustomer) * 100)}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </DataCard>

              <DataCard
                title="Expiring soon"
                description="Draft / Sent quotations whose valid-until date is within 7 days"
                eyebrow={data.expiringSoon.length > 0 ? `${data.expiringSoon.length} expiring` : undefined}
                loading={loading}
              >
                {data.expiringSoon.length === 0 ? (
                  <p className="py-10 text-center text-[13px] text-muted-foreground">Nothing expires in the next 7 days.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {data.expiringSoon.map((q) => (
                      <li key={q.id}>
                        <button
                          type="button"
                          onClick={() => onView(q.id)}
                          className="flex w-full items-start gap-3 rounded-lg border border-border/80 bg-muted/30 p-3 text-left transition-colors hover:bg-muted/60"
                        >
                          <span
                            className={cn(
                              'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
                              q.daysLeft <= 1
                                ? 'border-destructive/20 bg-destructive/10 text-destructive'
                                : 'border-chart-3/20 bg-chart-3/10 text-chart-3',
                            )}
                          >
                            <Clock className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className="truncate font-mono text-[13px] font-semibold text-foreground">{q.number}</span>
                              <StatusBadge tone={q.daysLeft <= 1 ? 'destructive' : 'warning'}>
                                {q.daysLeft === 0 ? 'Last day today' : `${q.daysLeft} day${q.daysLeft === 1 ? '' : 's'} left`}
                              </StatusBadge>
                            </span>
                            <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                              {q.customer} · {STATUS_LABEL[q.status]} · {money(q.total)} · valid until {formatDate(q.validUntil)}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </DataCard>
            </div>

            <DataCard title="Latest quotations" description={`10 most recent (${activeCurrency})`} flush loading={loading}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col">Quotation</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Issue date</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[13px] text-muted-foreground">
                          No quotations yet.
                        </td>
                      </tr>
                    ) : (
                      data.recent.map((q) => (
                        <tr key={q.id} className="cursor-pointer" onClick={() => onView(q.id)}>
                          <td className="font-mono font-medium text-foreground">{q.number}</td>
                          <td className="text-foreground">{q.customer}</td>
                          <td className="text-muted-foreground">{formatDate(q.issueDate)}</td>
                          <td>
                            <StatusBadge tone={STATUS_TONE[q.status] ?? 'neutral'} dot>
                              {STATUS_LABEL[q.status] ?? q.status}
                            </StatusBadge>
                          </td>
                          <td className="text-right font-mono font-semibold tabular-nums text-foreground">{money(q.total)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </DataCard>
          </>
        )}
      </div>
    </div>
  )
}

export default QuotationDashboard
