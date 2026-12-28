import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { api, hasPermission, type Company, type PaymentStatus, type QuotationProgress, type WorkStatus } from '../services/api'
import { getCreatedByName } from './quotationListHelpers'
import {
  CANCEL_REASON_MAX_LENGTH,
  PAYMENT_STATUS_OPTIONS,
  WORK_STATUS_OPTIONS,
  getProgressActions,
  hasProgress,
  matchesProgressFilter,
  paymentStatusLabel,
  workStatusLabel,
} from '../utils/quotationProgress'
import { exportSavedCostProfitPDF, exportSavedQuotationPDF } from '../utils/savedQuotationExports'
import './QuotationList.css'

type Quotation = {
  id: string
  number: string
  company_id?: string | null
  companyId?: string | null
  customerName?: string | null
  customer_name?: string | null
  projectName?: string | null
  project_name?: string | null
  vesselName?: string | null
  description?: string | null
  issueDate?: string
  issue_date?: string
  validUntil?: string | null
  valid_until?: string | null
  status: string
  currency?: string
  total: string | number
  created_by_name?: string | null
  // Extra fields the list API already returns, shown only in the detail modal
  customerCompany?: string | null
  location?: string | null
  partsSubtotal?: string | number | null
  shippingTotal?: string | number | null
  importTaxTotal?: string | number | null
  ctlTotal?: string | number | null
  discountAmount?: string | number | null
  updatedAt?: string | null
  // Payment / job status, only on accepted quotations
  paymentStatus?: PaymentStatus | null
  paymentStatusUpdatedAt?: string | null
  paymentStatusUpdatedByName?: string | null
  workStatus?: WorkStatus | null
  workStatusUpdatedAt?: string | null
  workStatusUpdatedByName?: string | null
  cancelReason?: string | null
}

type QuotationListProps = {
  onView: (quotationId: string) => void
  onCreate?: () => void
  // v190 navigation pass: optional so existing callers keep working.
  // App.tsx passes the real URL / logout handler; the page still renders
  // fine (and is still independently testable) without them.
  backToCirrusUrl?: string
  onLogout?: () => void
  // claude_prompt.txt ("v186 -- Quotation Authorization & Editing Workflow
  // Refactor"): lets this list's own Revise action land directly in the
  // new Draft's edit form, the same way QuotationView's Revise already
  // does -- optional so existing callers that only pass onView keep
  // working (Revise simply falls back to onView for those).
  onEdit?: (quotationId: string) => void
  // Opens the Quotation Dashboard page; the button is hidden when not passed.
  onDashboard?: () => void
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Status' },
  { value: 'draft', label: 'Draft' },
  { value: 'sent', label: 'Sent' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'expired', label: 'Expired' },
]

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const

// Page buttons: first, last, current ±1, with gaps shown as ellipses
function getPageItems(current: number, total: number): (number | 'gap-start' | 'gap-end')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)

  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  const items: (number | 'gap-start' | 'gap-end')[] = [1]

  if (start > 2) items.push('gap-start')
  for (let page = start; page <= end; page += 1) items.push(page)
  if (end < total - 1) items.push('gap-end')
  items.push(total)

  return items
}

type SortOption = 'default' | 'date-desc' | 'date-asc' | 'total-desc' | 'total-asc'

function formatDate(value?: string | null) {
  if (!value) return '-'

  const dateValue = value.slice(0, 10)
  const [year, month, day] = dateValue.split('-').map(Number)

  if (!year || !month || !day) return '-'

  return new Date(year, month - 1, day).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatDateTime(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleString('en-GB', {
    timeZone: 'Asia/Bangkok',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function formatMoney(value: string | number, currency = 'THB') {
  const amount = Number(value || 0)

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

function getCustomerName(quotation: Quotation) {
  return quotation.customerName || quotation.customer_name || 'No customer'
}

function getProjectName(quotation: Quotation) {
  return quotation.projectName || quotation.project_name || '-'
}

function getVesselName(quotation: Quotation) {
  return quotation.vesselName || '-'
}

function getJobDescription(quotation: Quotation) {
  return quotation.description || '-'
}

function getIssueDate(quotation: Quotation) {
  return quotation.issueDate || quotation.issue_date
}

function getValidUntil(quotation: Quotation) {
  return quotation.validUntil || quotation.valid_until
}

function getStatusLabel(status: string) {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

function getCompanyCode(
  quotation: Quotation,
  companies: Company[],
) {
  const companyId = quotation.company_id || quotation.companyId
  const company = companies.find((item) => item.id === companyId)

  return company?.code?.toUpperCase() || '-'
}

// claude_prompt.txt ("Restyle the Quotation List page ... and make Cost &
// Profit open the specific quotation"), Part B: /cost-and-profit only ever
// fetches one month at a time, so the link must carry both this
// quotation's real id (the same identifier onView/onEdit already use, not
// its display `number`) and the month its issueDate falls in -- that page
// has no way to search across months on its own. With no issue date (should
// not happen in practice), falls back to the plain overview link rather
// than guessing a month.
function getCostProfitHref(quotation: Quotation): string {
  const issueDate = getIssueDate(quotation)
  const month = issueDate ? issueDate.slice(0, 7) : null

  if (!month) return '/cost-and-profit'

  return `/cost-and-profit?quotationId=${encodeURIComponent(quotation.id)}&month=${encodeURIComponent(month)}`
}

function QuotationList({ onView, onCreate, onEdit, onDashboard, backToCirrusUrl, onLogout }: QuotationListProps) {
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [companies, setCompanies] = useState<Company[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [companyFilter, setCompanyFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentStatus>('all')
  const [workFilter, setWorkFilter] = useState<'all' | WorkStatus>('all')
  const [progressBusyId, setProgressBusyId] = useState<string | null>(null)
  const [progressError, setProgressError] = useState('')
  const [cancelDraft, setCancelDraft] = useState<{ id: string; reason: string } | null>(null)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  // claude_prompt.txt ("v186"): Revise is its own per-row async action,
  // separate from updatingId (status-change) above.
  const [revisingId, setRevisingId] = useState<string | null>(null)
  const [reviseError, setReviseError] = useState('')
  // claude_prompt.txt ("Investigate and fix -- Company filter ... cannot be
  // selected"): diagnostic only, not a confirmed fix for an unconfirmed
  // cause (see progress_log_v2.md for the full investigation). loadCompanies()
  // previously swallowed a failed fetch with only a console.error -- unlike
  // loadQuotations() right above it, which already surfaces its own
  // failures via `error`. If the real cause of the reported symptom turns
  // out to be a failed/forbidden request (not yet confirmed either way),
  // this makes it visible instead of silently leaving the filter showing
  // only "All Companies".
  const [companiesError, setCompaniesError] = useState('')
  const [pdfExport, setPdfExport] = useState<{ id: string; kind: 'quotation' | 'cost-profit' } | null>(null)
  const [pdfExportError, setPdfExportError] = useState('')
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(20)
  const [sortBy, setSortBy] = useState<SortOption>('default')
  const listCardRef = useRef<HTMLDivElement | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const detailDialogRef = useRef<HTMLDialogElement | null>(null)

  // Native <dialog>: showModal gives focus trapping, Esc to close and a backdrop
  useEffect(() => {
    const dialog = detailDialogRef.current
    if (!dialog) return
    if (detailId && !dialog.open) dialog.showModal()
    if (!detailId && dialog.open) dialog.close()
  }, [detailId])

  useEffect(() => {
    if (!openMenuId) return

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!target?.closest('.quotation-more-menu')) {
        setOpenMenuId(null)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuId(null)
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [openMenuId])

  const loadQuotations = async () => {
    try {
      const result = (await api.listQuotations()) as unknown

      const rows = Array.isArray(result)
        ? result
        : Array.isArray((result as { quotations?: unknown })?.quotations)
          ? (result as { quotations: Quotation[] }).quotations
          : []

      setQuotations(rows as Quotation[])
    } catch (err) {
      console.error('Failed to load quotations:', err)
      setLoadError(err instanceof Error ? err.message : 'Failed to load quotations')
    } finally {
      setLoading(false)
    }
  }

  const loadCompanies = async () => {
    try {
      const result = await api.listCompanies()
      setCompanies(result.filter((company) => company.isActive))
    } catch (err) {
      console.error('Failed to load companies:', err)
      setCompaniesError(err instanceof Error ? err.message : 'Failed to load companies')
    }
  }

  const updateStatus = async (quotationId: string, status: string) => {
    setUpdatingId(quotationId)
    setError('')

    try {
      const result = await api.updateQuotationStatus(quotationId, status)

      const nextStatus = result?.quotation?.status || status
      setQuotations((current) =>
        current.map((quotation) =>
          quotation.id === quotationId
            ? {
                ...quotation,
                status: nextStatus,
                // The backend starts payment / job tracking on accept; mirrored here until the next reload
                ...(nextStatus === 'accepted'
                  ? { paymentStatus: 'unpaid' as const, workStatus: 'in_progress' as const, paymentStatusUpdatedAt: new Date().toISOString(), workStatusUpdatedAt: new Date().toISOString() }
                  : {}),
              }
            : quotation,
        ),
      )
    } catch (err) {
      console.error('Failed to update quotation status:', err)
      setError(err instanceof Error ? err.message : 'Failed to update quotation status')
    } finally {
      setUpdatingId(null)
    }
  }

  // Applies a payment / job change and merges the server's fresh values into the row
  const runProgressChange = async (quotationId: string, change: () => Promise<{ quotation: QuotationProgress }>) => {
    setProgressBusyId(quotationId)
    setProgressError('')
    try {
      const { quotation: progress } = await change()
      setQuotations((current) => current.map((quotation) => (quotation.id === quotationId ? { ...quotation, ...progress } : quotation)))
      setCancelDraft(null)
    } catch (err) {
      console.error('Failed to update payment / job status:', err)
      setProgressError(err instanceof Error ? err.message : 'Failed to update payment / job status')
    } finally {
      setProgressBusyId(null)
    }
  }

  const handlePaymentChange = (quotation: Quotation, paymentStatus: PaymentStatus) => {
    if (paymentStatus === quotation.paymentStatus) return
    void runProgressChange(quotation.id, () => api.updatePaymentStatus(quotation.id, paymentStatus))
  }

  const handleMarkCompleted = (quotation: Quotation) => {
    if (!window.confirm(`Mark ${quotation.number} as completed? This cannot be undone, and the payment status will be locked.`)) return
    void runProgressChange(quotation.id, () => api.updateWorkStatus(quotation.id, 'completed'))
  }

  const handleConfirmCancel = (quotation: Quotation, reason: string) => {
    if (!reason.trim()) return
    if (!window.confirm(`Cancel the job for ${quotation.number}? This cannot be undone, and it will no longer count in accepted totals.`)) return
    void runProgressChange(quotation.id, () => api.updateWorkStatus(quotation.id, 'cancelled', reason.trim()))
  }

  // claude_prompt.txt ("v186"): the list's own Revise entry point -- same
  // backend call and same "navigate into the new Draft" behavior as
  // QuotationView's Revise button. The source quotation's row is untouched;
  // this list isn't re-fetched since the new Draft isn't shown here until
  // the user navigates back.
  const handleRevise = async (quotationId: string) => {
    setRevisingId(quotationId)
    setReviseError('')
    try {
      const result = await api.createRevision(quotationId)
      if (onEdit) onEdit(result.id)
      else onView(result.id)
    } catch (err) {
      console.error('Failed to create revision:', err)
      setReviseError(err instanceof Error ? err.message : 'Failed to create revision')
    } finally {
      setRevisingId(null)
    }
  }

  // Downloads the row's own Quotation / Cost & Profit PDF without opening its page
  const handlePdfExport = async (quotation: Quotation, kind: 'quotation' | 'cost-profit') => {
    setPdfExport({ id: quotation.id, kind })
    setPdfExportError('')
    try {
      if (kind === 'quotation') await exportSavedQuotationPDF(quotation.id)
      else await exportSavedCostProfitPDF(quotation.id)
    } catch (err) {
      console.error('Failed to export PDF:', err)
      setPdfExportError(`${quotation.number}: ${err instanceof Error ? err.message : 'Failed to export PDF'}`)
    } finally {
      setPdfExport(null)
    }
  }

  const refreshList = () => {
    setLoading(true)
    setLoadError('')
    setCompaniesError('')
    void loadQuotations()
    void loadCompanies()
  }

  useEffect(() => {
    void loadQuotations()
    void loadCompanies()
  }, [])

  const companyFilteredQuotations = useMemo(() => {
    if (companyFilter === 'all') return quotations

    return quotations.filter(
      (quotation) =>
        (quotation.company_id || quotation.companyId) === companyFilter,
    )
  }, [quotations, companyFilter])

  const summary = useMemo(() => ({
    total: companyFilteredQuotations.length,
    draft: companyFilteredQuotations.filter((item) => item.status.toLowerCase() === 'draft').length,
    sent: companyFilteredQuotations.filter((item) => item.status.toLowerCase() === 'sent').length,
    accepted: companyFilteredQuotations.filter((item) => item.status.toLowerCase() === 'accepted').length,
    rejected: companyFilteredQuotations.filter((item) => item.status.toLowerCase() === 'rejected').length,
    expired: companyFilteredQuotations.filter((item) => item.status.toLowerCase() === 'expired').length,
    completed: companyFilteredQuotations.filter((item) => hasProgress(item) && item.workStatus === 'completed').length,
    cancelled: companyFilteredQuotations.filter((item) => hasProgress(item) && item.workStatus === 'cancelled').length,
  }), [companyFilteredQuotations])

  const filteredQuotations = useMemo(() => {
    const keyword = search.trim().toLowerCase()

    return companyFilteredQuotations.filter((quotation) => {
      const number = (quotation.number || '').toLowerCase()
      const customer = getCustomerName(quotation).toLowerCase()
      const project = getProjectName(quotation).toLowerCase()
      const vessel = getVesselName(quotation).toLowerCase()
      const description = getJobDescription(quotation).toLowerCase()

      const matchesSearch =
        !keyword ||
        number.includes(keyword) ||
        customer.includes(keyword) ||
        project.includes(keyword) ||
        vessel.includes(keyword) ||
        description.includes(keyword)

      const matchesStatus =
        statusFilter === 'all' || quotation.status.toLowerCase() === statusFilter

      const issueDate = getIssueDate(quotation)?.slice(0, 10) || ''
      const validUntil = getValidUntil(quotation)?.slice(0, 10) || ''

      const matchesDate =
        (!dateFrom && !dateTo) ||
        [issueDate, validUntil].some((date) =>
          Boolean(date) &&
          (!dateFrom || date >= dateFrom) &&
          (!dateTo || date <= dateTo),
        )

      const matchesProgress = matchesProgressFilter(quotation, paymentFilter, workFilter)

      return matchesSearch && matchesStatus && matchesDate && matchesProgress
    })
  }, [companyFilteredQuotations, search, statusFilter, dateFrom, dateTo, paymentFilter, workFilter])

  const toggleSort = (column: 'date' | 'total') => {
    setSortBy((current) => {
      if (column === 'date') {
        if (current === 'date-desc') return 'date-asc'
        if (current === 'date-asc') return 'default'
        return 'date-desc'
      }
      if (current === 'total-desc') return 'total-asc'
      if (current === 'total-asc') return 'default'
      return 'total-desc'
    })
  }

  const sortedQuotations = useMemo(() => {
    if (sortBy === 'default') return filteredQuotations
    const copy = [...filteredQuotations]
    if (sortBy === 'date-desc' || sortBy === 'date-asc') {
      const dir = sortBy === 'date-desc' ? -1 : 1
      copy.sort((a, b) => {
        const da = getIssueDate(a) || ''
        const db = getIssueDate(b) || ''
        return da.localeCompare(db) * dir
      })
    } else {
      const dir = sortBy === 'total-desc' ? -1 : 1
      copy.sort((a, b) => (Number(a.total || 0) - Number(b.total || 0)) * dir)
    }
    return copy
  }, [filteredQuotations, sortBy])

  useEffect(() => {
    setCurrentPage(1)
  }, [search, companyFilter, statusFilter, dateFrom, dateTo, sortBy, pageSize, paymentFilter, workFilter])

  const totalPages = Math.max(1, Math.ceil(sortedQuotations.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const startIndex = (safePage - 1) * pageSize
  const paginatedQuotations = sortedQuotations.slice(startIndex, startIndex + pageSize)
  const showingStart = sortedQuotations.length === 0 ? 0 : startIndex + 1
  const showingEnd = Math.min(startIndex + pageSize, sortedQuotations.length)

  const goToPage = (nextPage: number) => {
    setOpenMenuId(null)
    setCurrentPage(nextPage)
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    listCardRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    })
  }

  const clearDateFilters = () => {
    setDateFrom('')
    setDateTo('')
  }

  const displayFilterDate = (value: string) => {
    if (!value) return 'dd/mm/yyyy'
    const [year, month, day] = value.split('-')
    return `${day}/${month}/${year}`
  }

  const clearFilters = () => {
    setSearch('')
    setCompanyFilter('all')
    setStatusFilter('all')
    setPaymentFilter('all')
    setWorkFilter('all')
    clearDateFilters()
  }

  const hasFilters = Boolean(
    search.trim() ||
    companyFilter !== 'all' ||
    statusFilter !== 'all' ||
    paymentFilter !== 'all' ||
    workFilter !== 'all' ||
    dateFrom ||
    dateTo,
  )

  const selectedCompanyName = companies.find(
    (company) => company.id === companyFilter,
  )?.name

  const detailQuotation = detailId ? quotations.find((item) => item.id === detailId) ?? null : null

  const openDetails = (quotationId: string) => {
    setOpenMenuId(null)
    setProgressError('')
    setCancelDraft(null)
    setDetailId(quotationId)
  }

  // A click on the row opens details unless it landed on a control inside the row
  const handleRowClick = (event: ReactMouseEvent<HTMLTableRowElement>, quotationId: string) => {
    const target = event.target as HTMLElement
    if (target.closest('button, a, select, input, label, [role="menu"]')) return
    openDetails(quotationId)
  }

  return (
    <div className="quotation-list-page qt-list page-enter">
      <div className="quotation-list-header">
        <div>
          <h1>Quotations</h1>
          {selectedCompanyName && <p>{selectedCompanyName}</p>}
        </div>

        <div className="quotation-list-header-actions">
          {backToCirrusUrl && (
            <a
              className="quotation-btn quotation-btn-back"
              href={backToCirrusUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5M12.5 9.25v3.25a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3.25" />
              </svg>
              Back to Cirrus
            </a>
          )}

          {onLogout && (
            <button
              type="button"
              className="quotation-btn quotation-btn-logout"
              onClick={onLogout}
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 2.5H3.5A1 1 0 0 0 2.5 3.5v9a1 1 0 0 0 1 1H6M10.5 11.5 14 8l-3.5-3.5M14 8H6" />
              </svg>
              Log out
            </button>
          )}

          {(backToCirrusUrl || onLogout) && (
            <span className="quotation-header-divider" aria-hidden="true" />
          )}

          {onDashboard && (
            <button
              type="button"
              className="quotation-btn quotation-btn-header-secondary"
              onClick={onDashboard}
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2.5 2.5h4.5v5H2.5zM9 2.5h4.5v3H9zM9 7.5h4.5v6H9zM2.5 9.5h4.5v4H2.5z" />
              </svg>
              Dashboard
            </button>
          )}

          <button
            type="button"
            className="quotation-btn quotation-btn-header-secondary"
            onClick={refreshList}
            disabled={loading}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 3v3.5H10" />
            </svg>
            Refresh
          </button>

          {onCreate && (
            <button
              type="button"
              className="quotation-btn quotation-btn-primary"
              onClick={onCreate}
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8 3.25v9.5M3.25 8h9.5" />
              </svg>
              New Quotation
            </button>
          )}
        </div>
      </div>

      <div className="quotation-stat-grid">
        {([
          ['all', 'Total Quotations', summary.total],
          ['draft', 'Draft', summary.draft],
          ['sent', 'Sent', summary.sent],
          ['accepted', 'Accepted', summary.accepted],
          ['rejected', 'Rejected', summary.rejected],
          ['expired', 'Expired', summary.expired],
        ] as const).map(([status, label, count]) => (
          <button
            key={status}
            type="button"
            className={`quotation-stat-card qt-stat-${status === 'all' ? 'total' : status}`}
            aria-pressed={statusFilter === status && workFilter === 'all'}
            aria-label={`${label}, ${count} quotations`}
            onClick={() => {
              setStatusFilter(status)
              setWorkFilter('all')
            }}
          >
            <span>{label}</span>
            <strong>{count}</strong>
          </button>
        ))}
        {([
          ['completed', 'Completed', summary.completed],
          ['cancelled', 'Cancelled', summary.cancelled],
        ] as const).map(([work, label, count]) => (
          <button
            key={work}
            type="button"
            className={`quotation-stat-card qt-stat-work-${work}`}
            aria-pressed={workFilter === work}
            aria-label={`${label} jobs, ${count} quotations`}
            onClick={() => {
              setStatusFilter('all')
              setWorkFilter(work)
            }}
          >
            <span>{label}</span>
            <strong>{count}</strong>
          </button>
        ))}
      </div>

      <div className="quotation-list-card" ref={listCardRef}>
        <div className="quotation-list-toolbar">
          <div className="quotation-list-toolbar-left">
            <div className="quotation-search">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="m21 21-4.35-4.35m1.35-5.15a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              </svg>
              <input
                type="search"
                aria-label="Search by quotation number, customer, vessel, project or job description"
                placeholder="Search quotations"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <select
              className="quotation-filter"
              value={companyFilter}
              onChange={(event) => setCompanyFilter(event.target.value)}
              aria-label="Filter by company"
            >
              <option value="all">All Companies</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>

            <select
              className="quotation-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filter by status"
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <select
              className="quotation-filter"
              value={paymentFilter}
              onChange={(event) => setPaymentFilter(event.target.value as 'all' | PaymentStatus)}
              aria-label="Filter by payment status"
            >
              <option value="all">All Payments</option>
              {PAYMENT_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <select
              className="quotation-filter"
              value={workFilter}
              onChange={(event) => setWorkFilter(event.target.value as 'all' | WorkStatus)}
              aria-label="Filter by job status"
            >
              <option value="all">All Jobs</option>
              {WORK_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <div className="quotation-date-filter" role="group" aria-label="Filter by date range">
              <label htmlFor="quotation-date-from">From</label>
              <div className="quotation-date-input">
                <span aria-hidden="true">{displayFilterDate(dateFrom)}</span>
                <input
                  id="quotation-date-from"
                  className="quotation-filter"
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(event) => setDateFrom(event.target.value)}
                />
              </div>

              <label htmlFor="quotation-date-to">To</label>
              <div className="quotation-date-input">
                <span aria-hidden="true">{displayFilterDate(dateTo)}</span>
                <input
                  id="quotation-date-to"
                  className="quotation-filter"
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(event) => setDateTo(event.target.value)}
                />
              </div>

              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  className="quotation-btn quotation-btn-secondary"
                  onClick={clearDateFilters}
                >
                  Clear dates
                </button>
              )}
            </div>

            {hasFilters && (
              <button
                type="button"
                className="quotation-btn quotation-btn-secondary"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>

          <div className="quotation-result-count" role="status">
            {!loading && !loadError &&
              `${filteredQuotations.length} of ${companyFilteredQuotations.length} quotations`}
          </div>
        </div>

        {error && <div className="quotation-list-error" role="alert">{error}</div>}
        {reviseError && <div className="quotation-list-error" role="alert">{reviseError}</div>}
        {pdfExportError && <div className="quotation-list-error" role="alert">PDF export: {pdfExportError}</div>}
        {companiesError && <div className="quotation-list-error" role="alert">Company filter: {companiesError}</div>}

        {loading ? (
          <div className="quotation-table-wrapper" role="status" aria-label="Loading quotations">
            <table className="quotation-table quotation-skeleton-table" aria-hidden="true">
              <thead>
                <tr>
                  <th>Quotation / Company</th>
                  <th>Customer / Vessel</th>
                  <th>Job Description</th>
                  <th>Issue Date</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Job</th>
                  <th className="quotation-table-number">Total</th>
                  <th><span className="quotation-visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td>
                      <div className="quotation-skeleton quotation-skeleton-lg" />
                      <div className="quotation-skeleton quotation-skeleton-chip" />
                    </td>
                    <td>
                      <div className="quotation-skeleton quotation-skeleton-md" />
                      <div className="quotation-skeleton quotation-skeleton-sm" />
                    </td>
                    <td>
                      <div className="quotation-skeleton quotation-skeleton-full" />
                      <div className="quotation-skeleton quotation-skeleton-md" />
                    </td>
                    <td>
                      <div className="quotation-skeleton quotation-skeleton-md" />
                    </td>
                    <td>
                      <div className="quotation-skeleton quotation-skeleton-pill" />
                    </td>
                    <td>
                      <div className="quotation-skeleton quotation-skeleton-sm" />
                    </td>
                    <td>
                      <div className="quotation-skeleton quotation-skeleton-sm" />
                    </td>
                    <td className="quotation-table-number">
                      <div className="quotation-skeleton quotation-skeleton-md" />
                    </td>
                    <td className="quotation-view-cell">
                      <div className="quotation-skeleton quotation-skeleton-actions" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : loadError ? (
          <div className="quotation-list-empty">
            <div role="alert">
              <strong>Could not load quotations</strong>
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              className="quotation-btn quotation-btn-secondary"
              onClick={refreshList}
            >
              Try again
            </button>
          </div>
        ) : filteredQuotations.length === 0 ? (
          <div className="quotation-list-empty">
            <strong>{hasFilters ? 'No matching quotations' : 'No quotations yet'}</strong>
            <span>
              {hasFilters
                ? 'Try changing your search or filters.'
                : 'No quotations have been created yet.'}
            </span>
            {hasFilters && (
              <button
                type="button"
                className="quotation-btn quotation-btn-secondary"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="quotation-table-wrapper" role="region" aria-label="Quotation results" tabIndex={0}>
            <table className="quotation-table">
              <thead>
                <tr>
                  <th>Quotation / Company</th>
                  <th>Customer / Vessel</th>
                  <th>Job Description</th>
                  <th aria-sort={sortBy === 'date-asc' ? 'ascending' : sortBy === 'date-desc' ? 'descending' : 'none'}>
                    <button
                      type="button"
                      className={`quotation-sort-btn${sortBy.startsWith('date') ? ' is-active' : ''}`}
                      onClick={() => toggleSort('date')}
                    >
                      Issue Date
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {sortBy === 'date-asc' ? (
                          <path d="M4.5 10 8 6.5 11.5 10" />
                        ) : sortBy === 'date-desc' ? (
                          <path d="M4.5 6 8 9.5 11.5 6" />
                        ) : (
                          <>
                            <path d="M5 6.5 8 3.5l3 3" />
                            <path d="M5 9.5 8 12.5l3-3" />
                          </>
                        )}
                      </svg>
                    </button>
                  </th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Job</th>
                  <th
                    className="quotation-table-number"
                    aria-sort={sortBy === 'total-asc' ? 'ascending' : sortBy === 'total-desc' ? 'descending' : 'none'}
                  >
                    <button
                      type="button"
                      className={`quotation-sort-btn${sortBy.startsWith('total') ? ' is-active' : ''}`}
                      onClick={() => toggleSort('total')}
                    >
                      Total
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {sortBy === 'total-asc' ? (
                          <path d="M4.5 10 8 6.5 11.5 10" />
                        ) : sortBy === 'total-desc' ? (
                          <path d="M4.5 6 8 9.5 11.5 6" />
                        ) : (
                          <>
                            <path d="M5 6.5 8 3.5l3 3" />
                            <path d="M5 9.5 8 12.5l3-3" />
                          </>
                        )}
                      </svg>
                    </button>
                  </th>
                  <th><span className="quotation-visually-hidden">Actions</span></th>
                </tr>
              </thead>

              <tbody>
                {paginatedQuotations.map((quotation, rowIndex) => {
                  const openUpward = paginatedQuotations.length > 2 && rowIndex >= paginatedQuotations.length - 2
                  const jobDesc = getJobDescription(quotation)
                  const hasLongJobDesc = jobDesc !== '-' && jobDesc.length > 65
                  const status = quotation.status.toLowerCase()
                  const isUpdating = updatingId === quotation.id
                  // Implement -- Quotation Permissions & Accepted
                  // Immutability, §7: same UX-only gating as
                  // QuotationView's status control -- the backend is what
                  // actually enforces this.
                  // claude_prompt.txt ("Implement Quotation Status
                  // Immutability Fix"): widened from accepted-only to also
                  // cover rejected/expired, matching the backend's own
                  // updateStatus() guard.
                  const isStatusImmutable = status === 'accepted' || status === 'rejected' || status === 'expired'
                  const canApprove = hasPermission('sales.approve')
                  const canUpdateStatus = hasPermission('sales.update')
                  const visibleStatusOptions = STATUS_OPTIONS.filter((option) => {
                    if (option.value === 'all') return false
                    if (option.value === status) return true
                    if (option.value === 'accepted') return canApprove
                    return canUpdateStatus
                  })
                  // claude_prompt.txt ("v186"): Revise -- never Edit -- is
                  // the only mutation entry point this list ever shows for
                  // a non-Draft row, and only to callers holding
                  // sales.revise.
                  const canRevise = status !== 'draft' && hasPermission('sales.revise')
                  const isRevising = revisingId === quotation.id
                  const isRowBusy = pdfExport?.id === quotation.id || isRevising
                  // claude_prompt.txt ("Restyle the Quotation List page ...
                  // and make Cost & Profit open the specific quotation"):
                  // this button is new -- there is no pre-existing
                  // visibility rule for it on this page to preserve. Gated
                  // on the same permission (`sales.reports.read`) the
                  // backend's cost-profit report endpoints already require
                  // (ems-backend auth/.../reports/cost-profit.controller.ts),
                  // so it is never shown to a user who would just be denied
                  // on arrival.
                  const canSeeCostProfit = hasPermission('sales.reports.read')

                  return (
                    <tr
                      key={quotation.id}
                      className="quotation-row-clickable"
                      onClick={(event) => handleRowClick(event, quotation.id)}
                    >
                      <td>
                        <button
                          type="button"
                          className="quotation-number"
                          onClick={() => onView(quotation.id)}
                        >
                          {quotation.number}
                        </button>

                        <div className="qt-list-cell-sub-wrap">
                          <span className={`quotation-company-code company-${getCompanyCode(quotation, companies).toLowerCase()}`}>
                            {getCompanyCode(quotation, companies)}
                          </span>
                        </div>
                      </td>

                      <td>
                        <div className="quotation-customer">
                          <strong>{getCustomerName(quotation)}</strong>
                        </div>
                        <span className="quotation-project qt-list-cell-sub">
                          {getVesselName(quotation)}
                        </span>
                      </td>

                      <td>
                        <div className={`quotation-job-desc-wrap${hasLongJobDesc ? ' has-popover' : ''}`}>
                          <span
                            className="quotation-job-description"
                            tabIndex={hasLongJobDesc ? 0 : undefined}
                            title={hasLongJobDesc ? undefined : jobDesc}
                          >
                            {jobDesc}
                          </span>
                          {hasLongJobDesc && (
                            <div
                              className={`quotation-job-popover${openUpward ? ' quotation-job-popover-up' : ''}`}
                              role="tooltip"
                            >
                              {jobDesc}
                            </div>
                          )}
                        </div>
                      </td>

                      <td>
                        <span className="quotation-issue-date">{formatDate(getIssueDate(quotation))}</span>
                      </td>

                      <td>
                        <div className={`quotation-status-control status-${status}`}>
                          <span className="quotation-status-dot" />
                          <span>{getStatusLabel(status)}</span>

                          <svg viewBox="0 0 20 20" aria-hidden="true">
                            <path
                              d="m5 7 5 5 5-5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>

                          <select
                            value={status}
                            disabled={isUpdating || isStatusImmutable}
                            title={isStatusImmutable ? 'This quotation is final and cannot change status' : undefined}
                            onChange={(event) =>
                              void updateStatus(quotation.id, event.target.value)
                            }
                            aria-label={`Change status for ${quotation.number}`}
                          >
                            {visibleStatusOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>

                      <td>
                        {hasProgress(quotation) ? (
                          <span className={`qt-progress-badge payment-${quotation.paymentStatus}`}>
                            {paymentStatusLabel(quotation.paymentStatus)}
                          </span>
                        ) : (
                          <span className="qt-progress-empty">—</span>
                        )}
                      </td>

                      <td>
                        {hasProgress(quotation) ? (
                          <span className={`qt-progress-badge work-${quotation.workStatus}`}>
                            {workStatusLabel(quotation.workStatus)}
                          </span>
                        ) : (
                          <span className="qt-progress-empty">—</span>
                        )}
                      </td>

                      <td className="quotation-table-number">
                        <strong>
                          {formatMoney(quotation.total, quotation.currency || 'THB')}
                        </strong>
                      </td>

                      <td className="quotation-view-cell">
                        <div className="quotation-row-actions">
                          {/* Draft rows open the edit form; other statuses cannot be edited (the backend rejects it), so they open the view. */}
                          {status === 'draft' ? (
                            <button
                              type="button"
                              className="quotation-view-button quotation-action-view quotation-icon-button"
                              aria-label={`Edit ${quotation.number}`}
                              title="Edit"
                              onClick={() => (onEdit ? onEdit(quotation.id) : onView(quotation.id))}
                            >
                              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M11 2.75 13.25 5 6 12.25l-3 .75.75-3L11 2.75Z" />
                              </svg>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="quotation-view-button quotation-action-view quotation-icon-button"
                              aria-label={`View ${quotation.number}`}
                              title="View"
                              onClick={() => onView(quotation.id)}
                            >
                              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M1.75 8S4.25 3.25 8 3.25 14.25 8 14.25 8 11.75 12.75 8 12.75 1.75 8 1.75 8Z" />
                                <circle cx="8" cy="8" r="2" />
                              </svg>
                            </button>
                          )}

                          <div className="quotation-more-menu">
                            <button
                              type="button"
                              className="quotation-view-button quotation-more-button"
                              aria-label={
                                isRowBusy
                                  ? `Working on ${quotation.number}`
                                  : `More actions for ${quotation.number}`
                              }
                              aria-busy={isRowBusy}
                              aria-haspopup="menu"
                              aria-expanded={openMenuId === quotation.id}
                              disabled={isRowBusy}
                              title={isRowBusy ? 'Working…' : 'More actions'}
                              onClick={() =>
                                setOpenMenuId((current) =>
                                  current === quotation.id ? null : quotation.id,
                                )
                              }
                            >
                              {isRowBusy ? (
                                <span className="quotation-spinner" aria-hidden="true" />
                              ) : (
                                <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                                  <circle cx="3.5" cy="8" r="1.25" />
                                  <circle cx="8" cy="8" r="1.25" />
                                  <circle cx="12.5" cy="8" r="1.25" />
                                </svg>
                              )}
                            </button>

                            {openMenuId === quotation.id && (
                              <div
                                className={`quotation-more-dropdown${openUpward ? ' quotation-more-dropdown-up' : ''}`}
                                role="menu"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="quotation-more-item"
                                  onClick={() => openDetails(quotation.id)}
                                >
                                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <circle cx="8" cy="8" r="5.75" />
                                    <path d="M8 7.25v3.75M8 5.1v.05" />
                                  </svg>
                                  Details
                                </button>

                                {canRevise && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="quotation-more-item"
                                    onClick={() => {
                                      setOpenMenuId(null)
                                      void handleRevise(quotation.id)
                                    }}
                                    disabled={isRevising}
                                    title="Create an editable Draft copy of this quotation -- the original is never changed"
                                  >
                                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="M11 2.75 13.25 5 6 12.25l-3 .75.75-3L11 2.75Z" />
                                    </svg>
                                    {isRevising ? 'Revising…' : 'Revise'}
                                  </button>
                                )}

                                {canSeeCostProfit && (
                                  <a
                                    role="menuitem"
                                    className="quotation-more-item"
                                    href={getCostProfitHref(quotation)}
                                    onClick={() => setOpenMenuId(null)}
                                  >
                                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="M3 13V8M8 13V3M13 13V6" />
                                    </svg>
                                    Cost & Profit
                                  </a>
                                )}

                                {(canRevise || canSeeCostProfit) && (
                                  <div className="quotation-more-separator" role="separator" />
                                )}

                                <button
                                  type="button"
                                  role="menuitem"
                                  className="quotation-more-item"
                                  onClick={() => {
                                    setOpenMenuId(null)
                                    void handlePdfExport(quotation, 'quotation')
                                  }}
                                  disabled={pdfExport !== null}
                                >
                                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M9.5 2H4.25A1.25 1.25 0 0 0 3 3.25v9.5A1.25 1.25 0 0 0 4.25 14h7.5A1.25 1.25 0 0 0 13 12.75V5.5L9.5 2Z" />
                                    <path d="M9.5 2v3.5H13M8 7v4.25M6.25 9.5 8 11.25 9.75 9.5" />
                                  </svg>
                                  Quotation PDF
                                </button>

                                {canSeeCostProfit && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="quotation-more-item"
                                    onClick={() => {
                                      setOpenMenuId(null)
                                      void handlePdfExport(quotation, 'cost-profit')
                                    }}
                                    disabled={pdfExport !== null}
                                  >
                                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="M9.5 2H4.25A1.25 1.25 0 0 0 3 3.25v9.5A1.25 1.25 0 0 0 4.25 14h7.5A1.25 1.25 0 0 0 13 12.75V5.5L9.5 2Z" />
                                      <path d="M9.5 2v3.5H13M8 7v4.25M6.25 9.5 8 11.25 9.75 9.5" />
                                    </svg>
                                    Cost & Profit PDF
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && !loadError && sortedQuotations.length > 0 && (
          <div className="quotation-pagination" role="navigation" aria-label="Pagination">
            <div className="quotation-pagination-left">
              <span className="quotation-pagination-info">
                Showing {showingStart} to {showingEnd} of {sortedQuotations.length} entries
              </span>

              <label className="quotation-page-size" htmlFor="quotation-page-size">
                Show
                <select
                  id="quotation-page-size"
                  value={pageSize}
                  onChange={(event) => setPageSize(Number(event.target.value))}
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
                entries
              </label>
            </div>

            <div className="quotation-pagination-controls">
              <button
                type="button"
                className="quotation-pagination-btn"
                aria-label="Previous page"
                disabled={safePage <= 1}
                onClick={() => goToPage(safePage - 1)}
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M10 3.5 5.5 8 10 12.5" />
                </svg>
              </button>

              {getPageItems(safePage, totalPages).map((item) =>
                typeof item === 'number' ? (
                  <button
                    key={item}
                    type="button"
                    className={`quotation-pagination-btn${item === safePage ? ' is-current' : ''}`}
                    aria-label={`Go to page ${item}`}
                    aria-current={item === safePage ? 'page' : undefined}
                    onClick={() => goToPage(item)}
                  >
                    {item}
                  </button>
                ) : (
                  <span key={item} className="quotation-pagination-gap" aria-hidden="true">…</span>
                ),
              )}

              <button
                type="button"
                className="quotation-pagination-btn"
                aria-label="Next page"
                disabled={safePage >= totalPages}
                onClick={() => goToPage(safePage + 1)}
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 3.5 10.5 8 6 12.5" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>

      <dialog
        ref={detailDialogRef}
        className="qt-detail-dialog"
        aria-labelledby="qt-detail-title"
        onClose={() => setDetailId(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setDetailId(null)
        }}
      >
        {detailQuotation && (() => {
          const quotation = detailQuotation
          const status = quotation.status.toLowerCase()
          const currency = quotation.currency || 'THB'
          const companyCode = getCompanyCode(quotation, companies)
          const companyId = quotation.company_id || quotation.companyId
          const companyName = companies.find((item) => item.id === companyId)?.name || companyCode
          const customerName = getCustomerName(quotation)
          const vesselName = quotation.vesselName && quotation.vesselName !== '-' ? quotation.vesselName : ''
          const customerCompany =
            quotation.customerCompany && quotation.customerCompany !== customerName ? quotation.customerCompany : ''
          const canRevise = status !== 'draft' && hasPermission('sales.revise')
          const canSeeCostProfit = hasPermission('sales.reports.read')
          const isRevising = revisingId === quotation.id
          const discount = Number(quotation.discountAmount || 0)
          const textOrEmpty = (value?: string | null) => (value && value !== '-' ? value : '')

          const facts: [string, string][] = [
            ['Issued', formatDate(getIssueDate(quotation))],
            ['Valid until', formatDate(getValidUntil(quotation))],
            ['Created by', getCreatedByName(quotation)],
            ['Last updated', formatDateTime(quotation.updatedAt)],
          ]

          const infoRows: [string, string][] = [
            ['Customer company', customerCompany],
            ['Vessel', vesselName],
            ['Project', textOrEmpty(quotation.projectName || quotation.project_name)],
            ['Location', textOrEmpty(quotation.location)],
            ['Company', companyName],
          ]

          const amountRows: { label: string; value: number; negative?: boolean }[] = [
            { label: 'Parts', value: Number(quotation.partsSubtotal || 0) },
            { label: 'Discount', value: discount, negative: true },
            { label: 'Shipping', value: Number(quotation.shippingTotal || 0) },
            { label: 'Import tax', value: Number(quotation.importTaxTotal || 0) },
            { label: 'CTL', value: Number(quotation.ctlTotal || 0) },
          ]

          const docIcon = (
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9.5 2H4.25A1.25 1.25 0 0 0 3 3.25v9.5A1.25 1.25 0 0 0 4.25 14h7.5A1.25 1.25 0 0 0 13 12.75V5.5L9.5 2Z" />
              <path d="M9.5 2v3.5H13M8 7v4.25M6.25 9.5 8 11.25 9.75 9.5" />
            </svg>
          )

          return (
            <div className="qt-detail">
              <header className="qt-detail-header">
                <div className="qt-detail-heading">
                  <div className="qt-detail-title-row">
                    <h2 id="qt-detail-title">{quotation.number}</h2>
                    <span className={`quotation-company-code company-${companyCode.toLowerCase()}`}>{companyCode}</span>
                    <span className={`qt-detail-status status-${status}`}>
                      <span className="qt-detail-status-dot" aria-hidden="true" />
                      {getStatusLabel(status)}
                    </span>
                  </div>
                  <p className="qt-detail-subtitle">
                    <span className="qt-detail-customer">{customerName}</span>
                    {vesselName && <span className="qt-detail-vessel">{vesselName}</span>}
                  </p>
                </div>

                <button
                  type="button"
                  className="qt-detail-close"
                  aria-label="Close details"
                  onClick={() => setDetailId(null)}
                >
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                    <path d="M4 4l8 8M12 4l-8 8" />
                  </svg>
                </button>
              </header>

              <dl className="qt-detail-facts">
                {facts.map(([label, value]) => (
                  <div key={label} className="qt-detail-fact">
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>

              <div className="qt-detail-body">
                <div className="qt-detail-main">
                  <section className="qt-detail-section" aria-labelledby="qt-detail-job">
                    <h3 id="qt-detail-job">Job description</h3>
                    <p className={`qt-detail-job${textOrEmpty(quotation.description) ? '' : ' is-empty'}`}>
                      {textOrEmpty(quotation.description) || 'No job description'}
                    </p>
                  </section>

                  <section className="qt-detail-section" aria-labelledby="qt-detail-info">
                    <h3 id="qt-detail-info">Details</h3>
                    <dl className="qt-detail-list">
                      {infoRows.map(([label, value]) => (
                        <div key={label} className="qt-detail-list-row">
                          <dt>{label}</dt>
                          <dd className={value ? undefined : 'is-empty'}>{value || '—'}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>

                  {hasProgress(quotation) && (() => {
                    const actions = getProgressActions(quotation, hasPermission)
                    const isBusy = progressBusyId === quotation.id
                    const draft = cancelDraft?.id === quotation.id ? cancelDraft : null
                    const changedBy = (name?: string | null, at?: string | null) =>
                      [name, at ? formatDateTime(at) : ''].filter(Boolean).join(' · ')

                    return (
                      <section className="qt-detail-section qt-progress" aria-labelledby="qt-detail-progress">
                        <h3 id="qt-detail-progress">Payment &amp; job</h3>
                        <dl className="qt-detail-list">
                          <div className="qt-detail-list-row">
                            <dt>Payment</dt>
                            <dd>
                              <div className="qt-progress-value">
                                {actions.canChangePayment ? (
                                  <select
                                    className="qt-progress-select"
                                    value={quotation.paymentStatus ?? 'unpaid'}
                                    disabled={isBusy}
                                    onChange={(event) => handlePaymentChange(quotation, event.target.value as PaymentStatus)}
                                    aria-label={`Payment status for ${quotation.number}`}
                                  >
                                    {PAYMENT_STATUS_OPTIONS.map((option) => (
                                      <option key={option.value} value={option.value}>
                                        {option.label}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className={`qt-progress-badge payment-${quotation.paymentStatus}`}>
                                    {paymentStatusLabel(quotation.paymentStatus)}
                                  </span>
                                )}
                                <span className="qt-progress-meta">
                                  {changedBy(quotation.paymentStatusUpdatedByName, quotation.paymentStatusUpdatedAt)}
                                </span>
                              </div>
                            </dd>
                          </div>
                          <div className="qt-detail-list-row">
                            <dt>Job</dt>
                            <dd>
                              <div className="qt-progress-value">
                                <span className={`qt-progress-badge work-${quotation.workStatus}`}>
                                  {workStatusLabel(quotation.workStatus)}
                                </span>
                                <span className="qt-progress-meta">
                                  {changedBy(quotation.workStatusUpdatedByName, quotation.workStatusUpdatedAt)}
                                </span>
                              </div>
                            </dd>
                          </div>
                          {quotation.workStatus === 'cancelled' && (
                            <div className="qt-detail-list-row">
                              <dt>Cancel reason</dt>
                              <dd className="qt-progress-reason">{quotation.cancelReason || '—'}</dd>
                            </div>
                          )}
                        </dl>

                        {(actions.canComplete || actions.canCancel) && !draft && (
                          <div className="qt-progress-actions">
                            {hasPermission('sales.fulfill') && (
                              <button
                                type="button"
                                className="qt-detail-action qt-progress-complete"
                                onClick={() => handleMarkCompleted(quotation)}
                                disabled={isBusy || !actions.canComplete}
                                title={actions.canComplete ? undefined : 'Set the payment status to Paid in full first'}
                              >
                                Mark completed
                              </button>
                            )}
                            {actions.canCancel && (
                              <button
                                type="button"
                                className="qt-detail-action qt-progress-cancel"
                                onClick={() => setCancelDraft({ id: quotation.id, reason: '' })}
                                disabled={isBusy}
                              >
                                Cancel job
                              </button>
                            )}
                          </div>
                        )}

                        {draft && (
                          <div className="qt-progress-cancel-form">
                            <label htmlFor="qt-cancel-reason">Reason for cancelling (required)</label>
                            <textarea
                              id="qt-cancel-reason"
                              rows={3}
                              maxLength={CANCEL_REASON_MAX_LENGTH}
                              value={draft.reason}
                              onChange={(event) => setCancelDraft({ id: quotation.id, reason: event.target.value })}
                              disabled={isBusy}
                            />
                            <div className="qt-progress-cancel-footer">
                              <span className="qt-progress-meta">
                                {draft.reason.length}/{CANCEL_REASON_MAX_LENGTH}
                              </span>
                              <button type="button" className="qt-detail-action" onClick={() => setCancelDraft(null)} disabled={isBusy}>
                                Keep job
                              </button>
                              <button
                                type="button"
                                className="qt-detail-action qt-progress-cancel"
                                onClick={() => handleConfirmCancel(quotation, draft.reason)}
                                disabled={isBusy || !draft.reason.trim()}
                              >
                                {isBusy ? 'Cancelling…' : 'Confirm cancel'}
                              </button>
                            </div>
                          </div>
                        )}

                        {actions.note && <p className="qt-progress-note">{actions.note}</p>}
                        {progressError && (
                          <p className="qt-progress-error" role="alert">
                            {progressError}
                          </p>
                        )}
                      </section>
                    )
                  })()}
                </div>

                <section className="qt-detail-aside" aria-labelledby="qt-detail-amounts">
                  <h3 id="qt-detail-amounts">Amounts</h3>
                  <dl className="qt-detail-amounts">
                    {amountRows.map(({ label, value, negative }) => (
                      <div key={label} className={`qt-detail-amount-row${value === 0 ? ' is-zero' : ''}`}>
                        <dt>{label}</dt>
                        <dd>{negative && value > 0 ? `−${formatMoney(value, currency)}` : formatMoney(value, currency)}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="qt-detail-total">
                    <span>Total (inc. VAT)</span>
                    <strong>{formatMoney(quotation.total, currency)}</strong>
                  </div>
                </section>
              </div>

              <footer className="qt-detail-footer">
                <div className="qt-detail-footer-secondary">
                  <button
                    type="button"
                    className="qt-detail-action"
                    onClick={() => void handlePdfExport(quotation, 'quotation')}
                    disabled={pdfExport !== null}
                  >
                    {docIcon}
                    {pdfExport?.id === quotation.id && pdfExport.kind === 'quotation' ? 'Exporting…' : 'Quotation PDF'}
                  </button>

                  {canSeeCostProfit && (
                    <button
                      type="button"
                      className="qt-detail-action"
                      onClick={() => void handlePdfExport(quotation, 'cost-profit')}
                      disabled={pdfExport !== null}
                    >
                      {docIcon}
                      {pdfExport?.id === quotation.id && pdfExport.kind === 'cost-profit' ? 'Exporting…' : 'Cost & Profit PDF'}
                    </button>
                  )}

                  {canSeeCostProfit && (
                    <a className="qt-detail-action" href={getCostProfitHref(quotation)}>
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 13V8M8 13V3M13 13V6" />
                      </svg>
                      Cost & Profit
                    </a>
                  )}

                  {canRevise && (
                    <button
                      type="button"
                      className="qt-detail-action"
                      onClick={() => {
                        setDetailId(null)
                        void handleRevise(quotation.id)
                      }}
                      disabled={isRevising}
                      title="Create an editable Draft copy of this quotation -- the original is never changed"
                    >
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M11 2.75 13.25 5 6 12.25l-3 .75.75-3L11 2.75Z" />
                      </svg>
                      {isRevising ? 'Revising…' : 'Revise'}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  className="qt-detail-primary"
                  onClick={() => {
                    setDetailId(null)
                    onView(quotation.id)
                  }}
                >
                  View quotation
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3.5 8h9M9 4.5 12.5 8 9 11.5" />
                  </svg>
                </button>
              </footer>
            </div>
          )
        })()}
      </dialog>
    </div>
  )
}

export default QuotationList
