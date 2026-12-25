/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  generateQuotationPDF,
  CTL_ITEM_DEFS,
  computeCtlTotal,
  type CtlItemKey,
  type QuotationData,
} from './generateQuotationPDF'
import { generateCostProfitPDF } from './generateCostProfitPDF'
import { api, type QuotationStatus } from '../services/api'
import type { ExternalGroup } from './externalPartsAllocation'
import { DEFAULT_LABOUR_STAFF, type LabourStaffCounts } from './ctlConfig'
import { getEffectiveCtlBasePrice, restoreCtlPriceState } from './ctlPricing'
import { formatLabourNote, restoreLabourDescriptions } from './labourDescriptions'
import { hasPartOrLabour } from '../quotationSaveValidation'

// Mirrors App.tsx's load-for-edit + exportPDF path so a list export matches the editor's PDF

// Copy of App.tsx CTL_LOCATIONS fuel prices (used only when a saved gasoline row has no rate)
const CTL_LOCATION_FUEL_PRICES: Record<string, number> = {
  'Boat Lagoon': 0,
  'Royal Phuket Marina': 0,
  'Ao Po Grand Marina': 500,
  'Ao Yon': 400,
  Chalong: 500,
  'Laem Sai Pier': 500,
  'Nai Harn': 400,
  Patong: 400,
  'Premier Shipyard': 600,
  Ratsada: 300,
  Rattanachai: 500,
  'Yacht Haven': 600,
  'Ocean Marina Pattaya': 7000,
}

const DEFAULT_WORKING_HOURS_PER_DAY = 8

const ALL_STATUSES: QuotationStatus[] = ['draft', 'sent', 'accepted', 'rejected', 'expired']

type CtlRowState = {
  included: boolean
  price: number
  priceOverridden?: boolean
  note: string
  days: number
  technicians: number
  dayDescriptions: string[]
  location: string
  ratePerDay: number
  workingHoursPerDay: number
}

function bangkokToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
}

function stockLineTotal(item: { qty: number; unitPrice: number }) {
  return Math.round(item.qty * item.unitPrice * 100) / 100
}

function validUntilFrom(quotationDate: string): string {
  const [year, month, day] = quotationDate.split('-').map(Number)
  if (!year || !month || !day) return ''

  let targetYear = year
  let targetMonth = month + 1
  if (targetMonth > 12) {
    targetMonth = 1
    targetYear += 1
  }

  const daysInTargetMonth = new Date(targetYear, targetMonth, 0).getDate()
  const targetDay = Math.min(day, daysInTargetMonth)

  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`
}

export function buildSavedQuotationPdfData(
  data: any,
  issuerName: string,
): { pdfData: QuotationData; missing: string[] } {
  const quotation = data.quotation
  const customer = data.customer
  const project = data.project
  const vessel = data.vessel

  const companyId = quotation.company_id || quotation.companyId || ''
  const quotationDate = quotation.issue_date || bangkokToday()
  const customerName = customer?.name || quotation.customer_name || quotation.customerName || ''
  const location = quotation.location || ''
  const jobDescription = quotation.description || ''

  const items = (data.lines || [])
    .filter((line: any) => line.line_type === 'stock')
    .map((line: any) => ({
      id: line.id || crypto.randomUUID(),
      source: 'stock' as const,
      itemId: line.item_id || undefined,
      brand: line.brand || '',
      partName: line.description || '',
      originalPartName: line.description || '',
      partNo: line.part_no || '',
      qty: Number(line.quantity || 0),
      unit: line.unit || 'pcs',
      unitPrice: Number(line.unit_price || 0),
      originalUnitPrice: Number(line.unit_price || 0),
      priceIncludesVat: line.price_includes_vat == null ? true : Boolean(line.price_includes_vat),
    }))

  const externalGroups: ExternalGroup[] = (data.externalGroups || []).map((group: any) => ({
    id: group.id,
    sourceType: group.source_type,
    sourceName: group.source_name,
    supplierId: group.supplier_id ?? null,
    brand: group.brand || '',
    country: group.country || '',
    currency: group.currency || 'THB',
    exchangeRate: Number(group.exchange_rate || 1),
    exchangeRateDate: group.exchange_rate_date ? String(group.exchange_rate_date).slice(0, 10) : null,
    shippingCost: Number(group.shipping_cost || 0),
    importTax: Number(group.import_tax || 0),
    shippingCostFc: group.shipping_cost_fc != null ? Number(group.shipping_cost_fc) : null,
    importTaxPercent: group.import_tax_percent != null ? Number(group.import_tax_percent) : null,
    transferFee: group.transfer_fee != null ? Number(group.transfer_fee) : null,
    estimatedDelivery: group.estimated_delivery || '',
    shippingMethod: group.shipping_method || null,
    warranty: group.warranty || '',
    installationIncluded: Boolean(group.installation_included),
    containsStockItems: Boolean(group.contains_stock_items),
    parts: (data.externalParts || [])
      .filter((part: any) => part.group_id === group.id)
      .map((part: any) => ({
        id: part.id,
        partName: part.part_name,
        qty: Number(part.qty || 0),
        unit: part.unit || 'ea',
        unitCost: Number(part.unit_cost || 0),
        unitCostTHB: Number(part.unit_cost_thb || 0),
        markupPercent: Number(part.markup_percent || 0),
        unitPrice: Number(part.unit_price || 0),
        importTaxPercent: part.import_tax_percent != null ? Number(part.import_tax_percent) : 0,
        importTaxAmount: part.import_tax_amount != null ? Number(part.import_tax_amount) : 0,
        hasStockPortion: part.has_stock_portion ?? false,
        stockQty: Number(part.stock_qty || 0),
        unitWeight: Number(part.unit_weight || 0),
      })),
  }))

  const savedCtlState = data.ctlState ?? {}
  const savedCtlItems = data.ctlItems ?? []
  const savedLabour = Array.isArray(savedCtlItems)
    ? savedCtlItems.find((item: any) => item.key === 'labour')
    : null
  const labourStaff: LabourStaffCounts = {
    ...DEFAULT_LABOUR_STAFF,
    ...(savedCtlState.labour?.staffCounts ?? savedLabour?.staffCounts ?? {}),
  }

  const ctlState = Object.fromEntries(
    CTL_ITEM_DEFS.map((def) => {
      const item = savedCtlState[def.key] ?? savedCtlItems.find((ctl: any) => ctl.key === def.key)
      const loadedLocation = item?.location || quotation.location || ''
      const defaultFuelPrice = CTL_LOCATION_FUEL_PRICES[loadedLocation] ?? 0

      return [
        def.key,
        {
          included: Boolean(item?.included),
          ...restoreCtlPriceState(item),
          note: item?.note || '',
          days: Math.max(0, Number(item?.days ?? 1)),
          technicians: Math.max(0, Number(item?.technicians ?? 1)),
          dayDescriptions: restoreLabourDescriptions(item?.dayDescriptions),
          location: loadedLocation,
          ratePerDay: Number(item?.ratePerDay ?? item?.cost ?? (def.key === 'labour' ? 600 : defaultFuelPrice)),
          workingHoursPerDay: Math.max(0, Number(item?.workingHoursPerDay ?? DEFAULT_WORKING_HOURS_PER_DAY)),
        },
      ]
    }),
  ) as Record<CtlItemKey, CtlRowState>

  const ctlItems = CTL_ITEM_DEFS.filter((def) => ctlState[def.key].included).map((def) => {
    const row = ctlState[def.key]
    const basePrice = getEffectiveCtlBasePrice(def.key, row, {
      staffCounts: labourStaff,
      workDays: ctlState.labour.days,
      location,
    })
    let note: string | undefined

    if (def.key === 'traveling') {
      note = [location ? `(Project Location: ${location})` : ''].filter(Boolean).join('\n')
    } else if (def.key === 'gasoline') {
      note = ''
    } else if (def.key === 'labour') {
      const technicianCount = Object.values(labourStaff).reduce((sum, count) => sum + count, 0)
      note = formatLabourNote(row.days, technicianCount, row.dayDescriptions)
    } else if (def.hasNote) {
      note = row.note || undefined
    }

    return {
      key: def.key,
      label: def.label,
      included: row.included,
      price: basePrice,
      priceOverridden: row.priceOverridden,
      total: computeCtlTotal(basePrice),
      note,
      days: row.days,
      technicians: row.technicians,
      staffCounts: def.key === 'labour' ? { ...labourStaff } : undefined,
      dayDescriptions: row.dayDescriptions,
      location: def.key === 'gasoline' ? location || row.location : row.location,
      ratePerDay: row.ratePerDay,
    }
  })

  const itemsForPdf = items.map((item: any) => {
    const lineTotal = stockLineTotal(item)
    const unitPrice = item.qty > 0 ? Math.round((lineTotal / item.qty) * 100) / 100 : item.unitPrice
    return { ...item, unitPriceEntered: item.unitPrice, unitPrice, lineTotal }
  })

  // Same required fields as the editor's Export PDF button
  const missing: string[] = []
  if (!companyId) missing.push('Company')
  if (!quotationDate) missing.push('Quotation Date')
  if (!customerName.trim()) missing.push('Customer')
  if (!jobDescription.trim()) missing.push('Job Description')
  if (!hasPartOrLabour({ items, externalGroups, ctlItems })) missing.push('At least one Part or Labor is required')

  const pdfData: QuotationData = {
    companyId,
    issuerName,
    quotationNo: quotation.number || '',
    quotationDate,
    clientId: customer?.id || quotation.client_id || undefined,
    customerName: customerName.trim(),
    projectName: (project?.name || '').trim(),
    projectId: project?.id || undefined,
    vesselName: (vessel?.name || '').trim(),
    jobDescription: jobDescription.trim(),
    validUntil: validUntilFrom(quotationDate),
    items: itemsForPdf,
    externalGroups,
    ctlItems,
    ctlState,
    discountPercent: Number(quotation.discount_value || 0),
    note: quotation.notes || '',
    shippingRule: 'A',
    totals: {
      subtotal: 0,
      discountAmount: 0,
      shippingTotal: 0,
      importTaxTotal: 0,
      ctlTotal: 0,
      totalExcVat: 0,
      vat: 0,
      totalDue: 0,
    },
  }

  return { pdfData, missing }
}

export async function exportSavedQuotationPDF(quotationId: string): Promise<void> {
  const currentUser = await api.getCurrentUser()
  const issuerName = currentUser.user?.name?.trim()
  if (!issuerName) throw new Error('Cannot generate PDF: issuer name is unavailable.')

  const data = (await api.getQuotation(quotationId)) as any
  if (!data?.quotation) throw new Error('Quotation not found')

  const { pdfData, missing } = buildSavedQuotationPdfData(data, issuerName)
  if (missing.length > 0) {
    throw new Error('Cannot export until required fields are complete: ' + missing.join(', '))
  }

  await generateQuotationPDF(pdfData)
}

// Issue-date month only, same as the list's existing Cost & Profit link
export function costProfitMonthFor(quotation: { issue_date?: string | null }): string | null {
  return quotation.issue_date ? quotation.issue_date.slice(0, 7) : null
}

export async function exportSavedCostProfitPDF(quotationId: string): Promise<void> {
  const data = (await api.getQuotation(quotationId)) as any
  if (!data?.quotation) throw new Error('Quotation not found')

  const month = costProfitMonthFor(data.quotation)
  if (!month) throw new Error('Cannot find the Cost & Profit month: the quotation has no issue date.')

  const report = await api.getCostProfit(month, ALL_STATUSES)
  const costProfit = report.projects
    .flatMap((project) => project.quotations)
    .find((item) => item.id === quotationId)

  if (!costProfit) throw new Error(`Quotation not found in the Cost & Profit report for ${month}.`)

  await generateCostProfitPDF(costProfit, 'quoted')
}
