type QuotationJobNameParts = {
  vesselName?: string | null
  projectName?: string | null
  customerName?: string | null
}

export function getQuotationJobName({
  vesselName,
  projectName,
  customerName,
}: QuotationJobNameParts): string {
  for (const value of [vesselName, projectName, customerName]) {
    const trimmed = value?.trim()
    if (trimmed) return trimmed
  }
  return ''
}
