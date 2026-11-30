import { parseUtcTimestamp } from './sessions'
import {
  computeHoldMinutes,
  computeMaePct,
  computeMfePct,
  computeMfePnl,
  computePlannedRiskUsd,
  computeRealizedR,
  computeTargetPnl,
  computeTradePnl,
  round,
} from './tradeMath'

function pad2(n) {
  return String(n).padStart(2, '0')
}

export function getUtcDayKey(date) {
  return date.toISOString().slice(0, 10)
}

/**
 * Returns ISO Monday (YYYY-MM-DD) in UTC for a given Date.
 */
export function getUtcWeekStartKey(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = d.getUTCDay() // 0 Sun .. 6 Sat
  const diffToMonday = day === 0 ? -6 : 1 - day
  d.setUTCDate(d.getUTCDate() + diffToMonday)
  return getUtcDayKey(d)
}

export function getUtcMonthKey(date) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}`
}

export function getUtcQuarterKey(date) {
  const q = Math.floor(date.getUTCMonth() / 3) + 1
  return `${date.getUTCFullYear()}-Q${q}`
}

export function getUtcYearKey(date) {
  return String(date.getUTCFullYear())
}

/**
 * Returns { start: Date, end: Date, label: string } in UTC for a given periodType and cursorDate.
 */
export function getUtcPeriodBounds(periodType, cursorDate) {
  const y = cursorDate.getUTCFullYear()
  const m = cursorDate.getUTCMonth()
  const d = cursorDate.getUTCDate()

  if (periodType === 'day') {
    const start = new Date(Date.UTC(y, m, d, 0, 0, 0, 0))
    const end = new Date(Date.UTC(y, m, d + 1, 0, 0, 0, 0))
    return { start, end, label: getUtcDayKey(start) }
  }

  if (periodType === 'week') {
    const mondayStr = getUtcWeekStartKey(cursorDate)
    const [wy, wm, wd] = mondayStr.split('-').map(Number)
    const start = new Date(Date.UTC(wy, wm - 1, wd, 0, 0, 0, 0))
    const end = new Date(Date.UTC(wy, wm - 1, wd + 7, 0, 0, 0, 0))
    const sunday = new Date(end.getTime() - 1)
    return { start, end, label: `${getUtcDayKey(start)} to ${getUtcDayKey(sunday)}` }
  }

  if (periodType === 'month') {
    const start = new Date(Date.UTC(y, m, 1, 0, 0, 0, 0))
    const end = new Date(Date.UTC(y, m + 1, 1, 0, 0, 0, 0))
    const monthName = start.toLocaleString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
    return { start, end, label: monthName }
  }

  if (periodType === 'quarter') {
    const qIndex = Math.floor(m / 3)
    const startMonth = qIndex * 3
    const start = new Date(Date.UTC(y, startMonth, 1, 0, 0, 0, 0))
    const end = new Date(Date.UTC(y, startMonth + 3, 1, 0, 0, 0, 0))
    return { start, end, label: `${y} Q${qIndex + 1}` }
  }

  if (periodType === 'year') {
    const start = new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0))
    const end = new Date(Date.UTC(y + 1, 0, 1, 0, 0, 0, 0))
    return { start, end, label: String(y) }
  }

  return { start: null, end: null, label: 'All Time' }
}

export function shiftUtcCursor(periodType, cursorDate, delta) {
  const y = cursorDate.getUTCFullYear()
  const m = cursorDate.getUTCMonth()
  const d = cursorDate.getUTCDate()

  if (periodType === 'day') return new Date(Date.UTC(y, m, d + delta))
  if (periodType === 'week') return new Date(Date.UTC(y, m, d + delta * 7))
  if (periodType === 'month') return new Date(Date.UTC(y, m + delta, 1))
  if (periodType === 'quarter') return new Date(Date.UTC(y, m + delta * 3, 1))
  if (periodType === 'year') return new Date(Date.UTC(y + delta, 0, 1))
  return cursorDate
}

export function filterTradesByUtcPeriod(trades, periodType, cursorDate) {
  if (periodType === 'all') return trades
  const { start, end } = getUtcPeriodBounds(periodType, cursorDate)
  if (!start || !end) return trades
  const startMs = start.getTime()
  const endMs = end.getTime()

  return trades.filter((t) => {
    const ts = parseUtcTimestamp(t.entry_time || (t.trade_day ? `${t.trade_day}T00:00:00Z` : null))
    if (!ts) return false
    const ms = ts.getTime()
    return ms >= startMs && ms < endMs
  })
}

function avg(arr) {
  if (!arr.length) return null
  return arr.reduce((s, v) => s + v, 0) / arr.length
}

function median(arr) {
  if (!arr.length) return null
  const sorted = [...arr].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function summarizeTradeGroup(label, trades) {
  const withPnl = trades
    .map((t) => ({ t, pnl: computeTradePnl(t) }))
    .filter((x) => x.pnl !== null)

  const wins = withPnl.filter((x) => x.pnl > 0)
  const losses = withPnl.filter((x) => x.pnl < 0)
  const totalPnl = round(withPnl.reduce((s, x) => s + x.pnl, 0), 2)
  const grossWin = wins.reduce((s, x) => s + x.pnl, 0)
  const grossLoss = Math.abs(losses.reduce((s, x) => s + x.pnl, 0))
  const avgWin = wins.length ? round(grossWin / wins.length, 2) : null
  const avgLoss = losses.length ? round(-grossLoss / losses.length, 2) : null
  const winRate = withPnl.length ? round((wins.length / withPnl.length) * 100, 1) : null
  const profitFactor = grossLoss > 0 ? round(grossWin / grossLoss, 2) : wins.length > 0 ? Infinity : null
  const expectancy = withPnl.length ? round(totalPnl / withPnl.length, 2) : null

  return {
    label,
    count: trades.length,
    closedCount: withPnl.length,
    wins: wins.length,
    losses: losses.length,
    breakevens: withPnl.length - wins.length - losses.length,
    winRate,
    totalPnl,
    avgPnl: expectancy,
    avgWin,
    avgLoss,
    profitFactor,
    expectancy,
  }
}

function buildGroupList(trades, keyFn, emptyLabel = 'Unassigned') {
  const map = new Map()
  for (const t of trades) {
    const key = keyFn(t) || emptyLabel
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(t)
  }
  return [...map.entries()]
    .map(([label, list]) => summarizeTradeGroup(label, list))
    .sort((a, b) => b.totalPnl - a.totalPnl)
}

function buildMultiTagGroupList(trades, arrayGetter) {
  const map = new Map()
  for (const t of trades) {
    const tags = arrayGetter(t)
    if (!Array.isArray(tags) || !tags.length) continue
    for (const tag of new Set(tags)) {
      if (!tag) continue
      if (!map.has(tag)) map.set(tag, [])
      map.get(tag).push(t)
    }
  }
  return [...map.entries()]
    .map(([label, list]) => summarizeTradeGroup(label, list))
    .sort((a, b) => b.totalPnl - a.totalPnl)
}

function computeBucketExtremes(trades, bucketKeyFn) {
  const buckets = new Map()
  for (const t of trades) {
    const pnl = computeTradePnl(t)
    if (pnl === null) continue
    const key = bucketKeyFn(t)
    if (!key) continue
    buckets.set(key, (buckets.get(key) || 0) + pnl)
  }
  const entries = [...buckets.entries()].map(([key, pnl]) => ({ key, pnl: round(pnl, 2) }))
  if (!entries.length) {
    return {
      count: 0,
      greenCount: 0,
      redCount: 0,
      avgPnl: null,
      best: null,
      worst: null,
    }
  }
  const sorted = [...entries].sort((a, b) => b.pnl - a.pnl)
  return {
    count: entries.length,
    greenCount: entries.filter((e) => e.pnl > 0).length,
    redCount: entries.filter((e) => e.pnl < 0).length,
    avgPnl: round(avg(entries.map((e) => e.pnl)), 2),
    best: sorted[0],
    worst: sorted[sorted.length - 1],
  }
}

export function computeAnalytics({
  trades,
  dailyContextMap = new Map(),
  minSampleSize = 10,
}) {
  const sorted = [...trades].sort((a, b) => {
    const ta = parseUtcTimestamp(a.entry_time)?.getTime() || 0
    const tb = parseUtcTimestamp(b.entry_time)?.getTime() || 0
    return ta - tb
  })

  const core = summarizeTradeGroup('All', sorted)
  const avgWinLossRatio =
    core.avgWin !== null && core.avgLoss !== null && core.avgLoss !== 0
      ? round(core.avgWin / Math.abs(core.avgLoss), 2)
      : null

  // Equity curve, drawdown, and streaks
  let cumulative = 0
  let peak = 0
  let maxDrawdownUsd = 0
  let maxWinStreak = 0
  let maxLossStreak = 0
  let curWinStreak = 0
  let curLossStreak = 0
  let lastStreakType = null
  let lastStreakCount = 0

  const equityCurve = []
  let bestTrade = null
  let worstTrade = null
  const realizedRs = []

  for (const t of sorted) {
    const pnl = computeTradePnl(t)
    const rVal = computeRealizedR(t)
    if (rVal !== null) realizedRs.push(rVal)

    if (pnl === null) continue
    cumulative = round(cumulative + pnl, 2)
    if (cumulative > peak) peak = cumulative
    const dd = round(peak - cumulative, 2)
    if (dd > maxDrawdownUsd) maxDrawdownUsd = dd

    equityCurve.push({
      id: t.id,
      index: equityCurve.length + 1,
      trade_day: t.trade_day,
      entry_time: t.entry_time,
      setup: t.setup || 'Unassigned',
      direction: t.direction,
      pnl,
      cumulativePnl: cumulative,
      drawdownUsd: dd,
    })

    if (!bestTrade || pnl > bestTrade.pnl) {
      bestTrade = { id: t.id, trade_day: t.trade_day, setup: t.setup, pnl }
    }
    if (!worstTrade || pnl < worstTrade.pnl) {
      worstTrade = { id: t.id, trade_day: t.trade_day, setup: t.setup, pnl }
    }

    if (pnl > 0) {
      curWinStreak += 1
      curLossStreak = 0
      if (curWinStreak > maxWinStreak) maxWinStreak = curWinStreak
      lastStreakType = 'win'
      lastStreakCount = curWinStreak
    } else if (pnl < 0) {
      curLossStreak += 1
      curWinStreak = 0
      if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak
      lastStreakType = 'loss'
      lastStreakCount = curLossStreak
    }
  }

  // Daily & Weekly profitability extremes
  const dayStats = computeBucketExtremes(sorted, (t) => t.trade_day)
  const weekStats = computeBucketExtremes(sorted, (t) => {
    const dt = parseUtcTimestamp(t.entry_time || (t.trade_day ? `${t.trade_day}T00:00:00Z` : null))
    return dt ? getUtcWeekStartKey(dt) : null
  })

  // Groupings
  const bySetup = buildGroupList(sorted, (t) => t.setup)
  const bySession = buildGroupList(sorted, (t) => t.session)
  const byDirection = buildGroupList(sorted, (t) => t.direction)
  const byGrade = buildGroupList(sorted, (t) => t.grade)
  const byWouldRepeat = buildGroupList(sorted, (t) => t.would_repeat)
  const byMentalState = buildGroupList(
    sorted,
    (t) => dailyContextMap.get(t.trade_day)?.how_are_you || null,
    'No Context'
  )
  const byLocation = buildMultiTagGroupList(sorted, (t) => t.locations)
  const byTrigger = buildMultiTagGroupList(sorted, (t) => t.triggers)
  const byExitReason = buildGroupList(sorted, (t) => t.reason_for_exit)

  // Setup insights filtered by dynamic minSampleSize
  const minN = Math.max(1, Number(minSampleSize) || 10)
  const qualifiedSetups = bySetup.filter((s) => s.label !== 'Unassigned' && s.closedCount >= minN)
  const doMoreOfSetups = [...qualifiedSetups]
    .filter((s) => s.avgPnl > 0)
    .sort((a, b) => b.avgPnl - a.avgPnl)
  const needsFixSetups = [...qualifiedSetups]
    .filter((s) => s.avgPnl <= 0)
    .sort((a, b) => a.avgPnl - b.avgPnl)

  // Setup x Location and Location x Trigger matrix
  const locationTriggerMap = new Map()
  for (const t of sorted) {
    const locs = Array.isArray(t.locations) ? t.locations : []
    const trigs = Array.isArray(t.triggers) ? t.triggers : []
    if (!locs.length || !trigs.length) continue
    for (const loc of new Set(locs)) {
      for (const trig of new Set(trigs)) {
        const key = `${loc} + ${trig}`
        if (!locationTriggerMap.has(key)) locationTriggerMap.set(key, [])
        locationTriggerMap.get(key).push(t)
      }
    }
  }
  const locationTriggerMatrix = [...locationTriggerMap.entries()]
    .map(([label, list]) => summarizeTradeGroup(label, list))
    .sort((a, b) => b.totalPnl - a.totalPnl)

  // Behavioral Leaks
  // 1. Roundtripped: reason_for_exit === 'SL hit' and roundtripped === true
  const roundtrippedTrades = sorted.filter(
    (t) => t.reason_for_exit === 'SL hit' && t.roundtripped === true
  )
  let roundtripMissedPnl = 0
  let roundtripMfeTotal = 0
  let roundtripValidCount = 0
  let roundtripMissingMfe = 0
  for (const t of roundtrippedTrades) {
    const actual = computeTradePnl(t)
    const mfePnl = computeMfePnl(t)
    if (actual !== null && mfePnl !== null) {
      roundtripValidCount += 1
      roundtripMfeTotal += mfePnl
      roundtripMissedPnl += mfePnl - actual
    } else {
      roundtripMissingMfe += 1
    }
  }

  // 2. Early TP - fear: missed PnL = Target PnL - Actual PnL
  const fearExitTrades = sorted.filter((t) => t.reason_for_exit === 'Early TP - fear')
  let fearMissedPnl = 0
  let fearValidCount = 0
  let fearSkippedNoTarget = 0
  for (const t of fearExitTrades) {
    const actual = computeTradePnl(t)
    const targetPnl = computeTargetPnl(t)
    if (actual !== null && targetPnl !== null && targetPnl > actual) {
      fearValidCount += 1
      fearMissedPnl += targetPnl - actual
    } else {
      fearSkippedNoTarget += 1
    }
  }

  // 3. Held past stop: tagged 'Held past stop' OR actual loss exceeded planned risk at stop_loss
  const heldPastStopMap = new Map()
  for (const t of sorted) {
    const actual = computeTradePnl(t)
    const risk = computePlannedRiskUsd({
      entryPrice: t.entry_price,
      stopLoss: t.stop_loss,
      sizeBtc: t.size_btc,
    })
    const tagged = t.reason_for_exit === 'Held past stop'
    const exceededStop = actual !== null && risk !== null && actual < -risk
    if (tagged || exceededStop) {
      heldPastStopMap.set(t.id, { t, actual, risk })
    }
  }
  let heldExtraLoss = 0
  let heldValidCount = 0
  let heldMissingStop = 0
  for (const { actual, risk } of heldPastStopMap.values()) {
    if (actual !== null && risk !== null && actual < -risk) {
      heldValidCount += 1
      heldExtraLoss += Math.abs(actual) - risk
    } else {
      heldMissingStop += 1
    }
  }

  // Hold Time Analysis
  const allHolds = sorted.map((t) => computeHoldMinutes(t)).filter((m) => m !== null)
  const winHolds = sorted
    .filter((t) => {
      const p = computeTradePnl(t)
      return p !== null && p > 0
    })
    .map((t) => computeHoldMinutes(t))
    .filter((m) => m !== null)
  const lossHolds = sorted
    .filter((t) => {
      const p = computeTradePnl(t)
      return p !== null && p < 0
    })
    .map((t) => computeHoldMinutes(t))
    .filter((m) => m !== null)

  // MAE / MFE Efficiency
  const winMaePcts = []
  const lossMaePcts = []
  const winMfePcts = []
  const lossMfePcts = []
  const captureRatios = []
  const scatterPoints = []

  for (const t of sorted) {
    const pnl = computeTradePnl(t)
    const maePct = computeMaePct({
      direction: t.direction,
      entryPrice: t.entry_price,
      maePrice: t.mae_price,
    })
    const mfePct = computeMfePct({
      direction: t.direction,
      entryPrice: t.entry_price,
      mfePrice: t.mfe_price,
    })
    const mfePnl = computeMfePnl(t)

    if (pnl !== null && pnl > 0) {
      if (maePct !== null) winMaePcts.push(maePct)
      if (mfePct !== null) winMfePcts.push(mfePct)
    } else if (pnl !== null && pnl < 0) {
      if (maePct !== null) lossMaePcts.push(maePct)
      if (mfePct !== null) lossMfePcts.push(mfePct)
    }
    if (pnl !== null && mfePnl !== null && mfePnl > 0 && pnl > 0) {
      captureRatios.push((pnl / mfePnl) * 100)
    }
    if (maePct !== null && mfePct !== null) {
      scatterPoints.push({
        id: t.id,
        trade_day: t.trade_day,
        setup: t.setup || 'Unassigned',
        maePct,
        mfePct,
        pnl: pnl ?? 0,
        isWin: (pnl ?? 0) > 0,
      })
    }
  }

  // Day-of-Week & Hour-of-Entry Heatmaps (UTC)
  const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  const dayGroups = weekdayNames.map((name) => ({ label: name, trades: [] }))
  const hourGroups = Array.from({ length: 24 }, (_, h) => ({
    label: `${pad2(h)}:00`,
    hour: h,
    trades: [],
  }))

  for (const t of sorted) {
    const dt = parseUtcTimestamp(t.entry_time)
    if (!dt) continue
    const jsDay = dt.getUTCDay() // 0 Sun .. 6 Sat
    const monIdx = jsDay === 0 ? 6 : jsDay - 1
    dayGroups[monIdx].trades.push(t)
    hourGroups[dt.getUTCHours()].trades.push(t)
  }

  return {
    profitability: {
      totalPnl: core.totalPnl,
      status:
        core.closedCount === 0
          ? 'No Trades'
          : core.totalPnl > 0
            ? 'Profitable'
            : core.totalPnl < 0
              ? 'Unprofitable'
              : 'Breakeven',
      dayStats,
      weekStats,
      bestTrade,
      worstTrade,
    },
    performance: {
      ...core,
      avgWinLossRatio,
      maxDrawdownUsd: round(maxDrawdownUsd, 2),
      longestWinStreak: maxWinStreak,
      longestLossStreak: maxLossStreak,
      currentStreak: lastStreakType ? { type: lastStreakType, count: lastStreakCount } : null,
      totalR: realizedRs.length ? round(realizedRs.reduce((s, r) => s + r, 0), 2) : null,
      avgR: realizedRs.length ? round(avg(realizedRs), 2) : null,
    },
    equityCurve,
    breakdowns: {
      minSampleSize: minN,
      doMoreOfSetups,
      needsFixSetups,
      bySetup,
      bySession,
      byDirection,
      byGrade,
      byMentalState,
      byWouldRepeat,
      byLocation,
      byTrigger,
      locationTriggerMatrix,
    },
    leaks: {
      roundtripped: {
        count: roundtrippedTrades.length,
        validCount: roundtripValidCount,
        missingMfeCount: roundtripMissingMfe,
        mfePotentialPnl: round(roundtripMfeTotal, 2),
        missedPnl: round(roundtripMissedPnl, 2),
      },
      fearExits: {
        count: fearExitTrades.length,
        validCount: fearValidCount,
        skippedNoTargetCount: fearSkippedNoTarget,
        missedPnl: round(fearMissedPnl, 2),
      },
      heldPastStop: {
        count: heldPastStopMap.size,
        validCount: heldValidCount,
        missingStopCount: heldMissingStop,
        extraLoss: round(heldExtraLoss, 2),
      },
    },
    byExitReason,
    holdTime: {
      avgMinutes: avg(allHolds),
      medianMinutes: median(allHolds),
      avgWinMinutes: avg(winHolds),
      avgLossMinutes: avg(lossHolds),
    },
    maeMfe: {
      avgWinMaePct: winMaePcts.length ? round(avg(winMaePcts), 2) : null,
      avgLossMaePct: lossMaePcts.length ? round(avg(lossMaePcts), 2) : null,
      avgWinMfePct: winMfePcts.length ? round(avg(winMfePcts), 2) : null,
      avgLossMfePct: lossMfePcts.length ? round(avg(lossMfePcts), 2) : null,
      avgCaptureEfficiencyPct: captureRatios.length ? round(avg(captureRatios), 1) : null,
      scatterPoints,
    },
    heatmaps: {
      byDayOfWeek: dayGroups.map((g) => summarizeTradeGroup(g.label, g.trades)),
      byHourUtc: hourGroups.map((g) => ({
        ...summarizeTradeGroup(g.label, g.trades),
        hour: g.hour,
      })),
    },
  }
}
