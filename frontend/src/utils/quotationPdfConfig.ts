// ============================================================
// PDF LAYOUT CONFIGURATION
// ============================================================
// [Companies -> core migration, claude_prompt.txt] COMPANY, BANKS,
// CompanyCode, BankInfo, CompanyInfo, COMPANY_CONFIGS, and
// getCompanyConfig (all hardcoded company/bank data) have been removed
// from this file -- generateQuotationPDF.ts now loads the same fields
// from GET /companies/:id (default bank account = is_default) instead,
// and the header's company-name list from GET /companies. COMPANY_CONFIGS/
// CompanyInfo/getCompanyConfig had zero consumers anywhere in this app
// even before this change (confirmed by search) -- already dead code,
// not something this migration made unused.

export const PDF_LAYOUT = {
  page: {
    margin: 10,
    contentBottom: 80,
    notesBottom: 55,
    paymentBottom: 78,
    bankBottom: 10,
  },

  header: {
    top: 14,
    logoHeight: 15,
    jobBarHeight: 7,
    jobBoxHeight: 10,
  },

  table: {
    headerHeight: 5,
    sectionHeight: 5,
    itemMinHeight: 5,
    itemLineHeight: 2,
    itemPadding: 2,
    shippingHeight: 5,
    importTaxHeight: 5,
    discountHeight: 5,
  },

  columns: {
    qty: 13,
    unit: 14,
    price: 31,
    total: 31,
  },

  ctl: {
    headerHeight: 5,
    itemHeight: 5,
    noteMinHeight: 4,
    noteLineHeight: 3,
    notePadding: 1.5,
    totalHeight: 6,
    highlightHeight: 4,
  },

  notes: {
    lineHeight: 3,
    paddingVertical: 4,
    paddingHorizontal: 4,
    bottomSpacing: 4,
  },

  summary: {
    rowHeight: 5,
    totalHeight: 5,
    bottomSpacing: 5,
  },

  shipping: {
    show: true,
    label: 'Shipping Cost is included.',
    deliveryLabel: 'Estimated delivery time is',
    textColor: [255, 0, 0] as [number, number, number],
    gapAfter: 0,
    paddingHorizontal: 4,
    paddingVertical: 1,
    lineHeight: 3,
    backgroundColor: 255,
  },

  typography: {
    tableHeader: 8,
    tableText: 7.5,
    section: 7.5,
    small: 7.5,
    note: 7.5,
    summary: 9,
    total: 8,
  },

  bank: {
    boxHeight: 30,
    paddingHorizontal: 2,
    paddingTop: 5,
    titleSpacing: 5,
    lineHeight: 3.5,
  },

  signature: {
    width: 60,
    lineWidth: 42,
    topSpacing: 18,
  },

  footer: {
    height: 90,
    bottomMargin: 8,
  },
}

// ---- CTL ----
export const CTL_MARKUP = 0.07

export type CtlItemKey =
  | 'consumable'
  | 'traveling'
  | 'gasoline'
  | 'labour'

export const CTL_ITEM_DEFS: {
  key: CtlItemKey
  label: string
  hasNote?: boolean
  notePlaceholder?: string
}[] = [
    {
      key: 'consumable',
      label: 'Consumable / Material / Protection',
    },
    {
      key: 'traveling',
      label: 'Traveling time / Depreciation',
      hasNote: true,
      notePlaceholder: 'e.g. Project location: Boat Lagoon',
    },
    {
      key: 'gasoline',
      label: 'Gasoline / Depreciation / Vehicles',
    },
    {
      key: 'labour',
      label: 'Labour Cost Estimation',
      hasNote: true,
      notePlaceholder:
        'e.g. 1 Day / 1 Technicians: Delay Timer Repair, Replacement of Components & Reinstallation',
    },
  ]

export const computeCtlTotal = (price: number) =>
  Math.ceil(price * (1 + CTL_MARKUP) * 100) / 100

