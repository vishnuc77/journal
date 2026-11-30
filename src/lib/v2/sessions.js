const nyOffsetFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  timeZoneName: 'short',
})

/**
 * Normalizes a timestamp input to a Date object, treating bare YYYY-MM-DDTHH:mm strings as UTC.
 */
export function parseUtcTimestamp(input) {
  if (!input) return null
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input
  }
  const str = String(input).trim()
  if (!str) return null
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(str)
  const normalized = hasZone ? str : `${str.length === 16 ? `${str}:00` : str}Z`
  const date = new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Returns true if US Eastern Time (America/New_York) is observing Daylight Saving Time (EDT) at the given timestamp.
 */
export function isUsDst(input) {
  const date = parseUtcTimestamp(input)
  if (!date) return false
  const parts = nyOffsetFormatter.formatToParts(date)
  const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value || ''
  return tzPart === 'EDT'
}

/**
 * Returns the trading session ('Asia' | 'London' | 'Pre-NYO' | 'NY') for a UTC timestamp.
 * - Asia: 00:00 - 05:59 UTC
 * - London: 06:00 - 11:59 UTC
 * - Pre-NYO: 12:00 - 13:29 UTC (DST) | 12:00 - 14:29 UTC (non-DST)
 * - NY: 13:30 - 23:59 UTC (DST) | 14:30 - 23:59 UTC (non-DST)
 */
export function getSessionForUtcTimestamp(input) {
  const date = parseUtcTimestamp(input)
  if (!date) return ''
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes()
  if (minutes < 6 * 60) return 'Asia'
  if (minutes < 12 * 60) return 'London'
  const nyStartMinutes = isUsDst(date) ? 13 * 60 + 30 : 14 * 60 + 30
  return minutes < nyStartMinutes ? 'Pre-NYO' : 'NY'
}

/**
 * Formats a timestamp as UTC 'YYYY-MM-DD'.
 */
export function toUtcDateKey(input) {
  const date = parseUtcTimestamp(input)
  if (!date) return ''
  return date.toISOString().slice(0, 10)
}

/**
 * Formats a timestamp as UTC 'YYYY-MM-DDTHH:mm' for datetime-local inputs.
 */
export function toUtcDatetimeInput(input) {
  const date = parseUtcTimestamp(input)
  if (!date) return ''
  return date.toISOString().slice(0, 16)
}

/**
 * Formats a UTC ISO timestamp concisely for display (e.g. '14:25 UTC').
 */
export function formatUtcTime(input) {
  const date = parseUtcTimestamp(input)
  if (!date) return '—'
  return `${date.toISOString().slice(11, 16)} UTC`
}

/**
 * Formats a UTC ISO timestamp as 'YYYY-MM-DD HH:mm UTC'.
 */
export function formatUtcDateTime(input) {
  const date = parseUtcTimestamp(input)
  if (!date) return '—'
  const iso = date.toISOString()
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`
}
