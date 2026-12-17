// src/utils/money.ts

/**
 * ปัดเงินให้เหลือ 2 ตำแหน่งทศนิยม (แบบมาตรฐาน)
 */
export const roundMoney = (value: number): number =>
    Math.round((Number(value) + Number.EPSILON) * 100) / 100

/**
 * ปัดขึ้น 2 ตำแหน่งทศนิยม
 */
export const ceilMoney = (value: number): number =>
    Math.ceil((Number(value) - Number.EPSILON) * 100) / 100

// claude_prompt.txt ("CHANGE 2: Thousands separators"): the single shared
// helper the task asks for when the Cost & Profit PDF's own local money
// formatter can't be reused (it isn't exported, and that file is
// explicitly out of this round's scope -- "Do not change the Cost &
// Profit PDF"). Used by generateQuotationPDF.ts and the quotation web
// pages (App.tsx, QuotationView.tsx) for every money/quantity figure
// that was printed with no thousands separator at all.
export const formatMoneyDisplay = (value: number): string =>
    value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Adds thousands separators to the integer part of a number's own
// String() representation, leaving the fractional part -- however many
// digits it has, if any -- exactly as String(value) already produces it.
// For quantity-shaped numbers: unlike money, a quantity has no fixed
// decimal count to normalize to, so this preserves "each number's
// current number of decimals" exactly rather than imposing one.
export const formatQtyDisplay = (value: number): string => {
    const raw = String(value)
    const negative = raw.startsWith('-')
    const unsigned = negative ? raw.slice(1) : raw
    const [integerPart, fractionPart] = unsigned.split('.')
    const groupedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    return (negative ? '-' : '') + groupedInteger + (fractionPart !== undefined ? `.${fractionPart}` : '')
}