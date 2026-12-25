// Payment / job status of an accepted quotation (PAYMENT_WORK_STATUS_SPEC.md); pure helpers shared by the list and view pages
import type { PaymentStatus, WorkStatus } from '../services/api'

export const PAYMENT_STATUS_OPTIONS: { value: PaymentStatus; label: string }[] = [
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'deposit_paid', label: 'Deposit paid' },
  { value: 'paid_in_full', label: 'Paid in full' },
]

export const WORK_STATUS_OPTIONS: { value: WorkStatus; label: string }[] = [
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
]

export const CANCEL_REASON_MAX_LENGTH = 500

export type ProgressFields = {
  status: string
  paymentStatus?: PaymentStatus | null
  workStatus?: WorkStatus | null
}

export function paymentStatusLabel(value?: string | null): string {
  return PAYMENT_STATUS_OPTIONS.find((option) => option.value === value)?.label ?? ''
}

export function workStatusLabel(value?: string | null): string {
  return WORK_STATUS_OPTIONS.find((option) => option.value === value)?.label ?? ''
}

// Payment / work tracking exists only on accepted quotations that carry both values
export function hasProgress(quotation: ProgressFields): boolean {
  return quotation.status.toLowerCase() === 'accepted' && Boolean(quotation.paymentStatus) && Boolean(quotation.workStatus)
}

// 'all' passes everything; any other value keeps only accepted quotations with that value
export function matchesProgressFilter(
  quotation: ProgressFields,
  paymentFilter: 'all' | PaymentStatus,
  workFilter: 'all' | WorkStatus,
): boolean {
  if (paymentFilter === 'all' && workFilter === 'all') return true
  if (!hasProgress(quotation)) return false
  return (paymentFilter === 'all' || quotation.paymentStatus === paymentFilter) && (workFilter === 'all' || quotation.workStatus === workFilter)
}

export type ProgressActions = {
  canChangePayment: boolean
  canComplete: boolean
  canCancel: boolean
  // Why a control is unavailable, shown next to read-only values ('' when everything allowed is available)
  note: string
}

// Mirrors the backend rules so controls are hidden / disabled up front; the backend still enforces them
export function getProgressActions(quotation: ProgressFields, has: (code: string) => boolean): ProgressActions {
  const none = { canChangePayment: false, canComplete: false, canCancel: false }
  if (!hasProgress(quotation)) return { ...none, note: '' }
  if (quotation.workStatus !== 'in_progress') {
    return { ...none, note: `Job is ${workStatusLabel(quotation.workStatus).toLowerCase()}; payment and job status are locked.` }
  }
  const canPay = has('sales.payment')
  const canFulfill = has('sales.fulfill')
  const paidInFull = quotation.paymentStatus === 'paid_in_full'
  const notes: string[] = []
  if (!canPay) notes.push('You do not have permission to change the payment status.')
  if (!canFulfill) notes.push('You do not have permission to complete or cancel the job.')
  else if (!paidInFull) notes.push('The job can be marked completed once it is paid in full.')
  return { canChangePayment: canPay, canComplete: canFulfill && paidInFull, canCancel: canFulfill, note: notes.join(' ') }
}
