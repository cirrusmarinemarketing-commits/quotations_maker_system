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
    // [Quotation PDF, claude_prompt.txt ("Part needed - ..." section rows)]:
    // 0.5 pt larger than `tableText` (the Cost Items table's item-row font,
    // 7.5) -- used only by the Cost Items table's own section-label rows
    // ("Part needed" / "Part needed - <brand>"), confirmed the only reader
    // of this constant.
    section: 8,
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
    // claude_prompt.txt ("tighten the footer by closing the empty space
    // above the signature row"), Change 1, step 3: 75 -> 60. This is the
    // footer's own content height (footer content top to the bottom of
    // the signature row's last line), rounded up to a whole millimetre,
    // for the expected/standard layout -- the left column (Payment
    // Terms/Remarks, 44.75 mm, entirely static content) is taller than
    // the Bank Information box in its own standard (unwrapped, 25.78125
    // mm) state, so: 44.75 (left column) + 4 (the same gap used between
    // the two columns) + 10.4 (the signature row's own title-to-Date-line
    // span, unchanged) = 59.15, rounded up to 60. See
    // generateQuotationPDF.ts's drawPageFooter for the actual, per-document
    // dynamic placement (below whichever column is actually taller) --
    // this config value assumes the standard case.
    height: 60,
    bottomMargin: 8,
  },
}

// claude_prompt.txt ("add two phone numbers to the Tel line for every
// company"), Change 2, step 1: appended after the company's own tel
// number(s) (or shown alone if the company has no tel), skipping any
// that already appears in the company's own tel text (compared by
// digits only -- see generateQuotationPDF.ts's phoneNumberPresent).
export const EXTRA_TEL_NUMBERS = ['+66 82-423-0617', '+66 82-423-0618']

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

export const computeCtlTotal = (price: number) => {
  if (!Number.isFinite(price)) return Math.ceil(price * (1 + CTL_MARKUP) * 100) / 100

  const [mantissa, exponentText] = price.toString().toLowerCase().split('e')
  const exponent = Number(exponentText ?? 0)
  const [whole, fraction = ''] = mantissa.split('.')
  // In satang, price * 1.07 * 100 is exactly price * 107. Parse the
  // number's decimal spelling as an integer ratio so binary float noise
  // cannot push an exact-satang result up by one.
  const coefficient = BigInt(`${whole}${fraction}`) * 107n
  const decimalPlaces = fraction.length - exponent
  const denominator = decimalPlaces > 0 ? 10n ** BigInt(decimalPlaces) : 1n
  const numerator = decimalPlaces < 0
    ? coefficient * 10n ** BigInt(-decimalPlaces)
    : coefficient
  let cents = numerator / denominator
  if (numerator > 0n && numerator % denominator !== 0n) cents += 1n

  return Number(cents) / 100
}

