import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, FileText, Plus } from 'lucide-react'
import { getUtcDayKey, getUtcWeekStartKey, shiftUtcCursor } from '../../lib/v2/analytics'
import { computeTradePnl, formatUsd, round } from '../../lib/v2/tradeMath'
import DayJournalModal from '../../components/v2/DayJournalModal'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function buildMonthCells(cursorDate) {
  const y = cursorDate.getUTCFullYear()
  const m = cursorDate.getUTCMonth()
  const first = new Date(Date.UTC(y, m, 1))
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const jsWeekday = first.getUTCDay() // 0 Sun .. 6 Sat
  const leadingEmpty = jsWeekday === 0 ? 6 : jsWeekday - 1 // Monday first

  const cells = []
  for (let i = 0; i < leadingEmpty; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(getUtcDayKey(new Date(Date.UTC(y, m, d))))
  }
  return cells
}

function buildWeekCells(cursorDate) {
  const mondayKey = getUtcWeekStartKey(cursorDate)
  const [y, m, d] = mondayKey.split('-').map(Number)
  return Array.from({ length: 7 }, (_, i) =>
    getUtcDayKey(new Date(Date.UTC(y, m - 1, d + i)))
  )
}

export default function JournalPage({
  trades,
  dailyContextMap,
  optionsByCat,
  loading,
  onRefresh,
}) {
  const [viewMode, setViewMode] = useState('month') // 'month' | 'week'
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date()
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  })
  const [selectedDay, setSelectedDay] = useState(null)

  const todayKey = getUtcDayKey(new Date())

  const tradesByDay = useMemo(() => {
    const map = new Map()
    for (const t of trades) {
      if (!t.trade_day) continue
      if (!map.has(t.trade_day)) map.set(t.trade_day, [])
      map.get(t.trade_day).push(t)
    }
    return map
  }, [trades])

  const cells = useMemo(
    () => (viewMode === 'month' ? buildMonthCells(cursorDate) : buildWeekCells(cursorDate)),
    [viewMode, cursorDate]
  )

  const periodLabel = useMemo(() => {
    if (viewMode === 'month') {
      return cursorDate.toLocaleString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
    }
    const week = buildWeekCells(cursorDate)
    return `${week[0]} to ${week[6]}`
  }, [viewMode, cursorDate])

  // Summary for visible period
  const visibleSummary = useMemo(() => {
    const dayKeys = cells.filter(Boolean)
    let count = 0
    let wins = 0
    let losses = 0
    let pnl = 0
    for (const k of dayKeys) {
      const list = tradesByDay.get(k) || []
      count += list.length
      for (const t of list) {
        const p = computeTradePnl(t)
        if (p === null) continue
        pnl += p
        if (p > 0) wins += 1
        else if (p < 0) losses += 1
      }
    }
    return { count, wins, losses, pnl: round(pnl, 2) }
  }, [cells, tradesByDay])

  function jumpToday() {
    const now = new Date()
    setCursorDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())))
  }

  return (
    <div>
      <div className="v2-page-header">
        <div>
          <h1>Journal</h1>
          <p className="v2-muted">
            UTC calendar · {visibleSummary.count} trades ({visibleSummary.wins}W / {visibleSummary.losses}L) ·{' '}
            <span
              className={`v2-mono ${
                visibleSummary.pnl > 0 ? 'v2-long' : visibleSummary.pnl < 0 ? 'v2-short' : ''
              }`}
            >
              {formatUsd(visibleSummary.pnl)}
            </span>
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div className="v2-segmented">
            <button
              type="button"
              className={viewMode === 'month' ? 'active' : ''}
              onClick={() => setViewMode('month')}
            >
              Month
            </button>
            <button
              type="button"
              className={viewMode === 'week' ? 'active' : ''}
              onClick={() => setViewMode('week')}
            >
              Week
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="v2-icon-btn"
              onClick={() => setCursorDate((d) => shiftUtcCursor(viewMode, d, -1))}
              aria-label="Previous"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="v2-mono" style={{ minWidth: 165, textAlign: 'center', fontSize: 13 }}>
              {periodLabel}
            </span>
            <button
              type="button"
              className="v2-icon-btn"
              onClick={() => setCursorDate((d) => shiftUtcCursor(viewMode, d, 1))}
              aria-label="Next"
            >
              <ChevronRight size={16} />
            </button>
            <button type="button" className="v2-btn v2-btn-sm" onClick={jumpToday}>
              Today
            </button>
          </div>
        </div>
      </div>

      {loading && <p className="v2-muted">Loading journal…</p>}

      <div className="v2-cal-header">
        {WEEKDAYS.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>

      <div className="v2-cal-grid">
        {cells.map((dayKey, idx) => {
          if (!dayKey) return <div className="v2-cal-cell empty" key={`empty-${idx}`} />

          const dayTrades = tradesByDay.get(dayKey) || []
          const ctx = dailyContextMap.get(dayKey)
          let wins = 0
          let losses = 0
          let dayPnl = 0
          let hasPnl = false
          for (const t of dayTrades) {
            const p = computeTradePnl(t)
            if (p !== null) {
              hasPnl = true
              dayPnl += p
              if (p > 0) wins += 1
              else if (p < 0) losses += 1
            }
          }
          dayPnl = round(dayPnl, 2)
          const cellTone = hasPnl ? (dayPnl > 0 ? 'win' : dayPnl < 0 ? 'loss' : '') : ''
          const dayNum = Number(dayKey.slice(8, 10))
          const isToday = dayKey === todayKey

          return (
            <div
              key={dayKey}
              className={`v2-cal-cell ${cellTone} ${isToday ? 'today' : ''}`}
              onClick={() => setSelectedDay(dayKey)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="v2-mono" style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {viewMode === 'week' ? dayKey : dayNum}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {ctx && (
                    <span
                      className="v2-pill"
                      style={{ padding: '1px 6px', fontSize: 10 }}
                      title="Daily context logged"
                    >
                      <FileText size={10} />
                      {ctx.how_are_you || 'Ctx'}
                    </span>
                  )}
                </div>
              </div>

              {dayTrades.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div className="v2-muted" style={{ fontSize: 11.5 }}>
                    {dayTrades.length} trade{dayTrades.length === 1 ? '' : 's'} ·{' '}
                    <span className="v2-long">{wins}W</span> /{' '}
                    <span className="v2-short">{losses}L</span>
                  </div>
                  <div
                    className={`v2-mono ${
                      dayPnl > 0 ? 'v2-long' : dayPnl < 0 ? 'v2-short' : ''
                    }`}
                    style={{ fontSize: 13, fontWeight: 600 }}
                  >
                    {formatUsd(dayPnl)}
                  </div>
                </div>
              ) : (
                <div className="v2-muted" style={{ fontSize: 11 }}>
                  No trades
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="v2-btn v2-btn-sm"
                  style={{ padding: '3px 8px', fontSize: 11 }}
                  onClick={(e) => {
                    e.stopPropagation()
                    setSelectedDay(dayKey)
                  }}
                >
                  <Plus size={11} /> LTF
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {selectedDay && (
        <DayJournalModal
          tradeDay={selectedDay}
          existingContext={dailyContextMap.get(selectedDay) || null}
          dayTrades={tradesByDay.get(selectedDay) || []}
          optionsByCat={optionsByCat}
          onClose={() => setSelectedDay(null)}
          onRefresh={onRefresh}
        />
      )}
    </div>
  )
}
