"use client"

/**
 * Admin Dashboard Cards Suite
 * ----------------------------------------------------------------------------
 * A complete, modular admin dashboard card collection built strictly with
 * pure shadcn/ui semantic design tokens and Tailwind CSS.
 *
 * Includes:
 *   - StatCard: Interactive KPI metric tiles with accent stripes, trend badges,
 *     keyboard focus rings, and skeleton loading states.
 *   - DataCard: Universal card container with eyebrow badges, action slots,
 *     flush padding for tables, and clean dividers.
 *   - RevenueOverviewCard: Pure SVG net revenue area chart with smooth Bézier
 *     curves, previous-period comparison dashed line, keyboard scrubbing,
 *     screen-reader ARIA live announcements, and responsive crosshair.
 *   - SalesByCategoryCard: Pure SVG interactive Donut breakdown chart with
 *     accessible slice selection, percentage shares, keyboard cycling, and legend.
 *   - TopSellingProductsCard: Horizontal performance ranking bars with ARIA
 *     meter attributes and star ratings.
 *   - CustomerGrowthCard: Headline active customer metric, monthly growth sparkline,
 *     and trend pill.
 *   - InventoryAlertsCard: Out-of-stock and low-stock alert tiles with semantic
 *     severity indicators.
 *   - RecentOrdersCard: Flush transaction table with reference IDs, status pills,
 *     and currency formatting.
 *   - RecentActivityCard: Live team activity timeline with vertical connector and
 *     action-specific icon badges.
 *   - AdminDashboardCards: Composite all-in-one responsive grid.
 *
 * Dependencies:
 *   - react >= 18
 *   - lucide-react
 *   - Tailwind CSS with shadcn/ui semantic tokens (card, muted, border, primary,
 *     popover, ring, chart-1..chart-5, destructive, etc.).
 *
 * Zero external charting library dependencies: pure, responsive SVG with
 * crisp vector rendering and complete SSR/hydration safety.
 */

import * as React from "react"
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  Pencil,
  RotateCcw,
  ShoppingCart,
  Star,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react"

/* -------------------------------------------------------------------------- */
/*                                   Utils                                    */
/* -------------------------------------------------------------------------- */

export function cn(...classes: (string | undefined | null | false)[]) {
  return classes.filter(Boolean).join(" ")
}

export function formatCurrency(
  value: number,
  currency: string = "USD",
  options?: { compact?: boolean }
): string {
  if (options?.compact && Math.abs(value) >= 1000) {
    const symbol =
      currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : ""
    // K / M / B / T; a value that rounds up to 1000 of one unit moves to the next (999,960 -> 1.0M, not 1000.0K)
    const units = [
      { size: 1e3, suffix: "K" },
      { size: 1e6, suffix: "M" },
      { size: 1e9, suffix: "B" },
      { size: 1e12, suffix: "T" },
    ]
    let index = units.findIndex((_, i) => i === units.length - 1 || Math.abs(value) < units[i + 1].size)
    const decimalsFor = (i: number) => (value % units[i].size === 0 ? 0 : 1)
    if (index < units.length - 1 && Math.abs(Number((value / units[index].size).toFixed(decimalsFor(index)))) >= 1000) {
      index += 1
    }
    const { size, suffix } = units[index]
    return `${symbol}${(value / size).toFixed(decimalsFor(index))}${suffix}`
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value)
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value)
}

export function formatPercent(value: number, decimals: number = 1): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(decimals)}%`
}

/* -------------------------------------------------------------------------- */
/*                               Types & Models                               */
/* -------------------------------------------------------------------------- */

export type StatAccent =
  | "primary"
  | "chart-1"
  | "chart-2"
  | "chart-3"
  | "chart-4"
  | "chart-5"
  | "destructive"
  | "blue"
  | "emerald"
  | "amber"
  | "purple"
  | "rose"

export interface StatCardProps {
  label?: string
  value?: string | number
  delta?: number
  hint?: string
  icon?: React.ComponentType<{ className?: string }>
  accent?: StatAccent
  loading?: boolean
  compact?: boolean
  invertTrend?: boolean
  className?: string
  onClick?: () => void
}

export interface DataCardProps {
  title?: React.ReactNode
  description?: React.ReactNode
  eyebrow?: React.ReactNode
  action?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
  flush?: boolean
  borderlessHeader?: boolean
  loading?: boolean
  className?: string
  bodyClassName?: string
}

export interface RevenuePoint {
  label: string
  value: number
  previous?: number
}

export interface RevenueOverviewCardProps {
  title?: string
  description?: string
  data?: RevenuePoint[]
  currency?: string
  className?: string
  action?: React.ReactNode
  loading?: boolean
}

export interface CategoryShare {
  label: string
  value: number
  color?: string
}

export interface SalesByCategoryCardProps {
  title?: string
  description?: string
  data?: CategoryShare[]
  currency?: string
  className?: string
  loading?: boolean
}

export interface ProductRankingItem {
  id: string
  name: string
  category: string
  sku: string
  sales: number
  rating?: number
}

export interface TopSellingProductsCardProps {
  title?: string
  description?: string
  products?: ProductRankingItem[]
  className?: string
  loading?: boolean
  onViewAll?: () => void
}

export interface CustomerGrowthCardProps {
  title?: string
  description?: string
  eyebrow?: string
  totalCustomers?: number
  monthlyNew?: number
  points?: { label: string; value: number }[]
  className?: string
  loading?: boolean
}

export interface InventoryAlertItem {
  id: string
  name: string
  sku: string
  stock: number
  status: "out_of_stock" | "low_stock" | "active"
}

export interface InventoryAlertsCardProps {
  title?: string
  description?: string
  items?: InventoryAlertItem[]
  className?: string
  loading?: boolean
}

export type OrderStatus = "paid" | "pending" | "refunded" | "shipped" | "failed"

export interface OrderItem {
  id: string
  reference: string
  customer: string
  items: number
  amount: number
  currency?: string
  status: OrderStatus
  when: string
}

export interface RecentOrdersCardProps {
  title?: string
  description?: string
  orders?: OrderItem[]
  className?: string
  loading?: boolean
  footerLinkText?: string
  onFooterClick?: () => void
}

export interface ActivityItem {
  id: string
  actor: string
  action: "updated" | "created" | "logged_in" | "refunded" | "order" | "alert"
  summary: string
  when: string
}

export interface RecentActivityCardProps {
  title?: string
  description?: string
  activities?: ActivityItem[]
  className?: string
  loading?: boolean
  footerLinkText?: string
  onFooterClick?: () => void
}

/* -------------------------------------------------------------------------- */
/*                               Accent Styling                               */
/* -------------------------------------------------------------------------- */

const ACCENT_STYLES: Record<
  StatAccent,
  {
    stripe: string
    badge: string
    text: string
    ring: string
    chart: string
  }
> = {
  primary: {
    stripe: "from-primary/50 via-primary/15 to-transparent",
    badge: "bg-primary/10 text-primary border-primary/20",
    text: "text-primary",
    ring: "ring-primary/20",
    chart: "var(--color-primary)",
  },
  "chart-1": {
    stripe: "from-chart-1/50 via-chart-1/15 to-transparent",
    badge: "bg-chart-1/10 text-chart-1 border-chart-1/20",
    text: "text-chart-1",
    ring: "ring-chart-1/20",
    chart: "var(--color-chart-1, var(--color-primary))",
  },
  "chart-2": {
    stripe: "from-chart-2/50 via-chart-2/15 to-transparent",
    badge: "bg-chart-2/10 text-chart-2 border-chart-2/20",
    text: "text-chart-2",
    ring: "ring-chart-2/20",
    chart: "var(--color-chart-2)",
  },
  "chart-3": {
    stripe: "from-chart-3/50 via-chart-3/15 to-transparent",
    badge: "bg-chart-3/10 text-chart-3 border-chart-3/20",
    text: "text-chart-3",
    ring: "ring-chart-3/20",
    chart: "var(--color-chart-3)",
  },
  "chart-4": {
    stripe: "from-chart-4/50 via-chart-4/15 to-transparent",
    badge: "bg-chart-4/10 text-chart-4 border-chart-4/20",
    text: "text-chart-4",
    ring: "ring-chart-4/20",
    chart: "var(--color-chart-4)",
  },
  "chart-5": {
    stripe: "from-chart-5/50 via-chart-5/15 to-transparent",
    badge: "bg-chart-5/10 text-chart-5 border-chart-5/20",
    text: "text-chart-5",
    ring: "ring-chart-5/20",
    chart: "var(--color-chart-5)",
  },
  destructive: {
    stripe: "from-destructive/50 via-destructive/15 to-transparent",
    badge: "bg-destructive/10 text-destructive border-destructive/20",
    text: "text-destructive",
    ring: "ring-destructive/20",
    chart: "var(--color-destructive)",
  },
  // Backwards-compatible aliases
  blue: {
    stripe: "from-chart-1/50 via-chart-1/15 to-transparent",
    badge: "bg-chart-1/10 text-chart-1 border-chart-1/20",
    text: "text-chart-1",
    ring: "ring-chart-1/20",
    chart: "var(--color-chart-1, var(--color-primary))",
  },
  emerald: {
    stripe: "from-chart-2/50 via-chart-2/15 to-transparent",
    badge: "bg-chart-2/10 text-chart-2 border-chart-2/20",
    text: "text-chart-2",
    ring: "ring-chart-2/20",
    chart: "var(--color-chart-2)",
  },
  amber: {
    stripe: "from-chart-3/50 via-chart-3/15 to-transparent",
    badge: "bg-chart-3/10 text-chart-3 border-chart-3/20",
    text: "text-chart-3",
    ring: "ring-chart-3/20",
    chart: "var(--color-chart-3)",
  },
  purple: {
    stripe: "from-chart-5/50 via-chart-5/15 to-transparent",
    badge: "bg-chart-5/10 text-chart-5 border-chart-5/20",
    text: "text-chart-5",
    ring: "ring-chart-5/20",
    chart: "var(--color-chart-5)",
  },
  rose: {
    stripe: "from-destructive/50 via-destructive/15 to-transparent",
    badge: "bg-destructive/10 text-destructive border-destructive/20",
    text: "text-destructive",
    ring: "ring-destructive/20",
    chart: "var(--color-destructive)",
  },
}

/* -------------------------------------------------------------------------- */
/*                                StatusBadge                                 */
/* -------------------------------------------------------------------------- */

export function StatusBadge({
  tone = "neutral",
  dot = false,
  children,
  className,
}: {
  tone?: "success" | "warning" | "destructive" | "info" | "neutral"
  dot?: boolean
  children: React.ReactNode
  className?: string
}) {
  const toneClasses = {
    success: "bg-chart-2/10 text-chart-2 border-chart-2/25",
    warning: "bg-chart-3/10 text-chart-3 border-chart-3/25",
    destructive: "bg-destructive/10 text-destructive border-destructive/25",
    info: "bg-chart-1/10 text-chart-1 border-chart-1/25",
    neutral: "bg-muted text-muted-foreground border-border",
  }[tone]

  const dotClasses = {
    success: "bg-chart-2",
    warning: "bg-chart-3",
    destructive: "bg-destructive",
    info: "bg-chart-1",
    neutral: "bg-muted-foreground",
  }[tone]

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize",
        toneClasses,
        className
      )}
    >
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", dotClasses)} aria-hidden="true" />}
      {children}
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/*                                MetricTrend                                 */
/* -------------------------------------------------------------------------- */

export function MetricTrend({
  value,
  invert = false,
  className,
}: {
  value: number
  invert?: boolean
  className?: string
}) {
  const isZero = Math.abs(value) < 0.001
  const isPositive = value > 0
  const isGood = invert ? !isPositive : isPositive

  const Icon = isZero ? Minus : isPositive ? ArrowUpRight : ArrowDownRight

  const badgeTone = isZero
    ? "bg-muted text-muted-foreground border-border"
    : isGood
    ? "bg-chart-2/10 text-chart-2 border-chart-2/25"
    : "bg-destructive/10 text-destructive border-destructive/25"

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums",
        badgeTone,
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {formatPercent(Math.abs(value))}
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/*                                  StatCard                                  */
/* -------------------------------------------------------------------------- */

export function StatCard({
  label = "Metric",
  value = "0",
  delta,
  hint,
  icon: Icon,
  accent = "primary",
  loading = false,
  compact = false,
  invertTrend = false,
  className,
  onClick,
}: StatCardProps) {
  const styles = ACCENT_STYLES[accent] || ACCENT_STYLES.primary

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (onClick && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault()
      onClick()
    }
  }

  return (
    <div
      onClick={onClick}
      onKeyDown={onClick ? handleKeyDown : undefined}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? `${label}: ${value}` : undefined}
      className={cn(
        "group relative flex flex-col justify-between h-full overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground shadow-xs transition-shadow transition-transform duration-200",
        onClick &&
          "cursor-pointer hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        !onClick && "hover:-translate-y-0.5 hover:shadow-sm",
        compact ? "p-3.5" : "p-4 sm:p-4.5",
        className
      )}
    >
      {/* Top subtle accent stripe */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r opacity-90",
          styles.stripe
        )}
      />

      {loading ? (
        <div
          className="space-y-3 animate-pulse"
          aria-busy="true"
          aria-label={`Loading ${label}`}
        >
          <div className="flex items-center justify-between">
            <div className="h-3 w-20 rounded bg-muted" />
            <div className="h-9 w-9 rounded-lg bg-muted" />
          </div>
          <div className="h-7 w-28 rounded bg-muted" />
          <div className="h-3 w-24 rounded bg-muted" />
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {label}
              </p>
              <p
                className={cn(
                  "mt-2 font-bold tracking-tight text-foreground tabular-nums font-mono text-2xl sm:text-2xl lg:text-3xl",
                  compact && "text-xl sm:text-2xl"
                )}
              >
                {value}
              </p>
            </div>
            {Icon && (
              <div
                className={cn(
                  "flex shrink-0 items-center justify-center rounded-lg border p-2 transition-colors duration-200",
                  styles.badge
                )}
                aria-hidden="true"
              >
                <Icon className={cn("h-4 w-4 sm:h-4.5 sm:w-4.5", styles.text)} aria-hidden="true" />
              </div>
            )}
          </div>

          {(delta !== undefined || hint) && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[13px]">
              {delta !== undefined && <MetricTrend value={delta} invert={invertTrend} />}
              {hint && <span className="truncate text-muted-foreground text-[13px]">{hint}</span>}
            </div>
          )}
        </>
      )}
    </div>
  )
}


/* -------------------------------------------------------------------------- */
/*                                  DataCard                                  */
/* -------------------------------------------------------------------------- */

export function DataCard({
  title,
  description,
  eyebrow,
  action,
  footer,
  children,
  flush = false,
  borderlessHeader = false,
  loading = false,
  className,
  bodyClassName,
}: DataCardProps) {
  const hasHeader = Boolean(title || description || eyebrow || action)

  return (
    <div
      className={cn(
        "flex flex-col h-full rounded-xl border border-border/80 bg-card text-card-foreground shadow-xs overflow-hidden transition-shadow duration-200 hover:shadow-sm",
        className
      )}
    >
      {hasHeader && (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:py-4",
            !borderlessHeader && "border-b border-border/70"
          )}
        >
          <div className="min-w-0">
            {eyebrow && (
              <div className="mb-1">
                <span className="inline-flex items-center rounded-full bg-chart-2/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-chart-2 border border-chart-2/25">
                  {eyebrow}
                </span>
              </div>
            )}
            {title && (
              <h3 className="text-[15px] font-semibold text-foreground tracking-tight sm:text-base">
                {title}
              </h3>
            )}
            {description && (
              <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>
            )}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
      )}

      <div className={cn("flex-1 flex flex-col", !flush && "p-5", bodyClassName)}>
        {loading ? (
          <div
            className="space-y-4 animate-pulse"
            aria-busy="true"
            aria-label="Loading card content"
          >
            <div className="h-4 w-1/3 rounded bg-muted" />
            <div className="h-44 w-full rounded-xl bg-muted" />
            <div className="flex gap-3">
              <div className="h-3 w-16 rounded bg-muted" />
              <div className="h-3 w-24 rounded bg-muted" />
            </div>
          </div>
        ) : (
          children
        )}
      </div>

      {footer && (
        <div className="border-t border-border/70 bg-muted/20 px-5 py-3 text-[13px] text-muted-foreground">
          {footer}
        </div>
      )}
    </div>
  )
}


/* -------------------------------------------------------------------------- */
/*                            RevenueOverviewCard                             */
/* -------------------------------------------------------------------------- */

/**
 * Pure SVG interactive smooth area chart comparing current and previous periods.
 * Fully keyboard accessible with screen-reader ARIA live region announcements.
 */
export function RevenueOverviewCard({
  title = "Revenue overview",
  description = "Trailing 7 months of net revenue",
  data = [],
  currency = "USD",
  className,
  action,
  loading = false,
}: RevenueOverviewCardProps) {
  const [hoverIndex, setHoverIndex] = React.useState<number | null>(null)
  const uniqueId = React.useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const gradientId = `revenueGlow-${uniqueId}`

  // Chart dimensions & coordinates
  const width = 640
  const height = 285
  const padding = { top: 18, right: 24, bottom: 34, left: 54 }

  const innerW = width - padding.left - padding.right
  const innerH = height - padding.top - padding.bottom

  const maxDataVal =
    data && data.length > 0
      ? Math.max(...data.map((d) => Math.max(d.value, d.previous ?? 0)))
      : 80000
  const maxVal = Math.max(1000, Math.ceil((maxDataVal * 1.12) / 1000) * 1000)

  const periodTotal = data.reduce((sum, d) => sum + d.value, 0)
  const prevTotal = data.reduce((sum, d) => sum + (d.previous ?? 0), 0)
  const peakPoint =
    data.length > 0
      ? data.reduce((best, cur) => (cur.value > best.value ? cur : best), data[0])
      : null

  const getY = (val: number) => padding.top + innerH - (val / maxVal) * innerH
  const getX = (idx: number) => padding.left + (idx / Math.max(data.length - 1, 1)) * innerW

  // Build smooth cubic Bezier path
  const makeSmoothPath = (values: number[]) => {
    if (values.length === 0) return ""
    const pts = values.map((v, i) => ({ x: getX(i), y: getY(v) }))
    let d = `M ${pts[0].x} ${pts[0].y}`
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = i > 0 ? pts[i - 1] : pts[i]
      const p1 = pts[i]
      const p2 = pts[i + 1]
      const p3 = i < pts.length - 2 ? pts[i + 2] : p2

      const cp1x = p1.x + (p2.x - p0.x) / 6
      const cp1y = p1.y + (p2.y - p0.y) / 6
      const cp2x = p2.x - (p3.x - p1.x) / 6
      const cp2y = p2.y - (p3.y - p1.y) / 6

      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
    }
    return d
  }

  const currentValues = data.map((d) => d.value)
  const prevValues = data.map((d) => d.previous ?? 0)

  const linePath = makeSmoothPath(currentValues)
  const prevLinePath = makeSmoothPath(prevValues)
  const areaPath =
    data.length > 0
      ? `${linePath} L ${getX(data.length - 1)} ${padding.top + innerH} L ${getX(0)} ${padding.top + innerH} Z`
      : ""

  // Y-axis ticks
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(maxVal * ratio))

  const activePoint = hoverIndex !== null && hoverIndex < data.length ? data[hoverIndex] : null

  // Keyboard navigation across data points
  const handleKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (data.length === 0) return
    if (e.key === "ArrowRight") {
      e.preventDefault()
      setHoverIndex((prev) => (prev === null || prev >= data.length - 1 ? 0 : prev + 1))
    } else if (e.key === "ArrowLeft") {
      e.preventDefault()
      setHoverIndex((prev) => (prev === null || prev <= 0 ? data.length - 1 : prev - 1))
    } else if (e.key === "Home") {
      e.preventDefault()
      setHoverIndex(0)
    } else if (e.key === "End") {
      e.preventDefault()
      setHoverIndex(data.length - 1)
    } else if (e.key === "Escape") {
      e.preventDefault()
      setHoverIndex(null)
    }
  }

  return (
    <DataCard
      title={title}
      description={description}
      action={action}
      loading={loading}
      className={className}
      bodyClassName="flex-1 flex flex-col justify-between"
    >
      {data.length === 0 ? (
        <div className="flex h-56 w-full flex-col items-center justify-center text-center text-muted-foreground text-[13px]">
          <p>No revenue data available for this period.</p>
        </div>
      ) : (
        <>
          <div className="relative w-full flex-1 flex flex-col justify-center">
            {/* Screen-reader ARIA live region */}
            <div className="sr-only" aria-live="polite" role="status">
              {activePoint
                ? `${activePoint.label}: revenue ${formatCurrency(activePoint.value, currency)}${
                    activePoint.previous !== undefined
                      ? `, previous period ${formatCurrency(activePoint.previous, currency)}`
                      : ""
                  }`
                : "Interactive chart showing revenue over time. Use arrow keys to explore points."}
            </div>

            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto overflow-visible select-none rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              tabIndex={0}
              role="region"
              aria-label="Interactive revenue overview chart. Use Left and Right arrow keys to explore data points."
              onKeyDown={handleKeyDown}
              onMouseLeave={() => setHoverIndex(null)}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="var(--color-chart-1, var(--color-primary))"
                    stopOpacity="0.35"
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--color-chart-1, var(--color-primary))"
                    stopOpacity="0.0"
                  />
                </linearGradient>
              </defs>

              {/* Grid lines & Y-ticks */}
              {yTicks.map((tick) => {
                const y = getY(tick)
                return (
                  <g key={tick} className="text-muted-foreground/40">
                    <line
                      x1={padding.left}
                      y1={y}
                      x2={width - padding.right}
                      y2={y}
                      stroke="currentColor"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x={padding.left - 12}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize={10}
                      className="fill-muted-foreground/75 text-[10px] font-mono tabular-nums select-none"
                    >
                      {formatCurrency(tick, currency, { compact: true })}
                    </text>
                  </g>
                )
              })}

              {/* Area fill */}
              {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

              {/* Previous period line (dashed) */}
              {prevLinePath && (
                <path
                  d={prevLinePath}
                  fill="none"
                  stroke="var(--color-chart-2)"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                  className="opacity-80"
                />
              )}

              {/* Current period line */}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="var(--color-chart-1, var(--color-primary))"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              )}

              {/* X-axis labels and hit targets */}
              {data.map((d, i) => {
                const x = getX(i)
                const yCurrent = getY(d.value)
                const yPrev = getY(d.previous ?? 0)
                const isHovered = hoverIndex === i

                return (
                  <g key={d.label}>
                    <text
                      x={x}
                      y={height - 12}
                      textAnchor="middle"
                      fontSize={10}
                      className={cn(
                        "fill-muted-foreground/75 text-[10px] font-medium transition-colors select-none",
                        isHovered && "fill-foreground font-semibold"
                      )}
                    >
                      {d.label}
                    </text>

                    {/* Vertical hair cursor on hover */}
                    {isHovered && (
                      <line
                        x1={x}
                        y1={padding.top}
                        x2={x}
                        y2={padding.top + innerH}
                        stroke="currentColor"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                        className="text-muted-foreground"
                      />
                    )}

                    {/* Dot for previous */}
                    {isHovered && d.previous !== undefined && (
                      <circle
                        cx={x}
                        cy={yPrev}
                        r="4"
                        fill="var(--color-chart-2)"
                        stroke="var(--color-card)"
                        strokeWidth="2"
                      />
                    )}

                    {/* Dot for current */}
                    {(isHovered || i === data.length - 1) && (
                      <circle
                        cx={x}
                        cy={yCurrent}
                        r={isHovered ? 6 : 4}
                        fill="var(--color-chart-1, var(--color-primary))"
                        stroke="var(--color-card)"
                        strokeWidth="2"
                        className="transition-[r,fill] duration-150"
                      />
                    )}

                    {/* Invisible wide hover bar */}
                    <rect
                      x={x - innerW / Math.max(data.length - 1, 1) / 2}
                      y={padding.top}
                      width={innerW / Math.max(data.length - 1, 1)}
                      height={innerH + padding.bottom}
                      fill="transparent"
                      className="cursor-pointer"
                      tabIndex={-1}
                      aria-hidden="true"
                      onMouseEnter={() => setHoverIndex(i)}
                    />
                  </g>
                )
              })}
            </svg>

            {/* Floating popover tooltip */}
            {activePoint && hoverIndex !== null && (
              <div
                className="pointer-events-none absolute -top-2 rounded-lg border border-border bg-popover/95 px-3 py-2 text-xs shadow-xl backdrop-blur-sm transition-opacity"
                style={{
                  left: `${Math.min(Math.max((getX(hoverIndex) / width) * 100, 12), 88)}%`,
                  transform: "translate(-50%, -100%)",
                }}
              >
                <p className="font-semibold text-popover-foreground mb-1">{activePoint.label}</p>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-chart-1" />
                  <span className="text-muted-foreground">Revenue:</span>
                  <span className="font-mono font-semibold text-popover-foreground">
                    {formatCurrency(activePoint.value, currency)}
                  </span>
                </div>
                {activePoint.previous !== undefined && (
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="h-2 w-2 rounded-full bg-chart-2" />
                    <span className="text-muted-foreground">Previous:</span>
                    <span className="font-mono font-semibold text-popover-foreground">
                      {formatCurrency(activePoint.previous, currency)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Summary strip + Legend */}
          <div className="mt-3 pt-3 border-t border-border/60 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <span className="text-muted-foreground">Period total: </span>
                <span className="font-mono font-semibold text-foreground">
                  {formatCurrency(periodTotal, currency, { compact: true })}
                </span>
              </div>
              {prevTotal > 0 && (
                <div>
                  <span className="text-muted-foreground">Prior period: </span>
                  <span className="font-mono font-medium text-muted-foreground">
                    {formatCurrency(prevTotal, currency, { compact: true })}
                  </span>
                </div>
              )}
              {peakPoint && (
                <div>
                  <span className="text-muted-foreground">Peak: </span>
                  <span className="font-mono font-semibold text-foreground">
                    {peakPoint.label} ({formatCurrency(peakPoint.value, currency, { compact: true })})
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-chart-1" />
                <span>Current Revenue</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-chart-2" />
                <span>Previous Period</span>
              </div>
            </div>
          </div>
        </>
      )}
    </DataCard>
  )
}

/* -------------------------------------------------------------------------- */
/*                            SalesByCategoryCard                             */
/* -------------------------------------------------------------------------- */

/**
 * Pure SVG interactive Donut chart showing category revenue breakdown.
 * Fully keyboard accessible with screen-reader live announcements.
 */
export function SalesByCategoryCard({
  title = "Sales by category",
  description = "Revenue split by product line",
  data = [],
  currency = "USD",
  className,
  loading = false,
}: SalesByCategoryCardProps) {
  const [activeSlice, setActiveSlice] = React.useState<number | null>(null)

  const total = React.useMemo(() => (data || []).reduce((acc, cur) => acc + cur.value, 0), [data])

  const palette = [
    "var(--color-chart-1)",
    "var(--color-chart-2)",
    "var(--color-chart-3)",
    "var(--color-chart-4)",
    "var(--color-chart-5)",
  ]

  // Compute donut slices
  const size = 180
  const center = size / 2
  const outerR = 76
  const innerR = 50

  let currentAngle = -Math.PI / 2

  const slices = (data || []).map((item, idx) => {
    const fraction = total > 0 ? item.value / total : 0
    const angle = fraction * 2 * Math.PI
    const startAngle = currentAngle
    const endAngle = currentAngle + angle
    currentAngle += angle

    const x1 = center + outerR * Math.cos(startAngle)
    const y1 = center + outerR * Math.sin(startAngle)
    const x2 = center + outerR * Math.cos(endAngle)
    const y2 = center + outerR * Math.sin(endAngle)

    const x3 = center + innerR * Math.cos(endAngle)
    const y3 = center + innerR * Math.sin(endAngle)
    const x4 = center + innerR * Math.cos(startAngle)
    const y4 = center + innerR * Math.sin(startAngle)

    const largeArc = angle > Math.PI ? 1 : 0

    const pathData = `M ${x1} ${y1} A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${innerR} ${innerR} 0 ${largeArc} 0 ${x4} ${y4} Z`

    return {
      ...item,
      pathData,
      color: item.color || palette[idx % palette.length],
      percentage: fraction * 100,
    }
  })

  // Keyboard navigation for donut slices
  const handleSliceKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      setActiveSlice(activeSlice === index ? null : index)
    } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault()
      setActiveSlice((index + 1) % slices.length)
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault()
      setActiveSlice((index - 1 + slices.length) % slices.length)
    } else if (e.key === "Escape") {
      e.preventDefault()
      setActiveSlice(null)
    }
  }

  return (
    <DataCard
      title={title}
      description={description}
      loading={loading}
      className={className}
      bodyClassName="flex-1 flex flex-col justify-between"
    >
      {slices.length === 0 ? (
        <div className="flex h-56 w-full flex-col items-center justify-center text-center text-muted-foreground text-[13px]">
          <p>No category breakdown available.</p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between items-center w-full">
          {/* Screen-reader ARIA live region */}
          <div className="sr-only" aria-live="polite" role="status">
            {activeSlice !== null
              ? `${slices[activeSlice].label}: ${slices[activeSlice].percentage.toFixed(
                  1
                )}% of total, ${formatCurrency(slices[activeSlice].value, currency)}`
              : `Total sales across all categories: ${formatCurrency(total, currency)}`}
          </div>

          {/* SVG Donut */}
          <div className="relative flex items-center justify-center">
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              className="overflow-visible select-none"
              role="img"
              aria-label="Sales breakdown donut chart"
            >
              {slices.map((slice, i) => {
                const isHovered = activeSlice === i
                return (
                  <path
                    key={slice.label}
                    d={slice.pathData}
                    fill={slice.color}
                    stroke="var(--color-card)"
                    strokeWidth="2.5"
                    tabIndex={0}
                    role="button"
                    aria-label={`${slice.label}: ${slice.percentage.toFixed(1)}%`}
                    className="transition-transform transition-opacity duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    style={{
                      opacity: activeSlice !== null && !isHovered ? 0.65 : 1,
                      transform: isHovered ? "scale(1.04)" : "scale(1)",
                      transformOrigin: `${center}px ${center}px`,
                    }}
                    onMouseEnter={() => setActiveSlice(i)}
                    onMouseLeave={() => setActiveSlice(null)}
                    onFocus={() => setActiveSlice(i)}
                    onBlur={() => setActiveSlice(null)}
                    onKeyDown={(e) => handleSliceKeyDown(e, i)}
                  />
                )
              })}
            </svg>

            {/* Center text in donut hole */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              {activeSlice !== null ? (
                <>
                  <span className="font-mono text-base font-bold text-foreground">
                    {slices[activeSlice].percentage.toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-muted-foreground truncate max-w-[80px]">
                    {slices[activeSlice].label}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Total
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground">
                    {formatCurrency(total, currency, { compact: true })}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Breakdown List */}
          <ul className="mt-4 w-full space-y-2" aria-label="Category breakdown list">
            {slices.map((slice, i) => (
              <li
                key={slice.label}
                tabIndex={0}
                role="button"
                aria-label={`${slice.label}: ${slice.percentage.toFixed(1)}%`}
                onMouseEnter={() => setActiveSlice(i)}
                onMouseLeave={() => setActiveSlice(null)}
                onFocus={() => setActiveSlice(i)}
                onBlur={() => setActiveSlice(null)}
                onClick={() => setActiveSlice(activeSlice === i ? null : i)}
                onKeyDown={(e) => handleSliceKeyDown(e, i)}
                className={cn(
                  "flex items-center justify-between rounded-md px-2 py-1 text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activeSlice === i
                    ? "bg-muted font-medium text-foreground"
                    : "text-muted-foreground hover:bg-muted/50"
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-foreground text-xs sm:text-sm">{slice.label}</span>
                </div>
                <span className="font-mono text-xs tabular-nums text-foreground font-medium">
                  {slice.percentage.toFixed(1)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </DataCard>
  )
}

/* -------------------------------------------------------------------------- */
/*                           TopSellingProductsCard                           */
/* -------------------------------------------------------------------------- */

export function TopSellingProductsCard({
  title = "Top selling products",
  description = "Best performers by units sold",
  products = [],
  className,
  loading = false,
  onViewAll,
}: TopSellingProductsCardProps) {
  const maxSales = Math.max(...(products || []).map((p) => p.sales), 1)

  const barPalette = [
    "bg-chart-1",
    "bg-chart-2",
    "bg-chart-3",
    "bg-chart-4",
    "bg-chart-5",
  ]

  return (
    <DataCard
      title={title}
      description={description}
      loading={loading}
      className={className}
      bodyClassName="flex-1 flex flex-col justify-between"
      action={
        onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-[13px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            All products
          </button>
        )
      }
    >
      {products.length === 0 ? (
        <div className="flex h-56 w-full flex-col items-center justify-center text-center text-muted-foreground text-[13px]">
          <p>No products to display.</p>
        </div>
      ) : (
        <>
          {/* Horizontal Bar Chart View */}
          <div className="space-y-3 pb-3">
            {products.slice(0, 5).map((p, i) => {
              const pct = Math.round((p.sales / maxSales) * 100)
              return (
                <div key={p.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="truncate font-medium text-foreground max-w-[200px]">
                      {p.name}
                    </span>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      {formatNumber(p.sales)}
                    </span>
                  </div>
                  <div
                    className="h-2 w-full rounded-full bg-muted overflow-hidden"
                    role="progressbar"
                    aria-valuenow={p.sales}
                    aria-valuemin={0}
                    aria-valuemax={maxSales}
                    aria-label={`${p.name}: ${formatNumber(p.sales)} units sold`}
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-500",
                        barPalette[i % barPalette.length]
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          {/* Product Rating Tiles */}
          <ul className="mt-2 space-y-2 pt-2 border-t border-border/70">
            {products.slice(0, 3).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-border/80 bg-muted/30 px-3 py-2 text-sm transition-colors hover:bg-muted/60"
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate font-medium text-foreground text-[15px]">{p.name}</p>
                  <p className="truncate text-[13px] text-muted-foreground">
                    {p.category} · {p.sku}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0 text-[13px]">
                  {p.rating && (
                    <span className="inline-flex items-center gap-1 text-chart-3 font-medium">
                      <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      {p.rating.toFixed(1)}
                    </span>
                  )}
                  <span className="font-mono tabular-nums font-semibold text-foreground">
                    {formatNumber(p.sales)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </DataCard>
  )
}

/* -------------------------------------------------------------------------- */
/*                            CustomerGrowthCard                              */
/* -------------------------------------------------------------------------- */

export function CustomerGrowthCard({
  title = "Customer growth",
  description = "New customers and orders per month",
  eyebrow = "+19.2%",
  totalCustomers = 0,
  monthlyNew = 0,
  points = [],
  className,
  loading = false,
}: CustomerGrowthCardProps) {
  const uniqueId = React.useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const gradientId = `growthArea-${uniqueId}`

  const maxVal = points && points.length > 0 ? Math.max(...points.map((p) => p.value), 1) : 100
  const minVal = points && points.length > 0 ? Math.min(...points.map((p) => p.value), 0) : 0

  const width = 540
  const height = 150
  const pad = { top: 12, right: 16, bottom: 28, left: 16 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom

  const getX = (idx: number) => pad.left + (idx / Math.max(points.length - 1, 1)) * innerW
  const getY = (val: number) =>
    pad.top + innerH - ((val - minVal) / (maxVal - minVal || 1)) * innerH

  let path = ""
  if (points && points.length > 0) {
    path = `M ${getX(0)} ${getY(points[0].value)}`
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = { x: getX(i), y: getY(points[i].value) }
      const p2 = { x: getX(i + 1), y: getY(points[i + 1].value) }
      const cx = (p1.x + p2.x) / 2
      path += ` C ${cx} ${p1.y}, ${cx} ${p2.y}, ${p2.x} ${p2.y}`
    }
  }

  const area =
    points && points.length > 0
      ? `${path} L ${getX(points.length - 1)} ${pad.top + innerH} L ${getX(0)} ${pad.top + innerH} Z`
      : ""

  return (
    <DataCard
      title={title}
      description={description}
      eyebrow={eyebrow}
      loading={loading}
      className={className}
      bodyClassName="flex-1 flex flex-col justify-between"
    >
      {/* Headline Metric */}
      <div className="flex items-center gap-3 pb-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-chart-1/10 text-chart-1 border border-chart-1/20">
          <Users className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="font-mono text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {formatNumber(totalCustomers)}
          </p>
          <p className="text-[13px] text-muted-foreground">total active customers</p>
        </div>
        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-chart-2/10 px-2.5 py-1 text-xs font-semibold text-chart-2 border border-chart-2/25">
          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
          +{formatNumber(monthlyNew)}
        </span>
      </div>

      {/* Sparkline Area */}
      <div className="w-full mt-auto pt-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible select-none"
          role="img"
          aria-label="Customer growth monthly sparkline"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-chart-2)" stopOpacity="0.35" />
              <stop offset="100%" stopColor="var(--color-chart-2)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Area Fill */}
          {area && <path d={area} fill={`url(#${gradientId})`} />}

          {/* Curve */}
          {path && (
            <path
              d={path}
              fill="none"
              stroke="var(--color-chart-2)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          )}

          {/* Month labels */}
          {points.map((p, idx) => (
            <text
              key={p.label}
              x={getX(idx)}
              y={height - 6}
              textAnchor="middle"
              fontSize={10}
              className="fill-muted-foreground/75 text-[10px] font-medium select-none"
            >
              {p.label}
            </text>
          ))}
        </svg>
      </div>
    </DataCard>
  )
}

/* -------------------------------------------------------------------------- */
/*                            InventoryAlertsCard                             */
/* -------------------------------------------------------------------------- */

export function InventoryAlertsCard({
  title = "Inventory alerts",
  description = "Products running low or out of stock",
  items = [],
  className,
  loading = false,
}: InventoryAlertsCardProps) {
  const alertCount = (items || []).filter((i) => i.status !== "active" || i.stock < 100).length

  return (
    <DataCard
      title={title}
      description={description}
      eyebrow={alertCount > 0 ? `${alertCount} ALERTS` : undefined}
      loading={loading}
      className={className}
      bodyClassName="flex-1 flex flex-col justify-between"
    >
      {items.length === 0 ? (
        <div className="flex h-56 w-full flex-col items-center justify-center text-center text-muted-foreground text-[13px]">
          <p>No inventory alerts at this time.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const isOut = item.status === "out_of_stock" || item.stock === 0
            return (
              <li
                key={item.id}
                className="flex items-start gap-3 rounded-lg border border-border/80 bg-muted/30 p-3 transition-colors hover:bg-muted/50"
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
                    isOut
                      ? "bg-destructive/10 text-destructive border-destructive/20"
                      : "bg-chart-3/10 text-chart-3 border-chart-3/20"
                  )}
                >
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[15px] font-medium text-foreground">
                      {item.name}
                    </p>
                    <StatusBadge tone={isOut ? "destructive" : "warning"}>
                      {isOut ? "Out Of stock" : "Low stock"}
                    </StatusBadge>
                  </div>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    {item.sku} ·{" "}
                    <span
                      className={cn(
                        isOut
                          ? "text-destructive font-semibold"
                          : "text-chart-3 font-medium"
                      )}
                    >
                      {isOut ? "Out of stock" : `${formatNumber(item.stock)} units left`}
                    </span>
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </DataCard>
  )
}

/* -------------------------------------------------------------------------- */
/*                             RecentOrdersCard                               */
/* -------------------------------------------------------------------------- */

export function RecentOrdersCard({
  title = "Recent orders",
  description = "Latest customer transactions",
  orders = [],
  className,
  loading = false,
  footerLinkText = "View all orders →",
  onFooterClick,
}: RecentOrdersCardProps) {
  const statusTones: Record<
    OrderStatus,
    "success" | "warning" | "destructive" | "info" | "neutral"
  > = {
    paid: "success",
    pending: "warning",
    refunded: "neutral",
    shipped: "info",
    failed: "destructive",
  }

  return (
    <DataCard
      title={title}
      description={description}
      flush
      loading={loading}
      className={className}
      bodyClassName="flex-1 flex flex-col justify-between"
      footer={
        onFooterClick && (
          <button
            type="button"
            onClick={onFooterClick}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {footerLinkText}
          </button>
        )
      }
    >
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left text-sm" aria-label={title || "Recent customer orders"}>
          <thead className="border-b border-border/70 bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th scope="col" className="px-5 py-3">Reference</th>
              <th scope="col" className="px-5 py-3">Customer</th>
              <th scope="col" className="px-5 py-3">Items</th>
              <th scope="col" className="px-5 py-3">Amount</th>
              <th scope="col" className="px-5 py-3">Status</th>
              <th scope="col" className="px-5 py-3">When</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground text-[13px]">
                  No recent orders recorded
                </td>
              </tr>
            ) : (
              orders.map((order) => (
                <tr key={order.id} className="transition-colors hover:bg-muted/40">
                  <td className="px-5 py-3.5 font-mono text-[13px] font-medium text-foreground">
                    {order.reference}
                  </td>
                  <td className="px-5 py-3.5 text-[15px] font-medium text-foreground">{order.customer}</td>
                  <td className="px-5 py-3.5 font-mono text-[13px] text-muted-foreground tabular-nums">
                    {order.items}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[18px] font-semibold text-foreground tabular-nums">
                    {formatCurrency(order.amount, order.currency || "USD")}
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge tone={statusTones[order.status]} dot>
                      {order.status}
                    </StatusBadge>
                  </td>
                  <td className="px-5 py-3.5 text-[13px] text-muted-foreground">{order.when}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </DataCard>
  )
}

/* -------------------------------------------------------------------------- */
/*                            RecentActivityCard                              */
/* -------------------------------------------------------------------------- */

export function RecentActivityCard({
  title = "Recent activity",
  description = "Live actions across your team",
  activities = [],
  className,
  loading = false,
  footerLinkText = "View full timeline →",
  onFooterClick,
}: RecentActivityCardProps) {
  const actionConfig: Record<
    ActivityItem["action"],
    { icon: React.ComponentType<{ className?: string }>; tone: string }
  > = {
    updated: {
      icon: Pencil,
      tone: "bg-chart-1/10 text-chart-1 border-chart-1/20",
    },
    created: {
      icon: UserPlus,
      tone: "bg-chart-2/10 text-chart-2 border-chart-2/20",
    },
    logged_in: {
      icon: UserCheck,
      tone: "bg-muted text-muted-foreground border-border",
    },
    order: {
      icon: ShoppingCart,
      tone: "bg-primary/10 text-primary border-primary/20",
    },
    refunded: {
      icon: RotateCcw,
      tone: "bg-chart-3/10 text-chart-3 border-chart-3/20",
    },
    alert: {
      icon: AlertTriangle,
      tone: "bg-destructive/10 text-destructive border-destructive/20",
    },
  }

  return (
    <DataCard
      title={title}
      description={description}
      loading={loading}
      className={className}
      bodyClassName="flex-1 flex flex-col justify-between"
      footer={
        onFooterClick && (
          <button
            type="button"
            onClick={onFooterClick}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {footerLinkText}
          </button>
        )
      }
    >
      {activities.length === 0 ? (
        <div className="flex h-56 w-full flex-col items-center justify-center text-center text-muted-foreground text-[13px]">
          <p>No recent activity recorded.</p>
        </div>
      ) : (
        <ol className="relative space-y-4 pl-2">
          {/* Timeline connecting line */}
          <span
            className="absolute left-[23px] top-3 bottom-3 w-[1px] bg-border"
            aria-hidden="true"
          />

          {activities.map((a) => {
            const cfg = actionConfig[a.action] || actionConfig.updated
            const Icon = cfg.icon

            return (
              <li key={a.id} className="relative flex items-start gap-3">
                <span
                  className={cn(
                    "relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ring-4 ring-card",
                    cfg.tone
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>

                <div className="min-w-0 flex-1 pt-0.5">
                  <p className="text-[13px] sm:text-[15px] text-foreground leading-snug">
                    <span className="font-semibold">{a.actor}</span>{" "}
                    <span className="text-muted-foreground">·</span> {a.summary}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    {a.when}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </DataCard>
  )
}

/* -------------------------------------------------------------------------- */
/*                          AdminDashboardCards Grid                          */
/* -------------------------------------------------------------------------- */

export interface AdminDashboardCardsProps {
  stats?: StatCardProps[]
  revenueData?: RevenuePoint[]
  categoryData?: CategoryShare[]
  topProducts?: ProductRankingItem[]
  customerGrowth?: {
    total: number
    monthlyNew: number
    points: { label: string; value: number }[]
  }
  inventoryAlerts?: InventoryAlertItem[]
  orders?: OrderItem[]
  activities?: ActivityItem[]
  className?: string
  loading?: boolean
}

/**
 * Composite block rendering the full, responsive admin dashboard grid.
 */
export function AdminDashboardCards({
  stats,
  revenueData,
  categoryData,
  topProducts,
  customerGrowth,
  inventoryAlerts,
  orders,
  activities,
  className,
  loading = false,
}: AdminDashboardCardsProps) {
  return (
    <div className={cn("space-y-6 w-full", className)}>
      {/* Row 1: KPI Stat Cards */}
      {stats && stats.length > 0 && (
        <div className="grid grid-cols-1 min-[520px]:grid-cols-2 min-[640px]:grid-cols-4 lg:grid-cols-4 gap-3.5 items-stretch">
          {stats.map((s, idx) => (
            <StatCard key={s.label || idx} {...s} loading={loading || s.loading} className={cn("h-full", s.className)} />
          ))}
        </div>
      )}

      {/* Row 2: Revenue Overview (2 cols) + Sales by Category (1 col) */}
      {(revenueData || categoryData) && (
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
          {revenueData && (
            <div className="lg:col-span-2 h-full flex flex-col">
              <RevenueOverviewCard data={revenueData} loading={loading} className="h-full" />
            </div>
          )}
          {categoryData && (
            <div className="h-full flex flex-col">
              <SalesByCategoryCard data={categoryData} loading={loading} className="h-full" />
            </div>
          )}
        </div>
      )}

      {/* Row 3: Top Selling (1 col) + Customer Growth (1 col) + Inventory Alerts (1 col) */}
      {(topProducts || customerGrowth || inventoryAlerts) && (
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
          {topProducts && (
            <div className="h-full flex flex-col">
              <TopSellingProductsCard products={topProducts} loading={loading} className="h-full" />
            </div>
          )}
          {customerGrowth && (
            <div className="h-full flex flex-col">
              <CustomerGrowthCard
                totalCustomers={customerGrowth.total}
                monthlyNew={customerGrowth.monthlyNew}
                points={customerGrowth.points}
                loading={loading}
                className="h-full"
              />
            </div>
          )}
          {inventoryAlerts && (
            <div className="h-full flex flex-col">
              <InventoryAlertsCard items={inventoryAlerts} loading={loading} className="h-full" />
            </div>
          )}
        </div>
      )}

      {/* Row 4: Recent Orders (2 cols) + Recent Activity (1 col) */}
      {(orders || activities) && (
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
          {orders && (
            <div className="lg:col-span-2 h-full flex flex-col">
              <RecentOrdersCard orders={orders} loading={loading} className="h-full" />
            </div>
          )}
          {activities && (
            <div className="h-full flex flex-col">
              <RecentActivityCard activities={activities} loading={loading} className="h-full" />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default AdminDashboardCards
