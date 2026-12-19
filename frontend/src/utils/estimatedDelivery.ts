import type { ExternalGroup, DeliveryUnit } from './externalPartsAllocation'

const DAYS_PER_UNIT: Record<DeliveryUnit, number> = {
    days: 1,
    weeks: 7,
    months: 30,
    years: 365,
}

// Same wording as the External Parts dropdown (singular, plural)
const UNIT_LABELS: Record<DeliveryUnit, [string, string]> = {
    days: ['Day', 'Days'],
    weeks: ['Week', 'Weeks'],
    months: ['Month', 'Months'],
    years: ['Year', 'Years'],
}

export type EstimatedDeliveryResult = {
    minDays: number
    maxDays: number
    text: string
}

export function parseEstimatedDelivery(value: string): {
    amount: number
    maxAmount: number
    unit: DeliveryUnit
} | null {
    // Accepts "2 weeks" and the form's range format "2-4 weeks"
    const match = value.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?\s+(days?|weeks?|months?|years?)$/i)

    if (!match) return null

    const amount = Number(match[1])
    const maxAmount = match[2] ? Number(match[2]) : amount
    const rawUnit = match[3].toLowerCase()

    const unitMap: Record<string, DeliveryUnit> = {
        day: 'days',
        days: 'days',
        week: 'weeks',
        weeks: 'weeks',
        month: 'months',
        months: 'months',
        year: 'years',
        years: 'years',
    }

    const unit = unitMap[rawUnit]

    if (!unit || amount <= 0 || maxAmount < amount) return null

    return { amount, maxAmount, unit }
}

export function convertDeliveryToDays(value: string): number | null {
    const parsed = parseEstimatedDelivery(value)

    if (!parsed) return null

    return parsed.amount * DAYS_PER_UNIT[parsed.unit]
}

const formatUnit = (amount: number, unit: DeliveryUnit) =>
    UNIT_LABELS[unit][amount === 1 ? 0 : 1]

export function calculateEstimatedDelivery(
    groups: ExternalGroup[]
): EstimatedDeliveryResult | null {
    const parsed = groups
        .map((group) => parseEstimatedDelivery(group.estimatedDelivery))
        .filter((value): value is NonNullable<typeof value> => value !== null)

    if (parsed.length === 0) return null

    // Lowest min and highest max across groups, compared in days, shown in the entered unit
    let low = { amount: parsed[0].amount, unit: parsed[0].unit, days: parsed[0].amount * DAYS_PER_UNIT[parsed[0].unit] }
    let high = { amount: parsed[0].maxAmount, unit: parsed[0].unit, days: parsed[0].maxAmount * DAYS_PER_UNIT[parsed[0].unit] }

    for (const value of parsed) {
        const minDays = value.amount * DAYS_PER_UNIT[value.unit]
        const maxDays = value.maxAmount * DAYS_PER_UNIT[value.unit]

        if (minDays < low.days) low = { amount: value.amount, unit: value.unit, days: minDays }
        if (maxDays > high.days) high = { amount: value.maxAmount, unit: value.unit, days: maxDays }
    }

    let text: string

    if (low.unit === high.unit) {
        text = low.amount === high.amount
            ? `${high.amount} ${formatUnit(high.amount, high.unit)}`
            : `${low.amount} - ${high.amount} ${formatUnit(high.amount, high.unit)}`
    } else {
        text = `${low.amount} ${formatUnit(low.amount, low.unit)} - ${high.amount} ${formatUnit(high.amount, high.unit)}`
    }

    return { minDays: low.days, maxDays: high.days, text }
}