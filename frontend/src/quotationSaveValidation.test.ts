import { describe, expect, it } from 'vitest'
import { hasPartOrLabour } from './quotationSaveValidation'

describe('quotation save Part or Labour requirement', () => {
  it('accepts Parts only', () => {
    expect(hasPartOrLabour({ items: [{}], externalGroups: [], ctlItems: [] })).toBe(true)
  })

  it('accepts a Supplier Group part with positive quantity', () => {
    expect(hasPartOrLabour({
      items: [],
      externalGroups: [{ parts: [{ qty: 1 }] }],
      ctlItems: [],
    })).toBe(true)
  })

  it('accepts Labour only when CTL Labour is included and has a positive Base Price', () => {
    expect(hasPartOrLabour({
      items: [],
      externalGroups: [],
      ctlItems: [{ key: 'labour', included: true, price: 10 }],
    })).toBe(true)
  })

  it('accepts Parts and Labour together', () => {
    expect(hasPartOrLabour({
      items: [{}],
      externalGroups: [],
      ctlItems: [{ key: 'labour', included: true, price: 10 }],
    })).toBe(true)
  })

  it('rejects neither Parts nor priced CTL Labour', () => {
    expect(hasPartOrLabour({ items: [], externalGroups: [], ctlItems: [] })).toBe(false)
  })

  it('does not count Installation Included on its own', () => {
    expect(hasPartOrLabour({
      items: [],
      externalGroups: [{ installationIncluded: true, parts: [] }],
      ctlItems: [],
    })).toBe(false)
  })

  it('accepts a non-Labour CTL cost row when included and positively priced', () => {
    expect(hasPartOrLabour({
      items: [],
      externalGroups: [],
      ctlItems: [{ key: 'gasoline', included: true, price: 10 }],
    })).toBe(true)
  })

  it('rejects an included CTL row with zero Base Price', () => {
    expect(hasPartOrLabour({
      items: [],
      externalGroups: [],
      ctlItems: [{ key: 'gasoline', included: true, price: 0 }],
    })).toBe(false)
  })

  it('rejects an unticked CTL row even when it has a positive Base Price', () => {
    expect(hasPartOrLabour({
      items: [],
      externalGroups: [],
      ctlItems: [{ key: 'gasoline', included: false, price: 10 }],
    })).toBe(false)
  })

  it('does not count a key that is not a Costs to include row', () => {
    expect(hasPartOrLabour({
      items: [],
      externalGroups: [],
      ctlItems: [{ key: 'unknown', included: true, price: 10 }],
    })).toBe(false)
  })

  it('does not count a Supplier Group with only zero-quantity parts', () => {
    expect(hasPartOrLabour({
      items: [],
      externalGroups: [{ parts: [{ qty: 0 }] }],
      ctlItems: [],
    })).toBe(false)
  })
})
