import { describe, expect, it } from 'vitest'
import { CTL_ITEM_DEFS } from './quotationPdfConfig'
// Vite's `?raw` import (typed by the project's own `vite/client` types --
// no Node `fs`/`url` APIs, which this frontend's tsconfig does not expose)
// -- reads App.tsx's own source text, not a module import of it.
import appSource from '../App.tsx?raw'

// claude_prompt.txt ("Standardize user-visible spelling to US English:
// 'Labour' -> 'Labor'"): a focused regression test pinning the CTL Labor
// row's label to the US spelling -- this is the one label text that is
// both shown on screen (App.tsx's CTL section, via `def.label`) and drawn
// on the Quotation PDF (via each CTL item's own `label`), and that gets
// copied verbatim into a saved quotation's `ctl_items` on save.
describe('CTL_ITEM_DEFS labor row label', () => {
  it('uses the US spelling "Labor Cost Estimation", not "Labour Cost Estimation"', () => {
    const labourRow = CTL_ITEM_DEFS.find((def) => def.key === 'labour')
    expect(labourRow).toBeDefined()
    expect(labourRow?.label).toBe('Labor Cost Estimation')
  })

  it('has no remaining "Labour" spelling in any CTL row label', () => {
    for (const def of CTL_ITEM_DEFS) {
      expect(def.label.toLowerCase()).not.toContain('labour')
    }
  })
})

// The "At least one Part or Labour is required" validation message lives
// as a plain string literal inline in App.tsx (not an exported constant --
// extracting one would be a structural change beyond spelling, which this
// task's own rules say to avoid). App.tsx itself has no existing test file
// and no exported hook for this message, so this checks the literal source
// text directly: a deliberate, non-refactoring way to pin the spelling of
// both the validationErrors.push(...) call and its matching
// errorSummaryFieldRefs lookup key (the two must stay identical to each
// other for the error-summary "click to focus" behavior to keep working).
describe('App.tsx "Part or Labor is required" validation message spelling', () => {
  it('uses the US spelling in the pushed validation error', () => {
    expect(appSource).toContain("errors.push('At least one Part or Labor is required')")
  })

  it('uses the identical US-spelled string as the errorSummaryFieldRefs lookup key', () => {
    expect(appSource).toContain("'At least one Part or Labor is required': addItemsButtonRef,")
  })

  it('has no remaining "Labour" spelling in this message anywhere in App.tsx', () => {
    expect(appSource).not.toContain('At least one Part or Labour is required')
  })
})
