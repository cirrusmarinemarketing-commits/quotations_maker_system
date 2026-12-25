import { useState, useEffect, useMemo, useCallback, useRef, useId, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  createId,
  createEmptyExternalPart,
  calculateSellingPrice,
  computeShippingAllocation,
  customerShippingForQuotation,
  validateExternalGroup,
  lotShipping,
  VAT_RATE,
  SHIPPING_METHOD_OPTIONS,
  type ShippingMethod,
  type SourceType,
  type ExternalPart,
  type ExternalGroup,
  type ValidationError,
  type DeliveryUnit,
  type CurrencyCode,
} from '../utils/externalPartsAllocation'
import { api } from '../services/api'
import {
  bangkokToday,
  fetchExchangeRates,
  resolveRate,
  normalizeCurrencyCode,
  DEFAULT_CURRENCY_BUFFER,
  type ExchangeRateEntry,
} from '../services/exchangeRate'
export type { ExternalPart, ExternalGroup }
type Unit = {
  id: string
  name: string
  abbreviation: string
  isActive: boolean
  createdAt: string
}
// claude_prompt.txt ("CHANGE 1"), item 5: id/name is all this form needs
// from the picker (abbreviation is in the lookup response too, but this
// form has never shown it for sourceName and has no reason to start).
type SupplierOption = {
  id: string
  name: string
}
type Props = {
  open: boolean
  onClose: () => void
  onSubmit: (group: ExternalGroup) => void
  initialGroup?: ExternalGroup | null
  focusPartId?: string | null
}
const DEFAULT_MARKUP = 54
const DEFAULT_WARRANTY: Record<SourceType, string> = {
  import: "Manufacturer's Terms",
  local_supplier: "Supplier's Terms",
  local_purchase: '',
}
const CURRENCY_OPTIONS: { code: CurrencyCode; label: string }[] = [
  { code: 'THB', label: 'THB : Thai Baht' },
  { code: 'EUR', label: 'EUR : Euro' },
  { code: 'USD', label: 'USD : US Dollar' },
  { code: 'SGD', label: 'SGD : Singapore Dollar' },
  { code: 'AUD', label: 'AUD : Australian Dollar' },
  { code: 'GBP', label: 'GBP : British Pound' },
]
const RATE_TYPE_LABELS: Record<string, string> = {
  sellNotes: 'Notes sell',
}
const IMPORT_TAX_OPTIONS = [0, 10, 15, 20, 30, 35]
// Markup % field is a combobox: click the arrow to pick one of these common
// margins, or type any other number straight into the box.
const MARKUP_PRESETS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 54, 67, 82, 100]

const MARKUP_LIST_MAX_HEIGHT = 288
const MARKUP_ROW_HEIGHT = 36

type MarkupInputProps = {
  value: number
  onChange: (next: number) => void
  style?: React.CSSProperties
  ariaLabel?: string
}

type MarkupListPosition = {
  left: number
  width: number
  top: number | null
  bottom: number | null
  maxHeight: number
}

// Markup is a whole number only: show it without decimals and round any
// incoming non-integer value before displaying it.
const markupToDraft = (n: number): string => (Number.isFinite(n) ? String(Math.round(n)) : '')

// Whole number, up to 9 digits. No decimal point is accepted.
const MARKUP_DRAFT_PATTERN = /^\d{0,9}$/

function MarkupInput({
  value,
  onChange,
  style,
  ariaLabel = 'Markup %',
}: MarkupInputProps) {
  const [draft, setDraft] = useState<string>(markupToDraft(value))
  const [focused, setFocused] = useState(false)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [pos, setPos] = useState<MarkupListPosition | null>(null)

  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()

  // While the user is typing we show their draft text (so "5." or an empty box
  // is allowed); otherwise we always show the value held by the form.
  const shown = focused ? draft : markupToDraft(value)

  const closeList = useCallback(() => setOpen(false), [])

  const openList = useCallback(() => {
    const el = inputRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom - 8
    const spaceAbove = rect.top - 8
    const wanted = Math.min(MARKUP_PRESETS.length * MARKUP_ROW_HEIGHT + 8, MARKUP_LIST_MAX_HEIGHT)
    const flip = spaceBelow < wanted && spaceAbove > spaceBelow
    const room = flip ? spaceAbove : spaceBelow
    setPos({
      left: rect.left,
      width: Math.max(rect.width, 104),
      top: flip ? null : rect.bottom + 4,
      bottom: flip ? window.innerHeight - rect.top + 4 : null,
      maxHeight: Math.max(120, Math.min(wanted, room)),
    })
    setActiveIndex(MARKUP_PRESETS.indexOf(value))
    setOpen(true)
  }, [value])

  // Close on outside click, Escape handled on the input, and on any scroll or
  // resize outside the list (the list is positioned with fixed coordinates).
  useEffect(() => {
    if (!open) return
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (wrapRef.current?.contains(target)) return
      if (listRef.current?.contains(target)) return
      setOpen(false)
    }
    const onScrollOrResize = (e: Event) => {
      if (e.target instanceof Node && listRef.current?.contains(e.target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [open])

  // Keep the highlighted row visible when moving with the keyboard.
  useEffect(() => {
    if (!open || activeIndex < 0) return
    const row = listRef.current?.children[activeIndex] as HTMLElement | undefined
    row?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  const selectPreset = (preset: number) => {
    setDraft(markupToDraft(preset))
    onChange(preset)
    setOpen(false)
    inputRef.current?.focus()
  }

  const handleInput = (raw: string) => {
    if (!MARKUP_DRAFT_PATTERN.test(raw)) return
    setDraft(raw)
    // An empty box counts as 0, matching the previous number input.
    const next = raw === '' ? 0 : Number(raw)
    if (Number.isFinite(next)) onChange(next)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) {
        openList()
      } else {
        setActiveIndex((i) => Math.min(i + 1, MARKUP_PRESETS.length - 1))
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) {
        openList()
      } else {
        setActiveIndex((i) => Math.max(i - 1, 0))
      }
    } else if (e.key === 'Enter') {
      if (open && activeIndex >= 0) {
        e.preventDefault()
        selectPreset(MARKUP_PRESETS[activeIndex])
      }
    } else if (e.key === 'Escape') {
      if (open) {
        // Close only the list, not the surrounding dialog.
        e.preventDefault()
        e.stopPropagation()
        closeList()
      }
    } else if (e.key === 'Tab') {
      closeList()
    }
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%' }}>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="none"
        aria-haspopup="listbox"
        data-testid="markup-input"
        value={shown}
        onChange={(e) => handleInput(e.target.value)}
        onFocus={() => {
          setDraft(markupToDraft(value))
          setFocused(true)
        }}
        onBlur={() => {
          setFocused(false)
          setOpen(false)
        }}
        onKeyDown={handleKeyDown}
        style={style}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={`${ariaLabel} presets`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) {
            closeList()
          } else {
            inputRef.current?.focus()
            openList()
          }
        }}
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          width: '30px',
          height: '100%',
          padding: 0,
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
        }}
      />
      {open && pos
        ? createPortal(
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={`${ariaLabel} presets`}
              onMouseDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                left: pos.left,
                width: pos.width,
                top: pos.top ?? undefined,
                bottom: pos.bottom ?? undefined,
                maxHeight: pos.maxHeight,
                overflowY: 'auto',
                margin: 0,
                padding: '4px 0',
                listStyle: 'none',
                boxSizing: 'border-box',
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '8px',
                boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
                zIndex: 1100,
              }}
            >
              {MARKUP_PRESETS.map((preset, index) => {
                const selected = preset === value
                const active = index === activeIndex
                return (
                  <li
                    key={preset}
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      selectPreset(preset)
                    }}
                    style={{
                      height: `${MARKUP_ROW_HEIGHT}px`,
                      lineHeight: `${MARKUP_ROW_HEIGHT}px`,
                      padding: '0 12px',
                      fontSize: '14px',
                      fontVariantNumeric: 'tabular-nums',
                      cursor: 'pointer',
                      color: selected ? '#0369A1' : '#0F172A',
                      fontWeight: selected ? 600 : 400,
                      background: active
                        ? '#E0F2FE'
                        : selected
                          ? '#F0F9FF'
                          : 'transparent',
                    }}
                  >
                    {preset}%
                  </li>
                )
              })}
            </ul>,
            document.body
          )
        : null}
    </div>
  )
}
function roundDecimal(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round((Number(value) || 0) * factor + Number.EPSILON) / factor
}
function moneyToCents(value: number): number {
  return Math.round((Number(value) || 0) * 100)
}
function centsToMoney(cents: number): number {
  return cents / 100
}
function toTHB(amount: number, rate: number): number {
  return (Number(amount) || 0) * (Number(rate) || 0)
}
// Reverse of the buffer: raw rate such that raw * (1 + buffer/100) = appliedRate
function actualFromApplied(appliedRate: number, bufferPercent: number): number {
  const multiplier = 1 + (Number(bufferPercent) || 0) / 100
  return multiplier > 0 ? appliedRate / multiplier : appliedRate
}
const RATE_DECIMALS = 6
function applyBuffer(rawRate: number, bufferPercent: number): number {
  return roundDecimal(rawRate * (1 + (Number(bufferPercent) || 0) / 100), RATE_DECIMALS)
}
function calculateShippingVat(shippingCost: number): number {
  const shippingCents = moneyToCents(roundDecimal(shippingCost, 6))
  return centsToMoney(Math.round(shippingCents * 7 / 100))
}
function createEmptyPart(rate = 1, currency: CurrencyCode = 'THB'): ExternalPart {
  const unitCost = 0
  const unitCostTHB = toTHB(unitCost, rate)
  return createEmptyExternalPart({
    markupPercent: DEFAULT_MARKUP,
    unitCost,
    unitCostTHB,
    unitPrice: calculateSellingPrice(unitCostTHB, DEFAULT_MARKUP, currency),
    unit: 'EA'
  })
}
export default function ExternalPartForm({
  open,
  onClose,
  onSubmit,
  initialGroup,
  focusPartId,
}: Props) {
  const [sourceType, setSourceType] = useState<SourceType>('import')
  const [sourceName, setSourceName] = useState('')
  // claude_prompt.txt ("CHANGE 1"), item 5: the picked supplier, or null.
  // `sourceName` above is kept (not removed) purely to carry forward an
  // existing, pre-this-round group's stored text when the user never
  // picks a supplier for it (item 4) -- it is no longer user-editable
  // text anywhere in this form.
  const [supplierId, setSupplierId] = useState<string | null>(null)
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([])
  const [suppliersLoading, setSuppliersLoading] = useState(false)
  const [country, setCountry] = useState('')
  const [parts, setParts] = useState<ExternalPart[]>([])
  const [shippingCost, setShippingCost] = useState(0) // THB, before VAT
  const [shippingCostFc, setShippingCostFc] = useState(0) // Original currency, before VAT
  // const [importTax, setImportTax] = useState(0)
  const [estimatedDeliveryValue, setEstimatedDeliveryValue] = useState(0)
  const [estimatedDeliveryMaxValue, setEstimatedDeliveryMaxValue] = useState(0)
  const [estimatedDeliveryUnit, setEstimatedDeliveryUnit] = useState<DeliveryUnit>('weeks')
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod | ''>('')
  const [warranty, setWarranty] = useState(DEFAULT_WARRANTY.import)
  const [installationIncluded, setInstallationIncluded] = useState(false)
  const [units, setUnits] = useState<Unit[]>([])
  const [unitsLoading, setUnitsLoading] = useState(false)
  const [containsStockItems, setContainsStockItems] = useState(false)
  const [pendingFocusPartId, setPendingFocusPartId] = useState<string | null>(null)
  const [touchedFields, setTouchedFields] = useState<Set<string>>(new Set())
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const [brand, setBrand] = useState('')
  const [currency, setCurrency] = useState<CurrencyCode>('THB')
  // Applied exchange rate (raw + buffer). Used for every calculation and stored as exchange_rate.
  const [exchangeRate, setExchangeRate] = useState<number | null>(1)
  // Raw exchange rate before buffer. Not displayed; stored as actual_exchange_rate and
  // used as the base when the buffer is changed (including when editing an existing record).
  const [actualExchangeRate, setActualExchangeRate] = useState<number | null>(1)
  const [rateDate, setRateDate] = useState<string>(bangkokToday)
  const [rateSource, setRateSource] = useState<'unset' | 'bank' | 'manual' | 'loaded'>('unset')
  const [rateLoading, setRateLoading] = useState(false)
  const [rateError, setRateError] = useState('')
  const [rateEntry, setRateEntry] = useState<ExchangeRateEntry | null>(null)
  const [rateNotFoundFor, setRateNotFoundFor] = useState<{ currency: string; date: string } | null>(null)
  const [bufferPercent, setBufferPercent] = useState(DEFAULT_CURRENCY_BUFFER)

  const rateRequestRef = useRef(0)
  const showForeignCost = currency !== 'THB'
  useEffect(() => {
    if (!open) return
    const loadUnits = async () => {
      try {
        setUnitsLoading(true)
        const data = await api.listUnits()
        const activeUnits = Array.isArray(data)
          ? (data as Unit[]).filter((unit) => unit.isActive)
          : []
        setUnits(activeUnits)
        if (activeUnits.length > 0) {
          setParts((prev) =>
            prev.map((part) =>
              part.unit ? part : { ...part, unit: activeUnits[0].abbreviation }
            )
          )
        }
      } catch (error) {
        console.error('Failed to load units:', error)
        setUnits([])
      } finally {
        setUnitsLoading(false)
      }
    }
    loadUnits()
  }, [open])
  // claude_prompt.txt ("CHANGE 1"), item 5: same load-on-open pattern as
  // units above.
  useEffect(() => {
    if (!open) return
    const loadSuppliers = async () => {
      try {
        setSuppliersLoading(true)
        const result = await api.listSuppliers()
        setSuppliers(Array.isArray(result?.data) ? result.data : [])
      } catch (error) {
        console.error('Failed to load suppliers:', error)
        setSuppliers([])
      } finally {
        setSuppliersLoading(false)
      }
    }
    loadSuppliers()
  }, [open])
  useEffect(() => {
    if (!open) return
    setTouchedFields(new Set())
    setSubmitAttempted(false)
    setRateDate(bangkokToday())
    setRateError('')
    setRateEntry(null)
    setRateNotFoundFor(null)
    if (initialGroup) {
      const loadedBuffer = initialGroup.bufferPercent ?? DEFAULT_CURRENCY_BUFFER
      setBufferPercent(loadedBuffer)
      setSourceType(initialGroup.sourceType)
      setSourceName(initialGroup.sourceName)
      setSupplierId(initialGroup.supplierId ?? null)
      setBrand(initialGroup.brand ?? '')
      setCountry(initialGroup.country)
      setParts(initialGroup.parts)
      const loadedCurrency = initialGroup.currency ?? 'THB'
      const loadedRate = initialGroup.exchangeRate ?? 1
      setCurrency(loadedCurrency)
      setExchangeRate(loadedRate)
      // Base for recalculation: the stored raw rate. Records saved before
      // actual_exchange_rate existed fall back to un-buffering the stored rate.
      setActualExchangeRate(
        loadedCurrency === 'THB'
          ? 1
          : initialGroup.actualExchangeRate != null && initialGroup.actualExchangeRate > 0
            ? initialGroup.actualExchangeRate
            : actualFromApplied(loadedRate, loadedBuffer)
      )
      setShippingCost(initialGroup.shippingCost)
      setShippingCostFc(
        initialGroup.shippingCostFc ??
        (loadedCurrency === 'THB'
          ? initialGroup.shippingCost
          : loadedRate > 0
            ? initialGroup.shippingCost / loadedRate
            : 0)
      )
      setRateSource(initialGroup.currency && initialGroup.currency !== 'THB' ? 'loaded' : 'unset')
      setRateDate(initialGroup.exchangeRateDate || bangkokToday())
      const deliveryMatch = initialGroup.estimatedDelivery.match(/^(\d+)(?:\s*[-–]\s*(\d+))?\s+(\w+)$/i)
      setEstimatedDeliveryValue(deliveryMatch ? Number(deliveryMatch[1]) : 0)
      setEstimatedDeliveryMaxValue(deliveryMatch?.[2] ? Number(deliveryMatch[2]) : 0)
      setEstimatedDeliveryUnit(deliveryMatch ? (deliveryMatch[3].toLowerCase() as DeliveryUnit): 'weeks')
      setShippingMethod(initialGroup.shippingMethod ?? '')
      setWarranty(initialGroup.warranty)
      setInstallationIncluded(initialGroup.installationIncluded)
      setContainsStockItems(initialGroup.containsStockItems)
      setPendingFocusPartId(focusPartId ?? null)
    } else {
      setBufferPercent(DEFAULT_CURRENCY_BUFFER)
      setSourceType('import')
      setSourceName('')
      setSupplierId(null)
      setBrand('')
      setCountry('')
      setParts([])
      setShippingCost(0)
      setShippingCostFc(0)
      setCurrency('THB')
      setExchangeRate(1)
      setActualExchangeRate(1)
      setRateSource('unset')
      setEstimatedDeliveryValue(0)
      setEstimatedDeliveryMaxValue(0)
      setEstimatedDeliveryUnit('weeks')
      setShippingMethod('')
      setWarranty(DEFAULT_WARRANTY.import)
      setInstallationIncluded(false)
      setContainsStockItems(false)
      setPendingFocusPartId(null)
    }
  }, [open, initialGroup, focusPartId])
  useEffect(() => {
    setParts((prev) =>
      prev.map((part) => {
        const unitCostTHB = toTHB(part.unitCost, exchangeRate ?? 0)
        return {
          ...part,
          unitCostTHB,
          unitPrice: calculateSellingPrice(unitCostTHB, part.markupPercent, currency),
        }
      })
    )
  }, [exchangeRate, currency])
  useEffect(() => {
    const rate = currency === 'THB' ? 1 : exchangeRate ?? 0
    setShippingCost(roundDecimal(toTHB(shippingCostFc, rate), 3))
  }, [shippingCostFc, exchangeRate, currency])
  useEffect(() => {
    if (!pendingFocusPartId) return
    if (!parts.some((part) => part.id === pendingFocusPartId)) return
    const rowEl = document.getElementById(`external-part-row-${pendingFocusPartId}`)
    const inputEl = document.getElementById(`external-part-name-${pendingFocusPartId}`)
    rowEl?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      ; (inputEl as HTMLInputElement | null)?.focus()
    setPendingFocusPartId(null)
  }, [parts, pendingFocusPartId])
  const partsSubtotal = useMemo(
    () =>
      parts.reduce((sum, part) => {
        const quotationQty = part.hasStockPortion
          ? Math.max(0, part.qty - part.stockQty)
          : part.qty
        const lineTotalCents = moneyToCents(part.unitPrice) * quotationQty
        return sum + centsToMoney(lineTotalCents)
      }, 0),
    [parts]
  )
  const calculatedImportTax = useMemo(() => {
    if (sourceType !== 'import') return 0
    return roundDecimal(
      parts.reduce((sum, part) => {
        const quotationQty = part.hasStockPortion
          ? Math.max(0, part.qty - part.stockQty)
          : part.qty
        const lineTotal = centsToMoney(moneyToCents(part.unitPrice) * quotationQty)
        return sum + roundDecimal(lineTotal * (part.importTaxPercent ?? 0) / 100, 3)
      }, 0),
      3
    )
  }, [parts, sourceType])
  const shippingVat = useMemo(
    () => calculateShippingVat(shippingCost),
    [shippingCost]
  )
  // const groupTotal = useMemo(
  //   () => roundDecimal(partsSubtotal + shippingTotal + importTax, 6),
  //   [partsSubtotal, shippingTotal, importTax]
  // )
  // claude_prompt.txt, fix 2: "A group opened for editing keeps its stored
  // initialGroup.transferFee when it is re-saved ... A stored null still
  // falls back to the currency default, a new group still uses the currency
  // default, and if the user changes the currency of an existing group the
  // new currency's default applies." `initialGroup` only carries the
  // ORIGINAL currency's fee -- once the user picks a different currency,
  // that stored THB/SGD/etc. figure is no longer meaningful, so this reverts
  // to null (which lotShipping() below already resolves to the new
  // currency's own default) the moment `currency` no longer matches
  // `initialGroup.currency`. A brand-new group (`initialGroup` unset) is
  // null from the start, same as before.
  const storedTransferFee =
    initialGroup && currency === initialGroup.currency ? initialGroup.transferFee ?? null : null
  const onQuotationShipping = useMemo(
    () =>
      customerShippingForQuotation(
        {
          parts,
          shippingCost,
          containsStockItems,
          currency,
          exchangeRate: exchangeRate ?? 0,
          shippingCostFc,
          transferFee: storedTransferFee,
        },
        'A'
      ),
    [parts, shippingCost, shippingCostFc, containsStockItems, currency, exchangeRate, storedTransferFee]
  )
  const groupTotal = useMemo(
    () => roundDecimal(partsSubtotal + onQuotationShipping + calculatedImportTax, 3),
    [partsSubtotal, onQuotationShipping, calculatedImportTax]
  )
  const shippingAllocation = useMemo(
    () => computeShippingAllocation({ parts, shippingCost, containsStockItems }),
    [parts, shippingCost, containsStockItems]
  )
  const boxWeight = shippingAllocation.totalWeight
  const stockWeight = shippingAllocation.stockWeight
  const shippingBreakdown = useMemo(
    () =>
      lotShipping({
        shippingCostFc,
        rate: currency === 'THB' ? 1 : exchangeRate ?? 0,
        currency,
        transferFee: storedTransferFee,
        rule: 'A',
      }),
    [shippingCostFc, exchangeRate, currency, storedTransferFee]
  )
  const shippingBeforeRounding = roundDecimal(shippingBreakdown.shippingThb * (1 + VAT_RATE) + (shippingBreakdown.transferFeeApplied ?? 0), 3)
  const shippingRoundingAdjustment = roundDecimal(shippingBreakdown.customerShipping - shippingBeforeRounding, 3)
  const validationErrors = useMemo<ValidationError[]>(
    () =>
      validateExternalGroup({
        id: '',
        sourceType,
        sourceName,
        supplierId,
        brand,
        country,
        parts,
        shippingCost,
        importTax: calculatedImportTax,
        estimatedDelivery: '',
        warranty,
        installationIncluded,
        containsStockItems,
        currency,
        exchangeRate: exchangeRate ?? 0,
        actualExchangeRate: actualExchangeRate ?? 0,
        // claude_prompt.txt, fix 4: "pass the selected date state (rateDate;
        // null when the group is THB or has no date) instead of null."
        exchangeRateDate: currency === 'THB' ? null : rateDate || null,
        shippingCostFc,
        importTaxPercent: initialGroup?.importTaxPercent ?? null,
        transferFee: initialGroup?.transferFee ?? null,
      }),
    [
      sourceType,
      sourceName,
      supplierId,
      brand,
      country,
      parts,
      shippingCost,
      calculatedImportTax,
      warranty,
      installationIncluded,
      containsStockItems,
      currency,
      exchangeRate,
      actualExchangeRate,
      initialGroup,
      shippingCostFc,
      rateDate,
    ]
  )
  const errorsByPart = useMemo(() => {
    const map = new Map<string, ValidationError[]>()
    for (const err of validationErrors) {
      if (!err.partId) continue
      map.set(err.partId, [...(map.get(err.partId) ?? []), err])
    }
    return map
  }, [validationErrors])
  const addPart = useCallback(() => {
    const newPart: ExternalPart = {
      ...createEmptyPart(exchangeRate ?? 0, currency),
      unit: 'EA',
    }

    setParts((prev) => [...prev, newPart])
    setPendingFocusPartId(newPart.id)
  }, [exchangeRate, currency])
  const updatePart = useCallback(
    (id: string, patch: Partial<ExternalPart>) => {
      setParts((prev) =>
        prev.map((part) => {
          if (part.id !== id) return part
          const updated = { ...part, ...patch }
          const unitCostTHB = toTHB(updated.unitCost, exchangeRate ?? 0)
          return {
            ...updated,
            unitCostTHB,
            unitPrice: calculateSellingPrice(
              unitCostTHB,
              updated.markupPercent,
              currency
            ),
          }
        })
      )
    },
    [exchangeRate, currency]
  )
  const removePart = useCallback((id: string) => {
    setParts((prev) => prev.filter((part) => part.id !== id))
  }, [])
  const markTouched = useCallback((partId: string, field: string) => {
    const key = `${partId}:${field}`
    setTouchedFields((prev) =>
      prev.has(key) ? prev : new Set(prev).add(key)
    )
  }, [])
  const handleSourceTypeChange = useCallback((value: SourceType) => {
    setSourceType(value)
    setWarranty(DEFAULT_WARRANTY[value])
    if (value === 'local_purchase') setShippingCost(0)
  }, [])

  // claude_prompt.txt ("Fix: ExternalPartForm exchange rate, buffer, transfer
  // fee, rate date in validation"), fix 3: "when actualExchangeRate is null,
  // exchangeRate stays as it is ... never 0" and "When rateSource is
  // 'manual', a buffer change changes only bufferPercent; exchangeRate and
  // actualExchangeRate are not touched." Previously the `rateSource ===
  // 'manual' || actualExchangeRate == null` branch called
  // `applyBuffer(actualExchangeRate, nextBuffer)` even when
  // `actualExchangeRate` was null -- `null * (1 + buffer/100)` coerces to
  // `0` in JS, silently setting exchangeRate to 0 (the audit's finding).
  // Both cases below now simply leave exchangeRate untouched.
  const handleBufferChange = useCallback((value: number) => {
    const nextBuffer = Number.isFinite(value)
      ? Math.min(100, Math.max(0, value))
      : DEFAULT_CURRENCY_BUFFER
    setBufferPercent(nextBuffer)
    if (currency === 'THB') return
    if (rateSource === 'manual') return
    if (actualExchangeRate == null) return

    if (actualExchangeRate > 0) {
      setExchangeRate(applyBuffer(actualExchangeRate, nextBuffer))
    }
  }, [currency, rateSource, actualExchangeRate])
  const loadBankRate = useCallback(async (code: CurrencyCode, date: string) => {
    if (api.mode !== 'ems') return
    if (code === 'THB') return
    const ticket = ++rateRequestRef.current
    setRateLoading(true)
    setRateError('')
    try {
      const entries = await fetchExchangeRates(date)
      if (rateRequestRef.current !== ticket) return
      const resolved = resolveRate(entries, code, bufferPercent)
      if (resolved) {
        setExchangeRate(applyBuffer(Number(resolved.entry.rateToTHB), bufferPercent))
        setActualExchangeRate(Number(resolved.entry.rateToTHB))
        setRateEntry(resolved.entry)
        setRateNotFoundFor(null)
        setRateSource('bank')
      } else {
        setExchangeRate(null)
        setActualExchangeRate(null)
        setRateEntry(null)
        setRateNotFoundFor({ currency: normalizeCurrencyCode(code), date })
        setRateSource('unset')
      }
    } catch (error) {
      if (rateRequestRef.current !== ticket) return
      setRateError(error instanceof Error ? error.message : 'Failed to load exchange rates')
      setRateEntry(null)
      setRateNotFoundFor(null)
    } finally {
      if (rateRequestRef.current === ticket) setRateLoading(false)
    }
  }, [bufferPercent])
  const handleCurrencyChange = useCallback((code: CurrencyCode) => {
    setCurrency(code)
    if (code === 'THB') {
      setExchangeRate(1)
      setActualExchangeRate(1)
      setRateSource('unset')
      setRateError('')
      setRateEntry(null)
      setRateNotFoundFor(null)
      return
    }
    if (api.mode !== 'ems') return
    setRateSource('unset')
    setRateError('')
    setRateEntry(null)
    setRateNotFoundFor(null)
    setExchangeRate(null)
    setActualExchangeRate(null)
    void loadBankRate(code, rateDate)
  }, [loadBankRate, rateDate])
  // claude_prompt.txt, fix 1: "Changing the date always fetches the SCB rate
  // for the new date, whatever rateSource is." The previous `rateSource ===
  // 'manual'` early return (the audit's root cause) is gone -- a date change
  // always calls loadBankRate(), which on success sets actualExchangeRate to
  // the fetched rate, exchangeRate via applyBuffer(), and rateSource back to
  // 'bank' (discarding any earlier typed rate), or keeps the existing
  // error/blocked-submission behaviour on failure -- both already
  // loadBankRate()'s own unchanged behaviour.
  const handleDateChange = useCallback((date: string) => {
    setRateDate(date)
    if (currency === 'THB') return
    void loadBankRate(currency, date)
  }, [currency, loadBankRate])
  // claude_prompt.txt, fix 1: "Typing in the Exchange Rate field ... changes
  // only exchangeRate (and sets rateSource to 'manual'). It must not compute
  // or change actualExchangeRate: remove the use of actualFromApplied
  // there." actualExchangeRate now keeps whatever it already was (the SCB
  // rate of the selected date, a loaded group's stored value, or null).
  const handleManualRateChange = useCallback((value: number | null) => {
    setExchangeRate(value)
    setRateSource('manual')
    setRateError('')
    setRateNotFoundFor(null)
    rateRequestRef.current += 1
  }, [])
  const useBankRate = useCallback(() => {
    void loadBankRate(currency, rateDate)
  }, [currency, rateDate, loadBankRate])
  const resetForm = useCallback(() => {
    setSourceType('import')
    setSourceName('')
    setSupplierId(null)
    setBrand('')
    setCountry('')
    setParts([])
    setShippingCost(0)
    setCurrency('THB')
    setExchangeRate(1)
    setActualExchangeRate(1)
    setRateSource('unset')
    setRateDate(bangkokToday())
    setRateError('')
    setRateEntry(null)
    setRateNotFoundFor(null)
    setEstimatedDeliveryValue(0)
    setEstimatedDeliveryMaxValue(0)
    setEstimatedDeliveryUnit('weeks')
    setShippingMethod('')
    setWarranty(DEFAULT_WARRANTY.import)
    setInstallationIncluded(false)
    setContainsStockItems(false)
    setTouchedFields(new Set())
    setSubmitAttempted(false)
    setBufferPercent(DEFAULT_CURRENCY_BUFFER)
  }, [])
  // claude_prompt.txt ("CHANGE 1"), item 4: a supplier is required for a
  // brand-new group (no initialGroup); an EXISTING group may be saved
  // with no supplier picked, keeping whatever it already has (including
  // staying NULL) -- there is no free-text fallback any more, so "valid"
  // can no longer mean "sourceName is non-empty."
  const supplierValid = !!supplierId || !!initialGroup
  const hasParts = parts.length > 0
  const rateValid = currency === 'THB' || (exchangeRate !== null && exchangeRate > 0)
  const partsValid = parts.every(
    (part) =>
      part.partName.trim().length > 0 &&
      part.qty > 0 &&
      part.unitCost >= 0 &&
      part.unit.trim().length > 0
  )
  const canSubmit =
    supplierValid &&
    hasParts &&
    partsValid &&
    rateValid &&
    validationErrors.length === 0
  const missingSummary = useMemo(() => {
    if (canSubmit) return null
    const issues: string[] = []
    if (!supplierValid) issues.push('Supplier')
    if (!hasParts) {
      issues.push('at least one part')
    } else if (!partsValid) {
      issues.push('part name, qty, and unit on every part')
    }
    if (!rateValid) issues.push('exchange rate > 0')
    if (validationErrors.length > 0) {
      issues.push(
        `${validationErrors.length} stock allocation ${validationErrors.length === 1 ? 'issue' : 'issues'
        }`
      )
    }
    return issues.length > 0 ? `Missing: ${issues.join(', ')}` : null
  }, [
    canSubmit,
    supplierValid,
    hasParts,
    partsValid,
    rateValid,
    validationErrors,
  ])
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canSubmit) {
      setSubmitAttempted(true)
      return
    }
    const estimatedDelivery =
    estimatedDeliveryValue > 0
      ? estimatedDeliveryMaxValue > 0
        ? `${estimatedDeliveryValue}-${estimatedDeliveryMaxValue} ${estimatedDeliveryUnit}`
        : `${estimatedDeliveryValue} ${estimatedDeliveryUnit}`
      : ''

    const normalizedParts = parts.map((part) => {
      const unitCostTHB = toTHB(part.unitCost, exchangeRate ?? 0)
      const unitPrice = calculateSellingPrice(unitCostTHB, part.markupPercent, currency)
      const quotationQty = part.hasStockPortion
        ? Math.max(0, part.qty - part.stockQty)
        : part.qty
      const lineTotal = centsToMoney(moneyToCents(unitPrice) * quotationQty)
      const importTaxPercent = sourceType === 'import' ? (part.importTaxPercent ?? 0) : 0
      const importTaxAmount = roundDecimal(lineTotal * importTaxPercent / 100, 3)

      return {
        ...part,
        unitCost: roundDecimal(part.unitCost, 6),
        unitCostTHB,
        markupPercent: roundDecimal(part.markupPercent, 6),
        unitPrice,
        importTaxPercent,
        importTaxAmount,
      }
    })

    // claude_prompt.txt ("CHANGE 1"), item 3: the backend is the actual
    // authority on source_name whenever supplierId is sent (it snapshots
    // the supplier's own current name server-side) -- this is only a
    // best-effort cosmetic value so the UI doesn't show stale/blank text
    // between submit and the next reload. When no supplier is picked,
    // the existing group's own stored sourceName is sent unchanged (item
    // 4: "its stored source_name is kept as is").
    const resolvedSourceName = supplierId
      ? suppliers.find((s) => s.id === supplierId)?.name ?? sourceName.trim()
      : sourceName.trim()

    const group: ExternalGroup = {
      id: initialGroup?.id ?? createId(),
      sourceType,
      sourceName: resolvedSourceName,
      supplierId,
      brand: brand.trim(),
      country: country.trim(),
      parts: normalizedParts,
      shippingCost: roundDecimal(shippingCost, 6),
      importTax: roundDecimal(calculatedImportTax, 6),
      estimatedDelivery,
      shippingMethod: shippingMethod || null,
      warranty,
      installationIncluded,
      containsStockItems,
      currency,
      exchangeRate: roundDecimal(exchangeRate ?? 0, 6),
      actualExchangeRate: currency === 'THB' ? 1 : roundDecimal(actualExchangeRate ?? 0, 6),
      exchangeRateDate:
        currency === 'THB' ? null : rateSource === 'bank' && rateEntry ? rateEntry.effectiveDate : rateDate,
      shippingCostFc: roundDecimal(shippingCostFc, 6),
      importTaxPercent: initialGroup?.importTaxPercent ?? null,
      transferFee: shippingBreakdown.transferFeeApplied,
      bufferPercent: roundDecimal(bufferPercent, 3),
    }
    onSubmit(group)
    resetForm()
  }
  const toggleHasStockPortion = useCallback(
    (id: string, checked: boolean) => {
      setParts((prev) =>
        prev.map((part) =>
          part.id === id
            ? {
              ...part,
              hasStockPortion: checked,
              stockQty: checked ? part.stockQty : 0,
            }
            : part
        )
      )
    },
    []
  )
  if (!open) return null
  const chevronBg =
    "url(\"data:image/svg+xml,%3Csvg width='16' height='16' viewBox='0 0 16 16' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M4 6l4 4 4-4' stroke='%23475569' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")"
  const inputStyle: React.CSSProperties = {
    width: '100%',
    height: '44px',
    minHeight: '44px',
    boxSizing: 'border-box',
    padding: '0 12px',
    border: '1px solid #CBD5E1',
    borderRadius: '8px',
    background: '#FFFFFF',
    fontSize: '15px',
    lineHeight: '20px',
    display: 'block',
    flexShrink: 0,
    color: '#0F172A',
  }
  const selectStyle: React.CSSProperties = {
    ...inputStyle,
    appearance: 'none',
    WebkitAppearance: 'none',
    MozAppearance: 'none',
    paddingRight: '40px',
    backgroundImage: chevronBg,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 12px top 14px',
    backgroundSize: '16px 16px',
  }
  const numberInputStyle: React.CSSProperties = {
    ...inputStyle,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
  }
  const labelStyle: React.CSSProperties = {
    display: 'block',
    marginBottom: '6px',
    fontSize: '13px',
    lineHeight: '16px',
    fontWeight: 600,
    color: '#334155',
  }
  const fieldStyle: React.CSSProperties = {
    display: 'block',
    width: '100%',
    minWidth: 0,
  }

  // Named columns use the spec's exact pixel widths. The two conditional
  // extra columns (Cost (THB) when showForeignCost, and the stock-allocation
  // columns when containsStockItems) have no counterpart in the spec's
  // column list, so their pre-existing widths are kept unchanged (100px/
  // 110px and 88px/120px/72px respectively) rather than invented.
  // A stray, unused extra width token (110px, left over with no header or
  // cell after an earlier removed column) previously sat between Total and
  // Import Tax % / Amount in both branches below -- removed; it rendered as
  // an unlabelled ~110px gap between those two columns.
  // Compact widths: Part Name takes the free space (min 240) so the table fits the dialog without scrolling
  const baseColumnWidths = showForeignCost
    ? 'minmax(240px, 1fr) 72px 92px 120px 116px 104px 116px 124px'
    : 'minmax(240px, 1fr) 72px 92px 120px 104px 116px 124px'

  const stockColumnWidths = '96px 132px 80px'
  const taxColumnWidth = '116px'
  const actionColumnWidth = '52px'

  const partsGridColumns = containsStockItems
    ? `${baseColumnWidths} ${taxColumnWidth} ${stockColumnWidths} ${actionColumnWidth}`
    : `${baseColumnWidths} ${taxColumnWidth} ${actionColumnWidth}`

  // 240 + 72 + 92 + 120 + 104 + 116 + 124 + tax 116 + action 52 = 1036; optional columns add their widths
  const partsTableMinWidth =
    1036 + (showForeignCost ? 116 : 0) + (containsStockItems ? 308 : 0)

  const partsHeaders = showForeignCost
    ? containsStockItems
      ? ['Part Name *', 'Qty', 'Unit', `Cost (${currency})`, 'Cost (THB)', 'Markup %', 'Selling', 'Total', 'Import Tax % / Amount', 'Keep stock', 'Quote Qty', '']
      : ['Part Name *', 'Qty', 'Unit', `Cost (${currency})`, 'Cost (THB)', 'Markup %', 'Selling', 'Total', 'Import Tax % / Amount', '']
    : containsStockItems
      ? ['Part Name *', 'Qty', 'Unit', 'Unit Cost', 'Markup %', 'Selling', 'Total', 'Import Tax % / Amount', 'Keep stock', 'Quote Qty', '']
      : ['Part Name *', 'Qty', 'Unit', 'Unit Cost', 'Markup %', 'Selling', 'Total', 'Import Tax % / Amount', '']

  // "Part Name *" stays left-aligned (padding-left 24); every other header is
  // centred over its column so short labels like Qty / Unit / Total sit in the
  // middle of the cell. The trailing empty (action) header gets padding
  // 12px 24px 12px 8px, all others 12px 8px.
  // Text columns are left-aligned; number columns are right-aligned to sit over their values
  const leftAlignedHeaders = new Set(['Part Name *', 'Unit', 'Keep stock'])
  const headerCellStyleFor = (header: string, isLast: boolean): React.CSSProperties => {
    const isLeftAligned = leftAlignedHeaders.has(header)
    return {
      display: 'flex',
      alignItems: 'center',
      justifyContent: isLeftAligned ? 'flex-start' : 'flex-end',
      textAlign: isLeftAligned ? 'left' : 'right',
      boxSizing: 'border-box',
      padding: header === 'Part Name *' ? '8px 6px 8px 20px' : isLast ? '8px 20px 8px 6px' : '8px 6px',
      fontSize: '12px',
      lineHeight: '16px',
      fontWeight: 500,
      color: '#64748B',
      whiteSpace: 'normal',
    }
  }
  // Body cells: compact 8px/6px padding, wider outer edges on the first and last cell
  const bodyCellStyleFor = (isFirst: boolean, isLast: boolean): React.CSSProperties => ({
    boxSizing: 'border-box',
    alignSelf: 'start',
    padding: isFirst ? '8px 6px 8px 20px' : isLast ? '8px 20px 8px 6px' : '8px 6px',
    minWidth: 0,
  })

  // Parts-table controls only; the rest of the form keeps its 44px fields
  const cellInputStyle: React.CSSProperties = {
    ...inputStyle,
    height: '36px',
    minHeight: '36px',
    padding: '0 10px',
    borderRadius: '6px',
    fontSize: '14px',
  }
  const cellNumberStyle: React.CSSProperties = {
    ...cellInputStyle,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
  }
  const cellSelectStyle: React.CSSProperties = {
    ...cellInputStyle,
    appearance: 'none',
    WebkitAppearance: 'none',
    MozAppearance: 'none',
    paddingRight: '26px',
    backgroundImage: chevronBg,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 6px center',
    backgroundSize: '14px 14px',
  }
  // Calculated values read as plain numbers, not as disabled inputs
  const cellValueStyle: React.CSSProperties = {
    height: '36px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    fontSize: '14px',
    color: '#334155',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  }

  const overlayStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 1000,
    background: 'rgba(11, 31, 58, 0.6)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '48px 24px',
    overflowY: 'auto',
  }
  const modalStyle: React.CSSProperties = {
    width: '100%',
    maxWidth: '1522px',
    maxHeight: '94vh',
    background: '#FFFFFF',
    borderRadius: '12px',
    boxShadow: '0 24px 64px rgba(11,31,58,0.35)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  }
  const sectionHeadingStyle: React.CSSProperties = {
    fontSize: '16px',
    lineHeight: '24px',
    fontWeight: 600,
    color: '#0F172A',
  }
  const sectionSubtextStyle: React.CSSProperties = {
    marginTop: '2px',
    fontSize: '13px',
    lineHeight: '18px',
    color: '#64748B',
  }
  const cardStyle: React.CSSProperties = {
    border: '1px solid #E2E8F0',
    borderRadius: '12px',
    background: '#FFFFFF',
    flexShrink: 0,
  }
  return (
    // claude_prompt.txt ("Quotation Frontend -- Implement Three Audited
    // Fixes"), Scope 2: the backdrop no longer closes this dialog on
    // click -- it must stay open until the user explicitly closes it via
    // the close button or Cancel (both still call onClose directly,
    // unchanged below). The nested markup-preset dropdown's own,
    // separate outside-click effect (its own useEffect, elsewhere in
    // this file) is untouched by this.
    <div style={overlayStyle}>
      <div className="epf-dialog" style={modalStyle} role="dialog" aria-modal="true">
        {/* Inline styles can't target ::placeholder; this scoped rule
            (ancestor-classed to this dialog only) is the one exception. */}
        <style>{'.epf-dialog input::placeholder { color: #64748B; }'}</style>
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '16px',
            flexShrink: 0,
            background: '#FFFFFF',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', lineHeight: '24px', fontWeight: 600, color: '#0F172A' }}>
              {initialGroup ? 'Edit External Source' : 'Add External Source'}
            </h2>
            <div style={{ marginTop: '2px', fontSize: '13px', lineHeight: '18px', color: '#64748B' }}>
              {initialGroup ? 'Edit supplier, parts, and costs' : 'Supplier, parts, and costs'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              width: '44px',
              height: '44px',
              border: '1px solid #CBD5E1',
              borderRadius: '8px',
              background: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#475569" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>
        <form
          onSubmit={handleSubmit}
          style={{
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: '24px', background: '#F8FAFC', overflowY: 'auto', minHeight: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={cardStyle}>
              <div style={{ padding: '20px 24px 0' }}>
                <div style={sectionHeadingStyle}>Source</div>
                <div style={sectionSubtextStyle}>
                  Where these parts come from
                </div>
              </div>
              {/* Grouped by meaning: supplier, then currency and rate, then shipping and delivery */}
              <div style={{ padding: '20px 24px 24px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '16px', alignItems: 'start' }}>
                  <div style={fieldStyle}>
                    <label style={labelStyle}>Source Type *</label>
                    <select
                      value={sourceType}
                      onChange={(e) =>
                        handleSourceTypeChange(e.target.value as SourceType)
                      }
                      style={selectStyle}
                    >
                      <option value="import">Import</option>
                      <option value="local_supplier">Local Supplier</option>
                      <option value="local_purchase">Local Purchase</option>
                    </select>
                  </div>
                  <div style={fieldStyle}>
                    <label style={labelStyle}>Supplier *</label>
                    {/* claude_prompt.txt ("CHANGE 1"), item 5: "replace the
                        free-text supplier input with a selection from the
                        existing suppliers list... The user can only pick
                        an existing supplier; there is no free typing and no
                        'add new' option." The placeholder option is only a
                        valid, submittable choice (not `disabled`) when
                        editing an existing group -- that is item 4's
                        "updating a NULL-supplier_id group with no
                        supplierId must still work", shown here as the
                        group's own stored source_name so the user sees what
                        it currently is. For a brand-new group the same
                        placeholder is disabled, forcing a real pick,
                        matching "creating a new group requires a
                        supplierId." */}
                    <select
                      value={supplierId ?? ''}
                      onChange={(e) => setSupplierId(e.target.value || null)}
                      style={selectStyle}
                      disabled={suppliersLoading}
                    >
                      <option value="" disabled={!initialGroup}>
                        {suppliersLoading
                          ? 'Loading suppliers…'
                          : !initialGroup
                            ? '-- Select supplier --'
                            : sourceName.trim()
                              ? `${sourceName.trim()} (unlinked -- choose a supplier to link)`
                              : '-- Select supplier --'}
                      </option>
                      {/* A linked supplier that is no longer active (so it
                          no longer appears in the lookup's own list) must
                          still render as the selected value -- added as an
                          extra option, not a new filter on the lookup
                          itself. */}
                      {supplierId && !suppliers.some((s) => s.id === supplierId) && (
                        <option value={supplierId}>{sourceName.trim() || 'Current supplier'}</option>
                      )}
                      {suppliers.map((supplier) => (
                        <option key={supplier.id} value={supplier.id}>
                          {supplier.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {/*<div style={fieldStyle}>
                    <label style={labelStyle}>Country</label>
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="e.g. USA"
                      style={inputStyle}
                    />
                  </div>*/}
                  <div style={fieldStyle}>
                    <label style={labelStyle}>Brand</label>
                    <input
                      type="text"
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      placeholder="e.g. Webasto"
                      style={inputStyle}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 0.8fr)', gap: '16px', alignItems: 'start', marginTop: '20px', paddingTop: '20px', borderTop: '1px solid #F1F5F9' }}>
                  <div style={fieldStyle}>
                    <label style={labelStyle}>Currency</label>
                    <select
                      data-testid="external-currency-select"
                      value={currency}
                      onChange={(e) =>
                        handleCurrencyChange(e.target.value as CurrencyCode)
                      }
                      style={selectStyle}
                    >
                      {CURRENCY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={fieldStyle}>
                    <label style={labelStyle}>
                      Exchange Rate (1 {currency} → THB)
                      {rateSource === 'manual' && (
                        <span
                          data-testid="external-rate-edited-label"
                          style={{
                            marginLeft: '6px',
                            fontSize: '11px',
                            fontWeight: 400,
                            color: '#b6473f',
                          }}
                        >
                          edited
                        </span>
                      )}
                    </label>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', minWidth: 0 }}>
                      <input
                        data-testid="external-rate-input"
                        type="number"
                        min="0"
                        step="0.000001"
                        value={exchangeRate ?? ''}
                        disabled={currency === 'THB'}
                        placeholder={api.mode === 'ems' && currency !== 'THB' && exchangeRate === null ? '0.000000' : undefined}
                        onChange={(e) => {
                          const raw = e.target.value
                          if (api.mode !== 'ems') {
                            // claude_prompt.txt, fix 1: "Nothing else in the
                            // file may write actualExchangeRate from a typed
                            // or derived value" -- this is the non-'ems'-mode
                            // twin of handleManualRateChange's own onChange
                            // branch below; it typed into the same field, so
                            // it must not touch actualExchangeRate either.
                            const next = raw === '' ? 0 : Number(raw) || 0
                            setExchangeRate(next)
                            return
                          }
                          handleManualRateChange(raw === '' ? null : Number(raw) || 0)
                        }}
                        style={{
                          ...numberInputStyle,
                          background: currency === 'THB' ? '#F1F5F9' : '#FFFFFF',
                          color: currency === 'THB' ? '#475569' : '#0F172A',
                          width: 'auto',
                          flex: '1 1 auto',
                          minWidth: 0,
                        }}
                      />
                      {api.mode === 'ems' && currency !== 'THB' && (
                        <button
                          data-testid="external-use-bank-rate"
                          type="button"
                          onClick={useBankRate}
                          disabled={rateLoading}
                          title="Refetch today's bank rate and drop any manual edit"
                          style={{
                            height: '44px',
                            padding: '0 12px',
                            fontSize: '12px',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                            border: '1px solid #CBD5E1',
                            borderRadius: '8px',
                            background: '#FFFFFF',
                            color: '#0F172A',
                            cursor: rateLoading ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {rateLoading ? 'Loading…' : 'Use bank rate'}
                        </button>
                      )}
                    </div>
                    {api.mode === 'ems' && currency !== 'THB' && rateSource === 'bank' && rateEntry && (
                      <div data-testid="external-rate-info" style={{ marginTop: '5px', fontSize: '12px', color: '#2563eb' }}>
                        Bank {Number(rateEntry.rateToTHB)} + {bufferPercent}% buffer = {exchangeRate ?? '—'} · rate of {rateEntry.effectiveDate}
                        {' · '}{RATE_TYPE_LABELS[rateEntry.rateType] ?? rateEntry.rateType} · {rateEntry.source}
                        {rateEntry.effectiveDate !== rateDate && (
                          <> — rate of {rateEntry.effectiveDate} used</>
                        )}
                      </div>
                    )}
                    {api.mode === 'ems' && currency !== 'THB' && rateSource === 'loaded' && initialGroup?.exchangeRateDate && (
                      <div data-testid="external-rate-loaded" style={{ marginTop: '5px', fontSize: '12px', color: '#64748B' }}>
                        Rate of {initialGroup.exchangeRateDate} · stored
                      </div>
                    )}
                    {api.mode === 'ems' && currency !== 'THB' && rateSource === 'loaded' && !initialGroup?.exchangeRateDate && (
                      <div data-testid="external-rate-loaded" style={{ marginTop: '5px', fontSize: '12px', color: '#64748B' }}>
                        Stored rate from when this was saved.
                      </div>
                    )}
                    {api.mode === 'ems' && currency !== 'THB' && rateNotFoundFor && (
                      <div data-testid="external-rate-not-found" style={{ marginTop: '5px', fontSize: '12px', color: '#b6473f' }}>
                        No rate for {rateNotFoundFor.currency} on {rateNotFoundFor.date}
                      </div>
                    )}
                    {api.mode === 'ems' && currency !== 'THB' && rateError && (
                      <div data-testid="external-rate-error" style={{ marginTop: '5px', fontSize: '12px', color: '#b6473f' }}>
                        Could not load exchange rates: {rateError}
                      </div>
                    )}
                    {currency !== 'THB' && rateSource !== 'bank' && !rateError && !rateNotFoundFor && (
                      <div
                        style={{
                          marginTop: '5px',
                          fontSize: '12px',
                          color: '#64748B',
                        }}
                      >
                        e.g. 1 {currency} = 35.5000 THB → enter 35.5000
                      </div>
                    )}
                  </div>
                  {api.mode === 'ems' && currency !== 'THB' ? (
                    <div style={fieldStyle}>
                      <label htmlFor="external-rate-date" style={labelStyle}>Rate date</label>
                      <input
                        id="external-rate-date"
                        data-testid="external-rate-date-input"
                        type="date"
                        value={rateDate}
                        onChange={(e) => handleDateChange(e.target.value)}
                        style={inputStyle}
                      />
                    </div>
                  ) : (
                    <div aria-hidden="true" />
                  )}
                  <div style={fieldStyle}>
                    <label htmlFor="currency-buffer" style={labelStyle}>
                      Buffer (%)
                    </label>
                    <input
                      id="currency-buffer"
                      data-testid="currency-buffer-input"
                      type="number"
                      min={0}
                      max={500}
                      step="any"
                      value={bufferPercent}
                      onChange={(e) => {
                        const value = e.target.value === '' ? 0 : Number(e.target.value)
                        handleBufferChange(value)
                      }}
                      style={numberInputStyle}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '16px', alignItems: 'start', marginTop: '20px', paddingTop: '20px', borderTop: '1px solid #F1F5F9' }}>
                  {/* Optional; shown on the quotation PDF as "Estimated Shipping Cost (Air Freight)" */}
                  <div style={fieldStyle}>
                    <label htmlFor="external-shipping-method" style={labelStyle}>Shipping Method</label>
                    <select
                      id="external-shipping-method"
                      value={shippingMethod}
                      onChange={(e) => setShippingMethod(e.target.value as ShippingMethod | '')}
                      style={{ ...selectStyle, color: shippingMethod ? '#0F172A' : '#64748B' }}
                    >
                      <option value="">— Not specified —</option>
                      {SHIPPING_METHOD_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={fieldStyle}>
                    <label style={labelStyle}>Shipping Cost Before VAT ({currency})</label>
                    <input
                      type="number"
                      min="0"
                      step="0.00000001"
                      value={shippingCostFc}
                      disabled={sourceType === 'local_purchase'}
                      onChange={(e) =>
                        setShippingCostFc(roundDecimal(Number(e.target.value) || 0, 6))
                      }
                      style={{
                        ...numberInputStyle,
                        background: sourceType === 'local_purchase' ? '#F1F5F9' : '#FFFFFF',
                        color: sourceType === 'local_purchase' ? '#475569' : '#0F172A',
                      }}
                    />
                    <div style={{ marginTop: '5px', fontSize: '12px', lineHeight: '16px', color: '#64748B', fontVariantNumeric: 'tabular-nums' }}>
                      Shipping Cost Before VAT (THB): ฿
                      {shippingCost.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                    <div style={{ marginTop: '3px', fontSize: '12px', lineHeight: '16px', color: '#64748B', fontVariantNumeric: 'tabular-nums' }}>
                      + VAT 7% = ฿
                      {shippingVat.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div style={fieldStyle}>
                    <label style={labelStyle}>Estimated Delivery</label>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr minmax(88px, 1.15fr)',
                        gap: '6px',
                      }}
                    >
                      {/* Minimum delivery */}
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={estimatedDeliveryValue === 0 ? '' : estimatedDeliveryValue}
                        onChange={(e) => {
                          const value = Number(e.target.value)
                          setEstimatedDeliveryValue(
                            Number.isInteger(value) && value > 0 ? value : 0
                          )
                        }}
                        placeholder="Min"
                        style={{ ...numberInputStyle, padding: '0 8px' }}
                      />

                      {/* Maximum delivery */}
                      <input
                        type="number"
                        min={estimatedDeliveryValue > 0 ? estimatedDeliveryValue : 1}
                        step="1"
                        value={estimatedDeliveryMaxValue === 0 ? '' : estimatedDeliveryMaxValue}
                        onChange={(e) => {
                          const value = Number(e.target.value)
                          setEstimatedDeliveryMaxValue(
                            Number.isInteger(value) && value > 0 ? value : 0
                          )
                        }}
                        placeholder="Max"
                        style={{ ...numberInputStyle, padding: '0 8px' }}
                      />

                      {/* Delivery unit */}
                      <select
                        value={estimatedDeliveryUnit}
                        onChange={(e) =>
                          setEstimatedDeliveryUnit(e.target.value as DeliveryUnit)
                        }
                        style={{ ...selectStyle, paddingRight: '30px', backgroundPosition: 'right 8px top 14px' }}
                      >
                        <option value="days">Days</option>
                        <option value="weeks">Weeks</option>
                        <option value="months">Months</option>
                        <option value="years">Years</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ paddingTop: '22px' }}>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '10px',
                        fontSize: '14px',
                        color: '#0F172A',
                        cursor: 'pointer',
                        minHeight: '44px',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={installationIncluded}
                        onChange={(e) =>
                          setInstallationIncluded(e.target.checked)
                        }
                        style={{
                          width: '18px',
                          height: '18px',
                          minWidth: '18px',
                          minHeight: '18px',
                          margin: 0,
                          accentColor: '#0284C7',
                        }}
                      />
                      Installation Included
                    </label>
                  </div>
                  {/*<div style={fieldStyle}>
                    <label style={labelStyle}>Total Import Duty / Tax (THB)</label>
                    <div style={readOnlyBoxStyle}>
                      ฿{calculatedImportTax.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                    <div style={{ marginTop: '5px', fontSize: '12px', lineHeight: '16px', color: '#64748B' }}>
                      Calculated from each part's Import Tax rate.
                    </div>
                  </div>*/}
                  {/*<div style={fieldStyle}>
                    <label style={labelStyle}>Warranty</label>
                    <input
                      type="text"
                      value={warranty}
                      onChange={(e) => setWarranty(e.target.value)}
                      placeholder="Warranty terms"
                      style={inputStyle}
                    />
                  </div>*/}
                </div>
              </div>
            </div>
            <div style={{ ...cardStyle, overflow: 'hidden' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '20px 24px 16px',
                }}
              >
                <div>
                  <div style={sectionHeadingStyle}>Parts</div>
                  <div style={sectionSubtextStyle}>
                    Add one or more parts from this source.
                    {showForeignCost && (
                      <>
                        {' '}
                        Unit cost is in <strong>{currency}</strong>, converted at
                        rate <strong>{exchangeRate ?? '(not set)'}</strong>.
                      </>
                    )}
                  </div>
                </div>
              </div>
              {/* <div
              style={{
                marginTop: 12,
                padding: '12px 14px',
                border: '1px solid #e5e7eb',
                borderRadius: 8,
                background: '#f9fafb',
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                <input
                  type="checkbox"
                  checked={containsStockItems}
                  onChange={(e) =>
                    handleContainsStockItemsChange(e.target.checked)
                  }
                />
                Contains stock items
              </label>
            </div> */}
            {parts.length === 0 ? (
              <div
                style={{
                  width: '100%',
                  minHeight: '112px',
                  border: '1px dashed #CBD5E1',
                  borderRadius: '10px',
                  background: '#F8FAFC',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'column',
                  gap: '10px',
                  margin: '0 24px 20px',
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ fontSize: '14px', color: '#64748B' }}>
                  No parts added yet.
                </div>
                <button
                  type="button"
                  onClick={addPart}
                  style={{
                    height: '44px',
                    padding: '0 16px',
                    fontSize: '14px',
                    fontWeight: 500,
                    border: '1px solid #BAE6FD',
                    borderRadius: '8px',
                    background: '#FFFFFF',
                    color: '#0369A1',
                    cursor: 'pointer',
                  }}
                >
                  + Add First Part
                </button>
              </div>
            ) : (
              <div
                style={{
                  width: '100%',
                  overflowX: 'auto',
                  borderTop: '1px solid #E2E8F0',
                }}
              >
                <div style={{ minWidth: `${partsTableMinWidth}px`, fontSize: '14px', fontVariantNumeric: 'tabular-nums' }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: partsGridColumns,
                      minHeight: '40px',
                      borderBottom: '1px solid #E2E8F0',
                      background: '#F8FAFC',
                    }}
                  >
                    {partsHeaders.map((header, idx) => (
                      <div
                        key={`${header}-${idx}`}
                        style={headerCellStyleFor(header, idx === partsHeaders.length - 1)}
                      >
                        {header === 'Import Tax % / Amount' ? (
                          <span>
                            Import Tax %
                            <br />
                            Amount
                          </span>
                        ) : (
                          header
                        )}
                      </div>
                    ))}
                  </div>
                  {parts.map((part) => {
                    const partErrors = errorsByPart.get(part.id) ?? []
                    const weightError = partErrors.find(
                      (e) => e.field === 'unitWeight'
                    )
                    const stockQtyError = partErrors.find(
                      (e) => e.field === 'stockQty'
                    )
                    const unitMissing = !part.unit
                    const excludedFromQuotation =
                      part.hasStockPortion &&
                      part.stockQty >= part.qty &&
                      part.qty > 0
                    const quotationQtyValue = part.hasStockPortion
                      ? part.qty - part.stockQty
                      : part.qty
                    const lineTotal = centsToMoney(
                      moneyToCents(part.unitPrice) * quotationQtyValue
                    )
                    const importTaxPercent = part.importTaxPercent ?? 0
                    const importTaxAmount = roundDecimal(lineTotal * importTaxPercent / 100, 3)
                    const costTHB =
                      part.unitCostTHB ??
                      toTHB(part.unitCost, exchangeRate ?? 0)
                    const showWeightError =
                      weightError &&
                      (submitAttempted ||
                        touchedFields.has(`${part.id}:unitWeight`))
                    const showStockQtyError =
                      stockQtyError &&
                      (submitAttempted ||
                        touchedFields.has(`${part.id}:stockQty`))
                    const showUnitError =
                      unitMissing &&
                      (submitAttempted ||
                        touchedFields.has(`${part.id}:unit`))
                    return (
                      <div
                        key={part.id}
                        id={`external-part-row-${part.id}`}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: partsGridColumns,
                          minHeight: '48px',
                          borderBottom: '1px solid #F1F5F9',
                          boxSizing: 'border-box',
                          background:
                            pendingFocusPartId === part.id
                              ? '#fff7e0'
                              : '#fff',
                        }}
                      >
                        <div style={bodyCellStyleFor(true, false)}>
                          <input
                            id={`external-part-name-${part.id}`}
                            type="text"
                            value={part.partName}
                            onChange={(e) =>
                              updatePart(part.id, {
                                partName: e.target.value,
                              })
                            }
                            placeholder="Part name"
                            style={cellInputStyle}
                          />
                        </div>
                        <div style={bodyCellStyleFor(false, false)}>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={part.qty}
                            onChange={(e) =>
                              updatePart(part.id, {
                                qty: Math.max(
                                  1,
                                  Number(e.target.value) || 1
                                ),
                              })
                            }
                            style={cellNumberStyle}
                          />
                        </div>
                        <div style={bodyCellStyleFor(false, false)}>
                          <select
                            value={part.unit}
                            onChange={(e) =>
                              updatePart(part.id, {
                                unit: e.target.value,
                              })
                            }
                            onBlur={() =>
                              markTouched(part.id, 'unit')
                            }
                            disabled={unitsLoading}
                            style={{
                              ...cellSelectStyle,
                              color: unitMissing ? '#64748B' : '#0F172A',
                              borderColor: showUnitError
                                ? '#d32f2f'
                                : '#CBD5E1',
                            }}
                          >
                            <option value="">
                              {unitsLoading
                                ? 'Loading...'
                                : units.length === 0
                                  ? 'No units'
                                  : 'Select unit'}
                            </option>
                            {units.map((unit) => (
                              <option
                                key={unit.id}
                                value={unit.abbreviation}
                              >
                                {unit.abbreviation}
                              </option>
                            ))}
                          </select>
                          {showUnitError && (
                            <div
                              style={{
                                marginTop: '3px',
                                fontSize: '10px',
                                color: '#d32f2f',
                              }}
                            >
                              Required
                            </div>
                          )}
                        </div>
                        <div style={bodyCellStyleFor(false, false)}>
                          <input
                            type="number"
                            min="0"
                            step="0.0001"
                            value={part.unitCost}
                            onChange={(e) =>
                              updatePart(part.id, {
                                unitCost: roundDecimal(
                                  Number(e.target.value) || 0,
                                  6
                                ),
                              })
                            }
                            placeholder={
                              showForeignCost ? currency : '0.0000'
                            }
                            style={cellNumberStyle}
                          />
                        </div>
                        {showForeignCost && (
                          <div style={bodyCellStyleFor(false, false)}>
                            <div style={cellValueStyle}>
                              ฿
                              {costTHB.toLocaleString('en-US', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </div>
                          </div>
                        )}
                        <div style={bodyCellStyleFor(false, false)}>
                          <MarkupInput
                            value={part.markupPercent}
                            onChange={(next) =>
                              updatePart(part.id, {
                                markupPercent: roundDecimal(next, 0),
                              })
                            }
                            style={{
                              ...cellNumberStyle,
                              paddingRight: '26px',
                              backgroundImage: chevronBg,
                              backgroundRepeat: 'no-repeat',
                              backgroundPosition: 'right 6px center',
                              backgroundSize: '14px 14px',
                            }}
                          />
                        </div>
                        <div style={bodyCellStyleFor(false, false)}>
                          <div style={cellValueStyle}>
                            ฿
                            {part.unitPrice.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </div>
                        </div>
                        <div style={bodyCellStyleFor(false, false)}>
                          <div style={{ ...cellValueStyle, color: '#0F172A', fontWeight: 600 }}>
                            ฿
                            {lineTotal.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </div>
                        </div>
                        <div style={bodyCellStyleFor(false, false)}>
                          <select
                            value={importTaxPercent}
                            disabled={sourceType !== 'import'}
                            onChange={(e) => updatePart(part.id, { importTaxPercent: Number(e.target.value) })}
                            style={{ ...cellSelectStyle, fontSize: '13px' }}
                          >
                            {IMPORT_TAX_OPTIONS.map((rate) => (
                              <option key={rate} value={rate}>{rate}%</option>
                            ))}
                          </select>
                          <div style={{ marginTop: '4px', fontSize: '11px', color: '#64748B', textAlign: 'right' }}>
                            ฿{importTaxAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>

                        {containsStockItems && (
                          <>
                            <div style={{ padding: '0 6px' }}>
                              <input
                                type="number"
                                min="0"
                                step="0.0001"
                                value={
                                  part.unitWeight === 0
                                    ? ''
                                    : part.unitWeight
                                }
                                placeholder="0.0000"
                                onBlur={() =>
                                  markTouched(
                                    part.id,
                                    'unitWeight'
                                  )
                                }
                                onChange={(e) =>
                                  updatePart(part.id, {
                                    unitWeight: roundDecimal(
                                      Number(e.target.value) || 0,
                                      6
                                    ),
                                  })
                                }
                                style={{
                                  ...cellNumberStyle,
                                  borderColor: showWeightError
                                    ? '#d32f2f'
                                    : '#ccc',
                                }}
                              />
                              {showWeightError && (
                                <div
                                  style={{
                                    marginTop: '3px',
                                    fontSize: '10px',
                                    color: '#d32f2f',
                                  }}
                                >
                                  Required, &gt; 0
                                </div>
                              )}
                            </div>
                            <div
                              style={{
                                padding: '0 6px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '4px',
                                minWidth: 0,
                              }}
                            >
                              <label
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '11px',
                                  color: '#555',
                                  cursor: 'pointer',
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={part.hasStockPortion}
                                  onChange={(e) =>
                                    toggleHasStockPortion(
                                      part.id,
                                      e.target.checked
                                    )
                                  }
                                />
                                Keep for inventory
                              </label>
                              {part.hasStockPortion && (
                                <>
                                  <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    max={part.qty}
                                    placeholder="Qty"
                                    value={
                                      part.stockQty === 0
                                        ? ''
                                        : part.stockQty
                                    }
                                    onBlur={() =>
                                      markTouched(
                                        part.id,
                                        'stockQty'
                                      )
                                    }
                                    onChange={(e) =>
                                      updatePart(part.id, {
                                        stockQty:
                                          Number(e.target.value) || 0,
                                      })
                                    }
                                    style={{
                                      ...cellNumberStyle,
                                      height: '30px',
                                      minHeight: '30px',
                                      borderColor:
                                        showStockQtyError
                                          ? '#d32f2f'
                                          : '#ccc',
                                    }}
                                  />
                                  {showStockQtyError && (
                                    <div
                                      style={{
                                        fontSize: '10px',
                                        color: '#d32f2f',
                                      }}
                                    >
                                      0 &lt; Qty ≤ {part.qty}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                            <div
                              style={{
                                padding: '0 6px',
                                fontSize: '12px',
                              }}
                            >
                              {excludedFromQuotation ? (
                                <span style={{ color: '#d32f2f' }}>
                                  0 (to stock)
                                </span>
                              ) : (
                                <span>{quotationQtyValue}</span>
                              )}
                            </div>
                          </>
                        )}
                        <div style={{ ...bodyCellStyleFor(false, true), display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={() => removePart(part.id)}
                            title="Remove part"
                            aria-label="Remove part"
                            onMouseEnter={(e) => { e.currentTarget.style.background = '#FEF2F2' }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
                            style={{
                              width: '32px',
                              height: '32px',
                              minWidth: '32px',
                              minHeight: '32px',
                              marginTop: '2px',
                              padding: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              border: 0,
                              borderRadius: '6px',
                              background: 'transparent',
                              cursor: 'pointer',
                            }}
                          >
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#B91C1C" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                              <path d="M4 4l8 8M12 4l-8 8" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    )
                  })}
                  <div
                    style={{
                      padding: '16px 24px 20px',
                      borderTop: '1px solid #F1F5F9',
                      display: 'flex',
                    }}
                  >
                    <button
                      type="button"
                      onClick={addPart}
                      style={{
                        height: '44px',
                        padding: '0 16px',
                        fontSize: '14px',
                        fontWeight: 500,
                        border: '1px solid #BAE6FD',
                        borderRadius: '8px',
                        background: '#FFFFFF',
                        color: '#0369A1',
                        cursor: 'pointer',
                      }}
                    >
                      + Add Part
                    </button>
                  </div>
                </div>
              </div>
            )}
            </div>

            {parts.length > 0 && (
              <div style={cardStyle}>
                <div style={{ padding: '20px 24px 0' }}>
                  <div style={sectionHeadingStyle}>Summary</div>
                  <div style={sectionSubtextStyle}>Amounts that go on the quotation</div>
                </div>

                <div style={{ padding: '16px 24px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Quotation amounts (sums to the total) beside the shipping calculation that feeds one of them */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
                    gap: '16px',
                    alignItems: 'start',
                  }}
                >
                  <div
                    style={{
                      padding: '16px 20px',
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      background: '#FFFFFF',
                      fontSize: '14px',
                      lineHeight: '20px',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <div style={{ fontSize: '13px', lineHeight: '18px', fontWeight: 600, color: '#0F172A', marginBottom: '6px' }}>
                      Quotation amounts
                    </div>

                    {[
                      ['Parts', partsSubtotal],
                      ['Customer shipping', onQuotationShipping],
                      ['Import tax', calculatedImportTax],
                    ].map(([label, amount]) => (
                      <div
                        key={String(label)}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'baseline',
                          gap: '12px',
                          padding: '7px 0',
                        }}
                      >
                        <span style={{ color: '#475569' }}>{label}</span>
                        <span style={{ color: '#0F172A', fontWeight: 500 }}>
                          ฿ {Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    ))}

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                        gap: '12px',
                        marginTop: '8px',
                        paddingTop: '14px',
                        borderTop: '1px solid #CBD5E1',
                      }}
                    >
                      <span style={{ color: '#0F172A', fontWeight: 600 }}>Total</span>
                      <span
                        style={{
                          fontSize: '24px',
                          lineHeight: '32px',
                          fontWeight: 700,
                          color: '#0369A1',
                          letterSpacing: '-0.01em',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        ฿ {groupTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  {/* Shipping calculation details */}
                  <div
                    style={{
                      padding: '16px 20px',
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      background: '#F8FAFC',
                      fontSize: '13px',
                      lineHeight: '20px',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <div style={{ fontSize: '13px', lineHeight: '18px', fontWeight: 600, color: '#0F172A', marginBottom: '6px' }}>
                      Shipping Breakdown
                    </div>

                    {[
                      [
                        `Shipping Cost (${currency})`,
                        `${currency} ${Number(shippingCostFc).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                      ],
                      [
                        `Exchange Rate`,
                        currency === 'THB' ? '1.0000' : Number(exchangeRate ?? 0).toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }),
                      ],
                      [
                        'Shipping Cost (THB)',
                        `฿ ${Number(shippingBreakdown.shippingThb).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                      ],
                      [
                        `Shipping VAT (${(VAT_RATE * 100).toFixed(0)}%)`,
                        `฿ ${(shippingBreakdown.shippingThb * VAT_RATE).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                      ],
                      [
                        'Trans Fee',
                        `฿ ${Number(shippingBreakdown.transferFeeApplied ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                      ],
                      [
                        'Rounding Adjustment',
                        `฿ ${Number(shippingRoundingAdjustment).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                      ],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '12px',
                          padding: '5px 0',
                        }}
                      >
                        <span style={{ color: '#64748B' }}>{label}</span>
                        <span style={{ color: '#334155', textAlign: 'right' }}>
                          {value}
                        </span>
                      </div>
                    ))}

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        justifyContent: 'space-between',
                        gap: '12px',
                        marginTop: '8px',
                        paddingTop: '12px',
                        borderTop: '1px solid #E2E8F0',
                      }}
                    >
                      <span style={{ color: '#0F172A', fontWeight: 600 }}>Customer Shipping Total</span>
                      <span style={{ color: '#0F172A', fontSize: '15px', fontWeight: 600 }}>
                        ฿ {Number(onQuotationShipping).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>

                {containsStockItems && (
                  <div
                    style={{
                      paddingTop: '10px',
                      borderTop: '1px solid #f1f5f9',
                      fontSize: '12px',
                      color: '#6b7280',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '8px 16px',
                    }}
                  >
                    <span>
                      Box weight <strong style={{ color: '#374151' }}>{boxWeight.toFixed(2)} kg</strong>
                    </span>
                    <span>
                      Stock <strong style={{ color: '#374151' }}>{stockWeight.toFixed(2)} kg</strong>{' '}
                      ({(shippingAllocation.ratio * 100).toFixed(1)}%)
                    </span>
                    <span style={{ color: '#9ca3af' }}>
                      Internal split only — not shown to customer
                    </span>
                  </div>
                )}
                </div>
              </div>
            )}

          </div>
          <div
            style={{
              padding: '16px 24px',
              borderTop: '1px solid #E2E8F0',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px 16px',
              background: '#FFFFFF',
              flexShrink: 0,
            }}
          >
            <div style={{ fontSize: '13px', lineHeight: '20px', color: '#B45309' }}>
              {missingSummary}
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  height: '44px',
                  padding: '0 16px',
                  fontSize: '14px',
                  fontWeight: 500,
                  border: '1px solid #CBD5E1',
                  borderRadius: '8px',
                  background: '#FFFFFF',
                  color: '#0F172A',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                style={{
                  height: '44px',
                  padding: '0 16px',
                  border: canSubmit ? 'none' : '1px solid #7FB4D6',
                  borderRadius: '8px',
                  background: canSubmit ? '#0369A1' : '#7FB4D6',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  fontSize: '14px',
                  cursor: canSubmit ? 'pointer' : 'not-allowed',
                }}
                onMouseEnter={(e) => {
                  if (canSubmit) e.currentTarget.style.background = '#075985'
                }}
                onMouseLeave={(e) => {
                  if (canSubmit) e.currentTarget.style.background = '#0369A1'
                }}
              >
                {initialGroup ? 'Save Changes' : 'Add External Source'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}