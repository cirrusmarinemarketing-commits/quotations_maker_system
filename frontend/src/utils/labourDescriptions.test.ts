import { describe, expect, it } from 'vitest'
import {
  addLabourDescription,
  changeLabourDays,
  formatLabourNote,
  removeLabourDescription,
  restoreLabourDescriptions,
  setLabourDescription,
} from './labourDescriptions'

describe('Labour description lines', () => {
  it('keeps the list unchanged when the number of days changes', () => {
    const labour = { days: 3, dayDescriptions: ['First', '', 'Third'] }
    expect(changeLabourDays(labour, 2)).toEqual({ days: 2, dayDescriptions: ['First', '', 'Third'] })
    expect(changeLabourDays(labour, 0)).toEqual({ days: 0, dayDescriptions: ['First', '', 'Third'] })
  })

  it('adds, edits, and removes lines without changing the order of the rest', () => {
    const added = addLabourDescription(['First', 'Third'])
    expect(added).toEqual(['First', 'Third', ''])
    expect(setLabourDescription(added, 1, 'Second')).toEqual(['First', 'Second', ''])
    expect(removeLabourDescription(['First', 'Middle', 'Last'], 1)).toEqual(['First', 'Last'])
  })

  it('allows removing the only line', () => {
    expect(removeLabourDescription(['Only'], 0)).toEqual([])
  })

  it('restores saved arrays unchanged, including empty and old day-based arrays', () => {
    const oldSaved = ['First day', '', 'Third day']
    expect(restoreLabourDescriptions(oldSaved)).toEqual(oldSaved)
    expect(restoreLabourDescriptions([])).toEqual([])
  })

  it('round-trips shorter, longer, and empty lists independently of days', () => {
    const savedLists = [['One line'], ['One', 'Two', 'Three'], []]
    const dayCounts = [2, 1, 4]
    savedLists.forEach((lines, index) => {
      const serialized = JSON.stringify({ days: dayCounts[index], dayDescriptions: lines })
      const loaded = JSON.parse(serialized) as { dayDescriptions: unknown }
      expect(restoreLabourDescriptions(loaded.dayDescriptions)).toEqual(lines)
    })
  })

  it('prints the unchanged summary then non-empty lines without day prefixes', () => {
    expect(formatLabourNote(3, 2, ['First', '', '  ', 'Third'])).toBe(
      '3 Day(s) / 2 Technician(s)\nFirst\nThird'
    )
  })
})
