import { describe, expect, it } from 'vitest'
import { formatCode, formatValue, serialToUtc } from './numberFormat'

const en = (value: number, code: string) => formatValue(value, code, 'en-GB').text
const ro = (value: number, code: string) => formatValue(value, code, 'ro-RO').text

describe('numbers', () => {
  it('writes marks the way the language does', () => {
    expect(en(1234.5, '#,##0.00')).toBe('1,234.50')
    expect(ro(1234.5, '#,##0.00')).toBe('1.234,50')
    expect(en(8.5, 'General')).toBe('8.5')
    expect(ro(8.5, 'General')).toBe('8,5')
  })

  it('keeps the decimals and zeros the code asks for', () => {
    expect(en(3, '0.00')).toBe('3.00')
    expect(en(3.14159, '0.0#')).toBe('3.14')
    expect(en(7, '000')).toBe('007')
    expect(en(1234567, '#,##0,')).toBe('1,235')
    expect(en(1234567, '0.0,," M"')).toBe('1.2 M')
  })

  it('writes percentages and scientific numbers', () => {
    expect(en(0.875, '0%')).toBe('88%')
    expect(ro(0.875, '0.0%')).toBe('87,5%')
    expect(en(12345, '0.00E+00')).toBe('1.23E+04')
    expect(en(0.00012, '0.00E+00')).toBe('1.20E-04')
    expect(ro(12345, '0.0E-0')).toBe('1,2E4')
  })

  it('keeps units and currency around the number', () => {
    expect(en(12.5, '0.0" V"')).toBe('12.5 V')
    expect(ro(1500, '#,##0\\ "lei"')).toBe('1.500 lei')
    expect(en(20, '[$€-407]0')).toBe('€20')
  })

  it('shows negatives as the code says', () => {
    expect(en(-5, '0')).toBe('-5')
    expect(en(-5, '#,##0;(#,##0)')).toBe('(5)')
    expect(formatValue(-5, '0;[Red]0', 'en-GB')).toMatchObject({ text: '5', color: '#ff5449' })
    expect(en(0, '0;-0;"none"')).toBe('none')
  })

  it('falls back to the plain number for what it does not know', () => {
    expect(en(0.5, '# ?/?')).toBe('0.5')
    expect(en(4, '@')).toBe('4')
  })
})

describe('dates and times', () => {
  it('counts days as Excel does, its 29 February 1900 included', () => {
    expect(new Date(serialToUtc(1, false)).toISOString()).toBe('1900-01-01T00:00:00.000Z')
    expect(new Date(serialToUtc(61, false)).toISOString()).toBe('1900-03-01T00:00:00.000Z')
    expect(new Date(serialToUtc(46371, false)).toISOString()).toBe('2026-12-15T00:00:00.000Z')
    expect(serialToUtc(46371 - 1462, true)).toBe(serialToUtc(46371, false))
  })

  it('writes them in the student’s language, whatever the code’s order', () => {
    expect(en(46371, 'm/d/yyyy')).toBe('15 Dec 2026')
    expect(ro(46371, 'm/d/yyyy')).toBe('15 dec. 2026')
    expect(en(46371.75, 'h:mm')).toBe('18:00')
    expect(en(46371.75, 'h:mm AM/PM')).toBe('18:00')
  })

  it('shows elapsed hours past a day', () => {
    expect(en(1.5, '[h]:mm')).toBe('36:00')
  })
})

describe('format codes by id', () => {
  it('prefers the file’s own, then Excel’s', () => {
    expect(formatCode(164, new Map([[164, '0.0']]))).toBe('0.0')
    expect(formatCode(10, new Map())).toBe('0.00%')
    expect(formatCode(999, new Map())).toBe('General')
  })
})
