import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Edit2, ExternalLink, FileUp, Plus, Trash2, X } from 'lucide-react'
import { supabase } from '../../supabaseClient'
import { parseV2Csv } from '../../lib/v2/csvImportV2'
import {
  collectTradeScreenshotKeys,
  deleteR2Images,
  openUrlsInNewTabs,
  resolveR2ImageUrls,
} from '../../lib/v2/r2Client'
import { formatUtcTime } from '../../lib/v2/sessions'
import { computeTradePnl, formatHoldMinutes, computeHoldMinutes, formatUsd } from '../../lib/v2/tradeMath'
import R2ImageField from './R2ImageField'
import TradeFormV2 from './TradeFormV2'

function buildContextState(existing) {
  return {
    economic_events: existing?.economic_events || '',
    how_are_you: existing?.how_are_you || '',
    asia_context: existing?.asia_context || '',
    london_context: existing?.london_context || '',
    ny_context: existing?.ny_context || '',
    was_context_accurate: existing?.was_context_accurate || '',
    screenshots: Array.isArray(existing?.screenshots) ? existing.screenshots : [],
  }
}

export default function DayJournalModal({
  tradeDay,
  existingContext,
  dayTrades,
  optionsByCat,
  onClose,
  onRefresh,
}) {
  const [ctx, setCtx] = useState(() => buildContextState(existingContext))
  const [savingCtx, setSavingCtx] = useState(false)
  const [ctxMessage, setCtxMessage] = useState('')
  const [error, setError] = useState('')
  const [importNote, setImportNote] = useState('')

  const [showTradeForm, setShowTradeForm] = useState(false)
  const [editingTrade, setEditingTrade] = useState(null)
  const [savingTrade, setSavingTrade] = useState(false)
  const [expandedId, setExpandedId] = useState(null)
  const [popupWarning, setPopupWarning] = useState('')
  const [urlMap, setUrlMap] = useState({})

  const lighterRef = useRef(null)
  const txflowRef = useRef(null)

  useEffect(() => {
    setCtx(buildContextState(existingContext))
  }, [tradeDay, existingContext])

  useEffect(() => {
    setPopupWarning('')
  }, [expandedId, tradeDay])

  function handleOpenAllScreenshots(trade) {
    const keys = collectTradeScreenshotKeys(trade)
    const urls = keys.map((k) => urlMap[k]).filter(Boolean)
    if (!urls.length) return

    const blocked = openUrlsInNewTabs(urls)
    if (blocked > 0) {
      setPopupWarning(
        `Browser blocked ${blocked} screenshot tab(s). Allow pop-ups for this site in your browser's address bar to open all screenshots at once.`
      )
    } else {
      setPopupWarning('')
    }
  }

  useEffect(() => {
    const keys = dayTrades.flatMap((t) => collectTradeScreenshotKeys(t))
    if (!keys.length) return
    resolveR2ImageUrls(keys)
      .then((urls) => setUrlMap((prev) => ({ ...prev, ...urls })))
      .catch(() => {})
  }, [dayTrades])

  async function handleSaveContext(e) {
    e.preventDefault()
    setSavingCtx(true)
    setError('')
    setCtxMessage('')

    const payload = {
      trade_day: tradeDay,
      economic_events: ctx.economic_events.trim() || null,
      how_are_you: ctx.how_are_you || null,
      asia_context: ctx.asia_context.trim() || null,
      london_context: ctx.london_context.trim() || null,
      ny_context: ctx.ny_context.trim() || null,
      was_context_accurate: ctx.was_context_accurate.trim() || null,
      screenshots: ctx.screenshots,
    }

    const { error: dbErr } = await supabase
      .from('v2_daily_contexts')
      .upsert(payload, { onConflict: 'trade_day' })

    setSavingCtx(false)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    setCtxMessage('Daily context saved.')
    onRefresh()
  }

  async function handleSaveTrade(payload) {
    setSavingTrade(true)
    setError('')
    const { id, ...fields } = payload
    const res = id
      ? await supabase.from('v2_trades').update(fields).eq('id', id)
      : await supabase.from('v2_trades').insert(fields)
    setSavingTrade(false)
    if (res.error) {
      setError(res.error.message)
      return
    }
    setShowTradeForm(false)
    setEditingTrade(null)
    onRefresh()
  }

  async function handleDeleteTrade(trade) {
    if (!confirm('Delete this trade and its screenshots?')) return
    setError('')
    const keys = collectTradeScreenshotKeys(trade)
    const { error: dbErr } = await supabase.from('v2_trades').delete().eq('id', trade.id)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    if (keys.length) {
      deleteR2Images(keys).catch(() => {})
    }
    onRefresh()
  }

  async function handleCsvImport(file, source) {
    if (!file) return
    setError('')
    setImportNote('')
    try {
      const text = await file.text()
      const { trades, ignoredNonBtcCount, orphanClose, trailingOpen } = parseV2Csv(text, source)
      if (!trades.length) {
        const extra = ignoredNonBtcCount
          ? ` (${ignoredNonBtcCount} non-BTC trade(s) ignored)`
          : ''
        setError(`No complete BTC trades found in this ${source} CSV.${extra}`)
        return
      }

      const { error: dbErr } = await supabase.from('v2_trades').insert(trades)
      if (dbErr) {
        setError(dbErr.message)
        return
      }

      const notes = [`Imported ${trades.length} BTC trade${trades.length === 1 ? '' : 's'} from ${source}.`]
      if (ignoredNonBtcCount > 0) {
        notes.push(`Ignored ${ignoredNonBtcCount} non-BTC trade(s) (v2 supports BTC only).`)
      }
      const otherDays = [...new Set(trades.map((t) => t.trade_day).filter((d) => d !== tradeDay))]
      if (otherDays.length > 0) {
        notes.push(`Note: imported trade(s) belong to UTC date(s): ${otherDays.join(', ')}.`)
      }
      if (orphanClose) notes.push('Skipped close-only fill(s) without an open in CSV.')
      if (trailingOpen) notes.push('Skipped still-open fill(s) without a close in CSV.')

      setImportNote(notes.join(' '))
      onRefresh()
    } catch (err) {
      setError(err.message || `Failed to import ${source} CSV`)
    }
  }

  const dayPnl = dayTrades.reduce((s, t) => s + (computeTradePnl(t) || 0), 0)

  return (
    <div className="v2-modal-backdrop" onClick={onClose}>
      <div className="v2-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="v2-page-header" style={{ marginBottom: 16 }}>
          <div>
            <h1>{tradeDay} (UTC)</h1>
            <p className="v2-muted">
              {dayTrades.length} trade{dayTrades.length === 1 ? '' : 's'} ·{' '}
              <span className={dayPnl > 0 ? 'v2-long' : dayPnl < 0 ? 'v2-short' : ''}>
                {formatUsd(dayPnl)}
              </span>
            </p>
          </div>
          <button type="button" className="v2-icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {error && <div className="v2-alert v2-alert-error">{error}</div>}
        {importNote && <div className="v2-alert v2-alert-info">{importNote}</div>}

        {/* Section 1: Daily Context */}
        <form className="v2-card v2-section" onSubmit={handleSaveContext}>
          <div className="v2-section-title">
            <span>Daily Context</span>
            {ctxMessage && <span className="v2-long v2-hint">{ctxMessage}</span>}
          </div>

          <div className="v2-form-grid-wide">
            <div className="v2-field">
              <label>Economic Events</label>
              <input
                type="text"
                value={ctx.economic_events}
                onChange={(e) => setCtx((p) => ({ ...p, economic_events: e.target.value }))}
                placeholder="e.g. CPI, FOMC, Powell speech, None"
              />
            </div>

            <div className="v2-field">
              <label>How are you today?</label>
              <select
                value={ctx.how_are_you}
                onChange={(e) => setCtx((p) => ({ ...p, how_are_you: e.target.value }))}
              >
                <option value="">Select state</option>
                <option value="A">A — Sharp / Rested / Focused</option>
                <option value="B">B — Normal</option>
                <option value="C">C — Tired / Distracted</option>
                <option value="D">D — Tilted / Unwell (Avoid risk)</option>
              </select>
            </div>
          </div>

          <div className="v2-form-grid-wide" style={{ marginTop: 12 }}>
            <div className="v2-field">
              <label>Asia Context</label>
              <textarea
                value={ctx.asia_context}
                onChange={(e) => setCtx((p) => ({ ...p, asia_context: e.target.value }))}
                placeholder="Asia range, levels, sentiment..."
              />
            </div>
            <div className="v2-field">
              <label>London Context</label>
              <textarea
                value={ctx.london_context}
                onChange={(e) => setCtx((p) => ({ ...p, london_context: e.target.value }))}
                placeholder="London sweep, trend, key levels..."
              />
            </div>
            <div className="v2-field">
              <label>NY Context</label>
              <textarea
                value={ctx.ny_context}
                onChange={(e) => setCtx((p) => ({ ...p, ny_context: e.target.value }))}
                placeholder="Pre-NYO / NY plan & narrative..."
              />
            </div>
            <div className="v2-field">
              <label>Was context accurate?</label>
              <textarea
                value={ctx.was_context_accurate}
                onChange={(e) => setCtx((p) => ({ ...p, was_context_accurate: e.target.value }))}
                placeholder="End-of-day review of your pre-market thesis..."
              />
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <R2ImageField
              label="Daily Context Screenshots"
              keys={ctx.screenshots}
              scope="context"
              tradeDay={tradeDay}
              maxImages={5}
              onChange={(keys) => setCtx((p) => ({ ...p, screenshots: keys }))}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="submit" className="v2-btn v2-btn-primary" disabled={savingCtx}>
              {savingCtx ? 'Saving…' : 'Save Daily Context'}
            </button>
          </div>
        </form>

        {/* Section 2: Daily Trades */}
        <div className="v2-section">
          <div className="v2-section-title" style={{ flexWrap: 'wrap' }}>
            <span>Trades ({dayTrades.length})</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="v2-btn v2-btn-sm"
                onClick={() => lighterRef.current?.click()}
              >
                <FileUp size={14} /> Import Lighter CSV
              </button>
              <input
                ref={lighterRef}
                type="file"
                accept=".csv"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleCsvImport(f, 'lighter')
                  e.target.value = ''
                }}
              />

              <button
                type="button"
                className="v2-btn v2-btn-sm"
                onClick={() => txflowRef.current?.click()}
              >
                <FileUp size={14} /> Import TxFlow CSV
              </button>
              <input
                ref={txflowRef}
                type="file"
                accept=".csv"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleCsvImport(f, 'txflow')
                  e.target.value = ''
                }}
              />

              <button
                type="button"
                className="v2-btn v2-btn-primary v2-btn-sm"
                onClick={() => {
                  setEditingTrade(null)
                  setShowTradeForm(true)
                }}
              >
                <Plus size={14} /> Add New Trade
              </button>
            </div>
          </div>

          {showTradeForm && (
            <TradeFormV2
              initialTrade={editingTrade}
              defaultDay={tradeDay}
              optionsByCat={optionsByCat}
              saving={savingTrade}
              onSave={handleSaveTrade}
              onCancel={() => {
                setShowTradeForm(false)
                setEditingTrade(null)
              }}
            />
          )}

          <div style={{ marginTop: 12 }}>
            {dayTrades.length === 0 && !showTradeForm && (
              <div className="v2-card v2-muted" style={{ textAlign: 'center', padding: 24 }}>
                No trades logged for {tradeDay} yet. Import a CSV or add one manually.
              </div>
            )}

            {dayTrades.map((t) => {
              const pnl = computeTradePnl(t)
              const expanded = expandedId === t.id
              const allKeys = collectTradeScreenshotKeys(t)
              const resolvedCount = allKeys.filter((k) => Boolean(urlMap[k])).length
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
                      <strong>{t.setup || 'Draft (needs review)'}</strong>
                      {t.grade && <span className="v2-pill v2-pill-accent">{t.grade}</span>}
                      {t.reason_for_exit && <span className="v2-muted">{t.reason_for_exit}</span>}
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
                          <span className="v2-hint">Hold Time</span>
                          <div className="v2-mono" style={{ fontSize: 13 }}>
                            {formatHoldMinutes(computeHoldMinutes(t))}
                          </div>
                        </div>
                        <div>
                          <span className="v2-hint">Stop / Target</span>
                          <div className="v2-mono" style={{ fontSize: 13 }}>
                            {t.stop_loss ?? '—'} / {t.target_price ?? '—'}
                          </div>
                        </div>
                      </div>

                      {(t.locations?.length > 0 || t.triggers?.length > 0) && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                          {(t.locations || []).map((l) => (
                            <span className="v2-pill" key={`l-${l}`}>
                              {l}
                            </span>
                          ))}
                          {(t.triggers || []).map((tr) => (
                            <span className="v2-pill v2-pill-accent" key={`t-${tr}`}>
                              {tr}
                            </span>
                          ))}
                        </div>
                      )}

                      {t.thoughts_on_entry && (
                        <p className="v2-muted" style={{ margin: '6px 0' }}>
                          <strong>Entry thoughts:</strong> {t.thoughts_on_entry}
                        </p>
                      )}
                      {t.management && (
                        <p className="v2-muted" style={{ margin: '6px 0' }}>
                          <strong>Management:</strong> {t.management}
                        </p>
                      )}
                      {t.comments && (
                        <p className="v2-muted" style={{ margin: '6px 0' }}>
                          <strong>Comments:</strong> {t.comments}
                        </p>
                      )}

                      {allKeys.length > 0 && (
                        <>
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
                              Screenshots ({allKeys.length}) · Entry → During → After
                            </span>
                            <button
                              type="button"
                              className="v2-btn v2-btn-sm"
                              disabled={resolvedCount < allKeys.length}
                              onClick={() => handleOpenAllScreenshots(t)}
                            >
                              <ExternalLink size={13} />
                              {resolvedCount < allKeys.length
                                ? `Loading (${resolvedCount}/${allKeys.length})…`
                                : `Open all screenshots (${allKeys.length})`}
                            </button>
                          </div>

                          {popupWarning && (
                            <div className="v2-alert v2-alert-info" style={{ marginTop: 8, marginBottom: 0 }}>
                              {popupWarning}
                            </div>
                          )}

                          {['entry', 'during', 'after'].map((section) => {
                            const sectionKeys = t.screenshots?.[section] || []
                            if (!sectionKeys.length) return null
                            return (
                              <div key={section} style={{ marginTop: 10 }}>
                                <div className="v2-hint" style={{ textTransform: 'capitalize' }}>
                                  {section} screenshots
                                </div>
                                <div className="v2-thumb-grid">
                                  {sectionKeys.map((k) =>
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
                        </>
                      )}

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                        <button
                          type="button"
                          className="v2-btn v2-btn-sm"
                          onClick={() => {
                            setEditingTrade(t)
                            setShowTradeForm(true)
                          }}
                        >
                          <Edit2 size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="v2-btn v2-btn-danger v2-btn-sm"
                          onClick={() => handleDeleteTrade(t)}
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
        </div>
      </div>
    </div>
  )
}
