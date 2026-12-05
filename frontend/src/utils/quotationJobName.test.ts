import { describe, expect, it } from 'vitest'
import { getQuotationJobName } from './quotationJobName'

describe('getQuotationJobName', () => {
  it('uses the vessel name when present', () => {
    expect(getQuotationJobName({
      vesselName: 'M/Y Vessel',
      projectName: 'Project',
      customerName: 'Customer',
    })).toBe('M/Y Vessel')
  })

  it('uses the project name when vessel is empty', () => {
    expect(getQuotationJobName({
      vesselName: '',
      projectName: 'Project',
      customerName: 'Customer',
    })).toBe('Project')
  })

  it('uses the customer name when vessel and project are empty', () => {
    expect(getQuotationJobName({
      vesselName: null,
      projectName: '',
      customerName: 'Customer',
    })).toBe('Customer')
  })

  it('returns an empty string when all names are empty', () => {
    expect(getQuotationJobName({})).toBe('')
  })

  it('treats whitespace-only names as empty', () => {
    expect(getQuotationJobName({
      vesselName: '  \t',
      projectName: ' \n ',
      customerName: 'Customer',
    })).toBe('Customer')
  })

  it('trims surrounding whitespace from the selected name', () => {
    expect(getQuotationJobName({
      vesselName: '  M/Y Vessel  ',
      projectName: 'Project',
      customerName: 'Customer',
    })).toBe('M/Y Vessel')
  })
})
