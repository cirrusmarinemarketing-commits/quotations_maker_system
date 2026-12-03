type SaveableExternalGroup = {
  parts?: readonly { qty?: number | null }[]
  installationIncluded?: boolean
}

type SaveableCtlItem = {
  key?: string
  included?: boolean
  price?: number | null
}

type QuotationSaveValidationInput = {
  items: readonly unknown[]
  externalGroups: readonly SaveableExternalGroup[]
  ctlItems: readonly SaveableCtlItem[]
}

const CTL_COST_ROW_KEYS = new Set(['consumable', 'traveling', 'gasoline', 'labour'])

export function hasPartOrLabour({
  items,
  externalGroups,
  ctlItems,
}: QuotationSaveValidationInput): boolean {
  const hasPart =
    items.length > 0 ||
    externalGroups.some((group) =>
      (group.parts ?? []).some((part) => (part.qty ?? 0) > 0)
    )

  const hasIncludedCost = ctlItems.some(
    (item) =>
      item.key !== undefined &&
      CTL_COST_ROW_KEYS.has(item.key) &&
      item.included === true &&
      (item.price ?? 0) > 0
  )

  return hasPart || hasIncludedCost
}
