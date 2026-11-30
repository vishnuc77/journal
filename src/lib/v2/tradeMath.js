import { parseUtcTimestamp } from './sessions'

export function toNum(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function round(n, decimals = 2) {
  const factor = 10 ** decimals
  return Math.round(n * factor) / factor
}

/**
 * Keeps size_usd and size_btc linked via entry_price during manual entry.
 */
export function deriveLinkedSize({ sizeUsd, sizeBtc, entryPrice, changedField }) {
  const entry = toNum(entryPrice)
  const usd = toNum(sizeUsd)
  const btc = toNum(sizeBtc)

  if (!entry || entry <= 0) {
    return { sizeUsd, sizeBtc }
  }

  if (changedField === 'size_usd') {
    return {
      sizeUsd,
      sizeBtc: usd === null ? '' : String(round(usd / entry, 6)),
    }
  }
  if (changedField === 'size_btc') {
    return {
      sizeUsd: btc === null ? '' : String(round(btc * entry, 2)),
      sizeBtc,
    }
  }
  if (changedField === 'entry_price') {
    if (usd !== null) {
      return { sizeUsd, sizeBtc: String(round(usd / entry, 6)) }
    }
    if (btc !== null) {
      return { sizeUsd: String(round(btc * entry, 2)), sizeBtc }
    }
  }
  return { sizeUsd, sizeBtc }
}

/**
 * Computes PnL in USD from direction, entry, exit, size_btc, and fees.
 */
export function computeManualPnl({ direction, entryPrice, exitPrice, sizeBtc, fees }) {
  const entry = toNum(entryPrice)
  const exit = toNum(exitPrice)
  const btc = toNum(sizeBtc)
  if (entry === null || exit === null || btc === null) return null
  const fee = toNum(fees) || 0
  const diff = direction === 'Short' ? entry - exit : exit - entry
  return round(diff * btc - fee, 2)
}

/**
 * Returns trade PnL (prefers stored pnl; falls back to price math).
 */
export function computeTradePnl(t) {
  const stored = toNum(t?.pnl)
  if (stored !== null) return stored
  return computeManualPnl({
    direction: t?.direction,
    entryPrice: t?.entry_price,
    exitPrice: t?.exit_price,
    sizeBtc: t?.size_btc,
    fees: t?.fees,
  })
}

/**
 * Computes planned risk ($) from entry_price, stop_loss (price), and size_btc.
 */
export function computePlannedRiskUsd({ entryPrice, stopLoss, sizeBtc }) {
  const entry = toNum(entryPrice)
  const stop = toNum(stopLoss)
  const btc = toNum(sizeBtc)
  if (entry === null || stop === null || btc === null) return null
  const risk = Math.abs(entry - stop) * btc
  return risk > 0 ? round(risk, 2) : null
}

/**
 * Computes realized R-multiple from actual PnL and planned risk ($).
 */
export function computeRealizedR(t) {
  const pnl = computeTradePnl(t)
  const risk = computePlannedRiskUsd({
    entryPrice: t?.entry_price,
    stopLoss: t?.stop_loss,
    sizeBtc: t?.size_btc,
  })
  if (pnl === null || risk === null || risk <= 0) return null
  return round(pnl / risk, 2)
}

/**
 * Adverse excursion % relative to entry price (positive means price moved against the trade).
 */
export function computeMaePct({ direction, entryPrice, maePrice }) {
  const entry = toNum(entryPrice)
  const mae = toNum(maePrice)
  if (!entry || entry <= 0 || mae === null) return null
  const pct = direction === 'Short' ? ((mae - entry) / entry) * 100 : ((entry - mae) / entry) * 100
  return round(pct, 2)
}

/**
 * Favorable excursion % relative to entry price (positive means price moved in favor of the trade).
 */
export function computeMfePct({ direction, entryPrice, mfePrice }) {
  const entry = toNum(entryPrice)
  const mfe = toNum(mfePrice)
  if (!entry || entry <= 0 || mfe === null) return null
  const pct = direction === 'Short' ? ((entry - mfe) / entry) * 100 : ((mfe - entry) / entry) * 100
  return round(pct, 2)
}

/**
 * Hypothetical dollar PnL at a reference price (MFE or Target price), net of fees.
 */
export function computePriceLevelPnl(t, refPrice) {
  return computeManualPnl({
    direction: t?.direction,
    entryPrice: t?.entry_price,
    exitPrice: refPrice,
    sizeBtc: t?.size_btc,
    fees: t?.fees,
  })
}

export function computeMfePnl(t) {
  return computePriceLevelPnl(t, t?.mfe_price)
}

export function computeTargetPnl(t) {
  return computePriceLevelPnl(t, t?.target_price)
}

/**
 * Hold time in minutes between entry_time and exit_time.
 */
export function computeHoldMinutes(t) {
  const start = parseUtcTimestamp(t?.entry_time)
  const end = parseUtcTimestamp(t?.exit_time)
  if (!start || !end) return null
  const diffMin = (end.getTime() - start.getTime()) / 60000
  return diffMin >= 0 ? diffMin : null
}

export function formatHoldMinutes(minutes) {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return '—'
  const m = Math.round(minutes)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const rem = m % 60
  return rem ? `${h}h ${rem}m` : `${h}h`
}

export function formatUsd(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  const sign = n > 0 ? '+' : n < 0 ? '-' : ''
  return `${sign}$${Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatRMultiple(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  return `${n > 0 ? '+' : ''}${n.toFixed(2)}R`
}
