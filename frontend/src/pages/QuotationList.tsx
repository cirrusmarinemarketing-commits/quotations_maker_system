import { useEffect, useMemo, useRef, useState } from 'react'
import { api, hasPermission, type Company } from '../services/api'
import { getCreatedByName } from './quotationListHelpers'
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
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Status' },
  { value: 'draft', label: 'Draft' },
  { value: 'sent', label: 'Sent' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'expired', label: 'Expired' },
]

const PAGE_SIZE_OPTIONS = [15, 30, 50] as const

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

function QuotationList({ onView, onCreate, onEdit, backToCirrusUrl, onLogout }: QuotationListProps) {
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [companies, setCompanies] = useState<Company[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [companyFilter, setCompanyFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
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
  const [pageSize, setPageSize] = useState<number>(15)
  const [sortBy, setSortBy] = useState<SortOption>('default')
  const listCardRef = useRef<HTMLDivElement | null>(null)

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

      setQuotations((current) =>
        current.map((quotation) =>
          quotation.id === quotationId
            ? { ...quotation, status: result?.quotation?.status || status }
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

      return matchesSearch && matchesStatus && matchesDate
    })
  }, [companyFilteredQuotations, search, statusFilter, dateFrom, dateTo])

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
  }, [search, companyFilter, statusFilter, dateFrom, dateTo, sortBy, pageSize])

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
    clearDateFilters()
  }

  const hasFilters = Boolean(
    search.trim() ||
    companyFilter !== 'all' ||
    statusFilter !== 'all' ||
    dateFrom ||
    dateTo,
  )

  const selectedCompanyName = companies.find(
    (company) => company.id === companyFilter,
  )?.name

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
            aria-pressed={statusFilter === status}
            aria-label={`${label}, ${count} quotations`}
            onClick={() => setStatusFilter(status)}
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
                  <th>Dates / Created By</th>
                  <th>Status</th>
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
                      <div className="quotation-skeleton quotation-skeleton-md" />
                      <div className="quotation-skeleton quotation-skeleton-sm" />
                    </td>
                    <td>
                      <div className="quotation-skeleton quotation-skeleton-pill" />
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
                      Dates / Created By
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
                    <tr key={quotation.id}>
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
                        <div className="quotation-date-line"><span>Issued</span> {formatDate(getIssueDate(quotation))}</div>
                        <div className="quotation-date-line"><span>Valid until</span> {formatDate(getValidUntil(quotation))}</div>
                        <div className="quotation-date-line quotation-date-by">
                          <span>By</span>
                          <span className="quotation-created-by" title={getCreatedByName(quotation)}>
                            {getCreatedByName(quotation)}
                          </span>
                        </div>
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

                      <td className="quotation-table-number">
                        <strong>
                          {formatMoney(quotation.total, quotation.currency || 'THB')}
                        </strong>
                      </td>

                      <td className="quotation-view-cell">
                        <div className="quotation-row-actions">
                        <button
                          type="button"
                          className="quotation-view-button quotation-action-view"
                          onClick={() => onView(quotation.id)}
                        >
                          View
                        </button>

                        {canRevise && (
                          <button
                            type="button"
                            className="quotation-view-button quotation-action-revise"
                            onClick={() => void handleRevise(quotation.id)}
                            disabled={isRevising}
                            title="Create an editable Draft copy of this quotation -- the original is never changed"
                          >
                            {isRevising ? 'Revising…' : 'Revise'}
                          </button>
                        )}

                        {canSeeCostProfit && (
                          <a
                            className="quotation-view-button quotation-cost-profit-button"
                            href={getCostProfitHref(quotation)}
                          >
                            <svg viewBox="0 0 16 16" aria-hidden="true">
                              <path
                                d="M3 13V8M8 13V3M13 13V6"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                            Cost & Profit
                          </a>
                        )}

                        <div className="quotation-more-menu">
                          <button
                            type="button"
                            className="quotation-view-button quotation-more-button"
                            aria-label={
                              pdfExport?.id === quotation.id
                                ? `Exporting PDF for ${quotation.number}`
                                : `Download PDF for ${quotation.number}`
                            }
                            aria-busy={pdfExport?.id === quotation.id}
                            aria-haspopup="menu"
                            aria-expanded={openMenuId === quotation.id}
                            disabled={pdfExport?.id === quotation.id}
                            title={pdfExport?.id === quotation.id ? 'Exporting PDF…' : 'Download PDF'}
                            onClick={() =>
                              setOpenMenuId((current) =>
                                current === quotation.id ? null : quotation.id,
                              )
                            }
                          >
                            {pdfExport?.id === quotation.id ? (
                              <span className="quotation-spinner" aria-hidden="true" />
                            ) : (
                              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M8 2.5v7.25M5.25 7.25 8 10l2.75-2.75M3 11.75v.75a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-.75" />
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
                                onClick={() => {
                                  setOpenMenuId(null)
                                  void handlePdfExport(quotation, 'quotation')
                                }}
                                disabled={pdfExport !== null}
                              >
                                <svg viewBox="0 0 16 16" aria-hidden="true">
                                  <path
                                    d="M9.5 2H4.25A1.25 1.25 0 0 0 3 3.25v9.5A1.25 1.25 0 0 0 4.25 14h7.5A1.25 1.25 0 0 0 13 12.75V5.5L9.5 2Z"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.4"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                  <path
                                    d="M9.5 2v3.5H13M8 7v4.25M6.25 9.5 8 11.25 9.75 9.5"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.4"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                                {pdfExport?.id === quotation.id && pdfExport.kind === 'quotation'
                                  ? 'Exporting…'
                                  : 'Quotation PDF'}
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
                                  <svg viewBox="0 0 16 16" aria-hidden="true">
                                    <path
                                      d="M9.5 2H4.25A1.25 1.25 0 0 0 3 3.25v9.5A1.25 1.25 0 0 0 4.25 14h7.5A1.25 1.25 0 0 0 13 12.75V5.5L9.5 2Z"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="1.4"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    />
                                    <path
                                      d="M9.5 2v3.5H13M8 7v4.25M6.25 9.5 8 11.25 9.75 9.5"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="1.4"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    />
                                  </svg>
                                  {pdfExport?.id === quotation.id && pdfExport.kind === 'cost-profit'
                                    ? 'Exporting…'
                                    : 'Cost & Profit PDF'}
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
                Showing {showingStart}–{showingEnd} of {sortedQuotations.length} quotations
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
              </label>
            </div>

            <div className="quotation-pagination-controls">
              <button
                type="button"
                className="quotation-pagination-btn"
                disabled={safePage <= 1}
                onClick={() => goToPage(safePage - 1)}
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M10 3.5 5.5 8 10 12.5" />
                </svg>
                Previous
              </button>

              <span className="quotation-pagination-page">
                Page {safePage} of {totalPages}
              </span>

              <button
                type="button"
                className="quotation-pagination-btn"
                disabled={safePage >= totalPages}
                onClick={() => goToPage(safePage + 1)}
              >
                Next
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 3.5 10.5 8 6 12.5" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default QuotationList
