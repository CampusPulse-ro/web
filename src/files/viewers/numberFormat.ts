/**
 * A spreadsheet number's text by its cell's number format (Excel's format codes, which XLSX and XLS
 * share), in the student's language: grouping and decimal marks from the locale, the decimals,
 * thousands separator, percent sign, currency and literal text from the code, negative numbers in
 * brackets or red where it says so. Dates and times show in the student's locale (not in the code's
 * own order: "15 Dec 2026", "15 dec. 2026"), as the sheet view's dates should read. What it doesn't
 * know (fractions, conditions) falls back to the plain number.
 */

/** The built-in formats Excel doesn't write out (ECMA-376 §18.8.30), by id. */
const BUILT_IN: Record<number, string> = {
  0: 'General',
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  5: '#,##0;(#,##0)',
  6: '#,##0;[Red](#,##0)',
  7: '#,##0.00;(#,##0.00)',
  8: '#,##0.00;[Red](#,##0.00)',
  9: '0%',
  10: '0.00%',
  11: '0.00E+00',
  12: '# ?/?',
  13: '# ??/??',
  14: 'm/d/yyyy',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm AM/PM',
  19: 'h:mm:ss AM/PM',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'm/d/yyyy h:mm',
  37: '#,##0 ;(#,##0)',
  38: '#,##0 ;[Red](#,##0)',
  39: '#,##0.00;(#,##0.00)',
  40: '#,##0.00;[Red](#,##0.00)',
  45: 'mm:ss',
  46: '[h]:mm:ss',
  47: 'mmss.0',
  48: '##0.0E+0',
  49: '@',
}

/** A format code by its id: the file's own, else Excel's built-in one. */
export function formatCode(id: number, own: Map<number, string>): string {
  return own.get(id) ?? BUILT_IN[id] ?? 'General'
}

export interface Formatted {
  text: string
  /** A colour the code asks for (`[Red]`), as CSS. */
  color?: string
  /** A number (right-aligned, as spreadsheets show them), not text. */
  numeric: boolean
}

const COLORS: Record<string, string> = {
  red: '#ff5449',
  blue: '#7aa7ff',
  green: '#5fc66b',
  yellow: '#f5d142',
  magenta: '#e57ae8',
  cyan: '#4fd8eb',
  white: '#ffffff',
  black: '#000000',
}

/** The code without what only changes looks (quoted text, escapes, padding, repeats) for testing. */
const bare = (section: string) =>
  section
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/_./g, '')
    .replace(/\*./g, '')
    .replace(/\[[^\]]*\]/g, '')

/** Date or time parts in a section (`m` counts only beside a day, year, hour or second). */
function dateParts(section: string): { date: boolean; time: boolean } {
  const code = bare(section).toLowerCase()
  const date =
    /[dy]/.test(code) || /(^|[^h:])m{3,}/.test(code) || /\bm{1,2}\/|\/m{1,2}\b/.test(code)
  const time = /[hs]/.test(code) || /am\/pm|a\/p/.test(code) || /\[(h|m|s)+\]/i.test(section)
  return { date, time: time || (!date && /m/.test(code) && /:/.test(code)) }
}

/** Excel's day number (and fraction) as a UTC timestamp: the 1900 system's 29 Feb 1900 included. */
export function serialToUtc(serial: number, date1904: boolean): number {
  // 1 January 1904, day 0 in the other system, is day 1462 here.
  const day = date1904 ? serial + 1462 : serial
  const days = day < 60 ? day : day - 1
  // 1899-12-31 is day 0 in the 1900 system (with day 60 the fictitious 29 Feb).
  return Date.UTC(1899, 11, 31) + Math.round(days * 86_400_000)
}

/** The literal text around a number in a section: quoted strings, escaped characters, symbols. */
function literal(part: string): string {
  return part
    .replace(/"([^"]*)"/g, '$1')
    .replace(/\\(.)/g, '$1')
    .replace(/_./g, ' ')
    .replace(/\*./g, '')
    .replace(/\[\$([^\]-]*)(-[^\]]*)?\]/g, '$1')
    .replace(/\[[^\]]*\]/g, '')
}

function formatNumber(value: number, section: string, locale: string): string {
  const percent = /%/.test(bare(section))
  // The number's own part: from the first digit placeholder to the last, with the commas after it
  // and the power of ten. Digits in quotes, after a backslash or in brackets ("[$€-407]", a
  // currency and its language) aren't placeholders.
  const match = /([0#?](?:[0#?,.\s]*[0#?])?,*)(E[+-]0+)?/i.exec(
    section.replace(/"[^"]*"|\\.|\[[^\]]*\]|[_*]./g, (text) => ' '.repeat(text.length)),
  )
  if (!match) return literal(section)
  const [all, placeholders, power] = match
  const [whole, decimals = ''] = placeholders.split('.')
  const fraction = decimals.replace(/[^0#?]/g, '')
  const minDecimals = (fraction.match(/0/g) ?? []).length
  const maxDecimals = fraction.length
  const grouping = whole.includes(',') && /[0#?],[0#?]/.test(whole)
  // Commas after the last digit, before or after the decimals, scale by thousands ("0,," shows
  // millions).
  const commas = (part: string) => /,*$/.exec(part)?.[0].length ?? 0
  const scale = 1000 ** (commas(whole) + (decimals ? commas(decimals) : 0))
  const number = (Math.abs(value) * (percent ? 100 : 1)) / scale
  let text: string
  if (power) {
    const [mantissa, exponent] = number.toExponential(maxDecimals).split('e')
    const digits = String(Math.abs(Number(exponent))).padStart(power.length - 2, '0')
    // "E-00" writes only a minus; "E+00" both signs.
    const sign = exponent.startsWith('-') ? '-' : power[1] === '+' ? '+' : ''
    const mark = new Intl.NumberFormat(locale).format(0.5).charAt(1)
    text = `${mantissa.replace('.', mark)}E${sign}${digits}`
  } else {
    text = new Intl.NumberFormat(locale, {
      minimumFractionDigits: minDecimals,
      maximumFractionDigits: maxDecimals,
      minimumIntegerDigits: Math.max(1, whole.replace(/[^0]/g, '').length || 0),
      useGrouping: grouping,
    }).format(number)
    // "#.##" with no digits before the point shows ".5" in Excel; locales show "0.5": keep that.
  }
  const before = literal(section.slice(0, match.index))
  const after = literal(section.slice(match.index + all.length))
  return `${before}${text}${after}`
}

/**
 * `value` as `code` shows it, in `locale` ("en-GB", "ro-RO"). `date1904`: the workbook counts days
 * from 1904 (old Mac Excel).
 */
export function formatValue(
  value: number,
  code: string,
  locale: string,
  date1904 = false,
): Formatted {
  const general = (): Formatted => ({
    text: Number.isFinite(value)
      ? new Intl.NumberFormat(locale, { maximumFractionDigits: 10, useGrouping: false }).format(
          value,
        )
      : '',
    numeric: true,
  })
  if (!code || /^general$/i.test(code.trim())) return general()
  const sections = code.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)
  // Positive; negative; zero; text. A negative section shows the number without its minus.
  let section = sections[0]
  let negativeOwn = false
  if (value < 0 && sections.length > 1 && sections[1] !== '') {
    section = sections[1]
    negativeOwn = true
  } else if (value === 0 && sections.length > 2 && sections[2] !== '') section = sections[2]
  if (section.trim() === '@') return general()
  const colorName = /\[(red|blue|green|yellow|magenta|cyan|white|black)\]/i.exec(section)?.[1]
  const color = colorName ? COLORS[colorName.toLowerCase()] : undefined
  if (/^\s*$/.test(bare(section)) && !/"/.test(section)) return { text: '', color, numeric: true }

  const parts = dateParts(section)
  if (parts.date || parts.time) {
    const at = serialToUtc(value, date1904)
    if (!Number.isFinite(at)) return general()
    // Elapsed time ("[h]:mm"): hours past 24, not a time of day.
    if (/\[h+\]/i.test(section)) {
      const totalMinutes = Math.round(value * 1440)
      const h = Math.floor(totalMinutes / 60)
      const m = Math.abs(totalMinutes % 60)
      return { text: `${h}:${String(m).padStart(2, '0')}`, color, numeric: true }
    }
    const options: Intl.DateTimeFormatOptions = { timeZone: 'UTC' }
    if (parts.date) {
      options.day = 'numeric'
      options.month = 'short'
      options.year = /y/i.test(bare(section)) || !/d/i.test(bare(section)) ? 'numeric' : undefined
    }
    if (parts.time) {
      options.hour = '2-digit'
      options.minute = '2-digit'
      if (/s/i.test(bare(section))) options.second = '2-digit'
    }
    return { text: new Intl.DateTimeFormat(locale, options).format(at), color, numeric: true }
  }

  if (/[?/]/.test(bare(section)) && /\d*\?+\/\?+|\/\d/.test(bare(section))) return general()
  const text = formatNumber(value, section, locale)
  const negative = value < 0 && !negativeOwn
  return { text: negative ? `-${text}` : text, color, numeric: true }
}
