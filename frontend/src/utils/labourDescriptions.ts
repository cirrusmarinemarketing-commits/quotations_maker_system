export function changeLabourDays<T extends { days: number }>(row: T, days: number): T {
  return { ...row, days: Math.max(0, Math.floor(Number(days) || 0)) }
}

export function addLabourDescription(descriptions: string[]): string[] {
  return [...descriptions, '']
}

export function removeLabourDescription(descriptions: string[], index: number): string[] {
  return descriptions.filter((_, currentIndex) => currentIndex !== index)
}

export function setLabourDescription(
  descriptions: string[],
  index: number,
  description: string
): string[] {
  return descriptions.map((current, currentIndex) => currentIndex === index ? description : current)
}

export function restoreLabourDescriptions(value: unknown): string[] {
  return Array.isArray(value) ? value as string[] : ['']
}

export function formatLabourNote(
  days: number,
  technicianCount: number,
  descriptions: string[]
): string {
  return [
    `${days} Day(s) / ${technicianCount} Technician(s)`,
    ...descriptions.filter((description) => description.trim()),
  ].join('\n')
}
