import { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Edit2,
  ExternalLink,
  Search,
  Trash2,
} from 'lucide-react'
import { supabase } from '../../supabaseClient'
import {
  filterTradesByUtcPeriod,
  getUtcPeriodBounds,
  shiftUtcCursor,
} from '../../lib/v2/analytics'
import { collectTradeScreenshotKeys, deleteR2Images, resolveR2ImageUrls } from '../../lib/v2/r2Client'
import { formatUtcTime } from '../../lib/v2/sessions'
import {
  computeHoldMinutes,
  computeMaePct,
  computeMfePct,
  computePlannedRiskUsd,
  computeRealizedR,
  computeTradePnl,
  formatHoldMinutes,
  formatRMultiple,
  formatUsd,
  round,
} from '../../lib/v2/tradeMath'
import TradeFormV2 from '../../components/v2/TradeFormV2'

const PERIOD_TYPES = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'quarter', label: 'Quarter' },
  { id: 'year', label: 'Year' },
]

export default function TradesPage({
  trades,
  dailyContextMap,
  optionsByCat,
  loading,
  onRefresh,
}) {
  const [periodType, setPeriodType] = useState('month')
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date()
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  })

  const [setupFilter, setSetupFilter] = useState('')
  const [directionFilter, setDirectionFilter] = useState('')
  const [gradeFilter, setGradeFilter] = useState('')
  const [sessionFilter, setSessionFilter] = useState('')
  const [exitFilter, setExitFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  const [expandedId, setExpandedId] = useState(null)
  const [editingTrade, setEditingTrade] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [popupWarning, setPopupWarning] = useState('')
  const [urlMap, setUrlMap] = useState({})

  const periodBounds = useMemo(
    () => getUtcPeriodBounds(periodType, cursorDate),
    [periodType, cursorDate]
  )

  const filteredTrades = useMemo(() => {
    const inPeriod = filterTradesByUtcPeriod(trades, periodType, cursorDate)
    const q = searchQuery.trim().toLowerCase()

    return inPeriod.filter((t) => {
      if (setupFilter && t.setup !== setupFilter) return false
      if (directionFilter && t.direction !== directionFilter) return false
      if (gradeFilter && t.grade !== gradeFilter) return false
      if (sessionFilter && t.session !== sessionFilter) return false
      if (exitFilter && t.reason_for_exit !== exitFilter) return false
      if (q) {
        const ctx = dailyContextMap.get(t.trade_day)
        const haystack = [
          t.setup,
          t.session,
          t.direction,
          t.grade,
          t.reason_for_exit,
          t.thoughts_on_entry,
          t.management,
          t.comments,
          ...(t.locations || []),
          ...(t.triggers || []),
          ctx?.economic_events,
          ctx?.asia_context,
          ctx?.london_context,
          ctx?.ny_context,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [
    trades,
    periodType,
    cursorDate,
    setupFilter,
    directionFilter,
    gradeFilter,
    sessionFilter,
    exitFilter,
    searchQuery,
    dailyContextMap,
  ])

  const groupedByDay = useMemo(() => {
    const map = new Map()
    for (const t of filteredTrades) {
      const day = t.trade_day || 'Unknown'
      if (!map.has(day)) map.set(day, [])
      map.get(day).push(t)
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [filteredTrades])

  useEffect(() => {
    setPopupWarning('')
    if (!expandedId) return
    const target = filteredTrades.find((t) => t.id === expandedId)
    if (!target) return
    const keys = collectTradeScreenshotKeys(target)
    if (!keys.length) return
    resolveR2ImageUrls(keys)
      .then((urls) => setUrlMap((prev) => ({ ...prev, ...urls })))
      .catch(() => {})
  }, [expandedId, filteredTrades])

  function handleOpenAllScreenshots(trade) {
    const keys = collectTradeScreenshotKeys(trade)
    const urls = keys.map((k) => urlMap[k]).filter(Boolean)
    if (!urls.length) return

    let blocked = 0
    for (const url of urls) {
      const win = window.open(url, '_blank', 'noopener,noreferrer')
      if (!win) blocked += 1
    }

    if (blocked > 0) {
      setPopupWarning(
        `Browser blocked ${blocked} screenshot tab(s). Allow pop-ups for this site in your browser's address bar to open all screenshots at once.`
      )
    } else {
      setPopupWarning('')
    }
  }

  async function handleSaveEdit(payload) {
    setSaving(true)
    setError('')
    const { id, ...fields } = payload
    const { error: dbErr } = await supabase.from('v2_trades').update(fields).eq('id', id)
    setSaving(false)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    setEditingTrade(null)
    onRefresh()
  }

  async function handleDelete(trade) {
    if (!confirm('Delete this trade and its screenshots?')) return
    setError('')
    const keys = collectTradeScreenshotKeys(trade)
    const { error: dbErr } = await supabase.from('v2_trades').delete().eq('id', trade.id)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    if (keys.length) deleteR2Images(keys).catch(() => {})
    onRefresh()
  }

  const totalFilteredPnl = round(
    filteredTrades.reduce((s, t) => s + (computeTradePnl(t) || 0), 0),
    2
  )

  return (
    <div>
      <div className="v2-page-header">
        <div>
          <h1>Trades</h1>
          <p className="v2-muted">
            {filteredTrades.length} trade{filteredTrades.length === 1 ? '' : 's'} ·{' '}
            <span
              className={`v2-mono ${
                totalFilteredPnl > 0 ? 'v2-long' : totalFilteredPnl < 0 ? 'v2-short' : ''
              }`}
            >
              {formatUsd(totalFilteredPnl)}
            </span>
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div className="v2-segmented">
            {PERIOD_TYPES.map((p) => (
              <button
                key={p.id}
                type="button"
                className={periodType === p.id ? 'active' : ''}
                onClick={() => setPeriodType(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="v2-icon-btn"
              onClick={() => setCursorDate((d) => shiftUtcCursor(periodType, d, -1))}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="v2-mono" style={{ minWidth: 165, textAlign: 'center', fontSize: 13 }}>
              {periodBounds.label}
            </span>
            <button
              type="button"
              className="v2-icon-btn"
              onClick={() => setCursorDate((d) => shiftUtcCursor(periodType, d, 1))}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Quick Filters & Search */}
      <div className="v2-card v2-section">
        <div className="v2-form-grid">
          <div className="v2-field">
            <label>Search notes &amp; tags</label>
            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Keyword, setup, comment..."
                style={{ paddingLeft: 30 }}
              />
            </div>
          </div>

          <div className="v2-field">
            <label>Setup</label>
            <select value={setupFilter} onChange={(e) => setSetupFilter(e.target.value)}>
              <option value="">All setups</option>
              {(optionsByCat?.setup || []).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="v2-field">
            <label>Direction</label>
            <select value={directionFilter} onChange={(e) => setDirectionFilter(e.target.value)}>
              <option value="">All</option>
              <option value="Long">Long</option>
              <option value="Short">Short</option>
            </select>
          </div>

          <div className="v2-field">
            <label>Grade</label>
            <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)}>
              <option value="">All grades</option>
              <option value="S">S</option>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
            </select>
          </div>

          <div className="v2-field">
            <label>Session</label>
            <select value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)}>
              <option value="">All sessions</option>
              <option value="Asia">Asia</option>
              <option value="London">London</option>
              <option value="Pre-NYO">Pre-NYO</option>
              <option value="NY">NY</option>
            </select>
          </div>

          <div className="v2-field">
            <label>Reason for exit</label>
            <select value={exitFilter} onChange={(e) => setExitFilter(e.target.value)}>
              <option value="">All exit reasons</option>
              {(optionsByCat?.exit_reason || []).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && <div className="v2-alert v2-alert-error">{error}</div>}

      {editingTrade && (
        <div className="v2-section">
          <TradeFormV2
            initialTrade={editingTrade}
            defaultDay={editingTrade.trade_day}
            optionsByCat={optionsByCat}
            saving={saving}
            onSave={handleSaveEdit}
            onCancel={() => setEditingTrade(null)}
          />
        </div>
      )}

      {loading && <p className="v2-muted">Loading trades…</p>}

      {!loading && groupedByDay.length === 0 && (
        <div className="v2-card v2-muted" style={{ textAlign: 'center', padding: 32 }}>
          No trades match the selected timeframe and filters.
        </div>
      )}

      {groupedByDay.map(([day, dayTrades]) => {
        let wins = 0
        let losses = 0
        let dayPnl = 0
        dayTrades.forEach((t) => {
          const p = computeTradePnl(t)
          if (p !== null) {
            dayPnl += p
            if (p > 0) wins += 1
            else if (p < 0) losses += 1
          }
        })
        dayPnl = round(dayPnl, 2)

        return (
          <div className="v2-section" key={day}>
            <div className="v2-section-title" style={{ marginBottom: 8 }}>
              <span className="v2-mono">{day} (UTC)</span>
              <span className="v2-muted" style={{ fontSize: 12.5 }}>
                {dayTrades.length} trades · <span className="v2-long">{wins}W</span> /{' '}
                <span className="v2-short">{losses}L</span> ·{' '}
                <strong className={`v2-mono ${dayPnl > 0 ? 'v2-long' : dayPnl < 0 ? 'v2-short' : ''}`}>
                  {formatUsd(dayPnl)}
                </strong>
              </span>
            </div>

            {dayTrades.map((t) => {
              const pnl = computeTradePnl(t)
              const expanded = expandedId === t.id
              const risk = computePlannedRiskUsd({
                entryPrice: t.entry_price,
                stopLoss: t.stop_loss,
                sizeBtc: t.size_btc,
              })
              const realizedR = computeRealizedR(t)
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
              const allScreenshotKeys = collectTradeScreenshotKeys(t)
              const resolvedScreenshotCount = allScreenshotKeys.filter((k) => Boolean(urlMap[k])).length

              return (
                <div className="v2-trade-row" key={t.id}>
                  <div
                    className="v2-trade-summary"
                    onClick={() => setExpandedId(expanded ? null : t.id)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="v2-mono v2-muted">{formatUtcTime(t.entry_time)}</span>
                      <span
                        className={`v2-pill ${
                          t.direction === 'Long' ? 'v2-pill-long' : 'v2-pill-short'
                        }`}
                      >
                        {t.direction}
                      </span>
                      {t.session && <span className="v2-pill">{t.session}</span>}
                      <strong>{t.setup || 'Unassigned'}</strong>
                      {t.grade && <span className="v2-pill v2-pill-accent">{t.grade}</span>}
                      {t.reason_for_exit && <span className="v2-muted">{t.reason_for_exit}</span>}
                      {t.roundtripped && <span className="v2-pill v2-pill-short">Roundtripped</span>}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        className={`v2-mono ${pnl > 0 ? 'v2-long' : pnl < 0 ? 'v2-short' : ''}`}
                        style={{ fontWeight: 600 }}
                      >
                        {formatUsd(pnl)}
                      </span>
                      {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </div>
                  </div>

                  {expanded && (
                    <div className="v2-trade-detail">
                      <div className="v2-form-grid" style={{ marginBottom: 10 }}>
                        <div>
                          <span className="v2-hint">Entry → Exit</span>
                          <div className="v2-mono" style={{ fontSize: 13 }}>
                            {t.entry_price ?? '—'} → {t.exit_price ?? '—'}
                          </div>
                        </div>
                        <div>
                          <span className="v2-hint">Size</span>
                          <div className="v2-mono" style={{ fontSize: 13 }}>
                            {t.size_usd ? `$${t.size_usd}` : '—'} ({t.size_btc ?? '—'} BTC)
                          </div>
                        </div>
                        <div>
                          <span className="v2-hint">Stop / Target</span>
                          <div className="v2-mono" style={{ fontSize: 13 }}>
                            {t.stop_loss ?? '—'} / {t.target_price ?? '—'}
                          </div>
                        </div>
                        <div>
                          <span className="v2-hint">Planned Risk / R</span>
                          <div className="v2-mono" style={{ fontSize: 13 }}>
                            {risk !== null ? `$${risk.toFixed(2)}` : '—'} ·{' '}
                            {formatRMultiple(realizedR)}
                          </div>
                        </div>
                        <div>
                          <span className="v2-hint">MAE / MFE</span>
                          <div className="v2-mono" style={{ fontSize: 13 }}>
                            {t.mae_price ?? '—'} ({maePct ?? '—'}%) / {t.mfe_price ?? '—'} (
                            {mfePct ?? '—'}%)
                          </div>
                        </div>
                        <div>
                          <span className="v2-hint">Hold Time · Fees</span>
                          <div className="v2-mono" style={{ fontSize: 13 }}>
                            {formatHoldMinutes(computeHoldMinutes(t))} · ${t.fees ?? 0}
                          </div>
                        </div>
                      </div>

                      {(t.locations?.length > 0 || t.triggers?.length > 0) && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                          {(t.locations || []).map((l) => (
                            <span className="v2-pill" key={`loc-${l}`}>
                              {l}
                            </span>
                          ))}
                          {(t.triggers || []).map((tr) => (
                            <span className="v2-pill v2-pill-accent" key={`trig-${tr}`}>
                              {tr}
                            </span>
                          ))}
                        </div>
                      )}

                      {t.thoughts_on_entry && (
                        <p className="v2-muted" style={{ margin: '5px 0' }}>
                          <strong>Thoughts on entry:</strong> {t.thoughts_on_entry}
                        </p>
                      )}
                      {t.management && (
                        <p className="v2-muted" style={{ margin: '5px 0' }}>
                          <strong>Management:</strong> {t.management}
                        </p>
                      )}
                      {t.comments && (
                        <p className="v2-muted" style={{ margin: '5px 0' }}>
                          <strong>Comments:</strong> {t.comments}
                        </p>
                      )}

                      {allScreenshotKeys.length > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 8,
                            marginTop: 12,
                          }}
                        >
                          <span className="v2-hint">
                            Screenshots ({allScreenshotKeys.length}) · Entry → During → After
                          </span>
                          <button
                            type="button"
                            className="v2-btn v2-btn-sm"
                            disabled={resolvedScreenshotCount < allScreenshotKeys.length}
                            onClick={() => handleOpenAllScreenshots(t)}
                          >
                            <ExternalLink size={13} />
                            {resolvedScreenshotCount < allScreenshotKeys.length
                              ? `Loading (${resolvedScreenshotCount}/${allScreenshotKeys.length})…`
                              : `Open all screenshots (${allScreenshotKeys.length})`}
                          </button>
                        </div>
                      )}

                      {popupWarning && (
                        <div className="v2-alert v2-alert-info" style={{ marginTop: 8, marginBottom: 0 }}>
                          {popupWarning}
                        </div>
                      )}

                      {['entry', 'during', 'after'].map((section) => {
                        const keys = t.screenshots?.[section] || []
                        if (!keys.length) return null
                        return (
                          <div key={section} style={{ marginTop: 10 }}>
                            <div className="v2-hint" style={{ textTransform: 'capitalize' }}>
                              {section} screenshots
                            </div>
                            <div className="v2-thumb-grid">
                              {keys.map((k) =>
                                urlMap[k] ? (
                                  <div className="v2-thumb" key={k}>
                                    <a href={urlMap[k]} target="_blank" rel="noreferrer">
                                      <img src={urlMap[k]} alt={`${section} screenshot`} />
                                    </a>
                                  </div>
                                ) : null
                              )}
                            </div>
                          </div>
                        )
                      })}

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                        <button
                          type="button"
                          className="v2-btn v2-btn-sm"
                          onClick={() => {
                            setEditingTrade(t)
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }}
                        >
                          <Edit2 size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="v2-btn v2-btn-danger v2-btn-sm"
                          onClick={() => handleDelete(t)}
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
