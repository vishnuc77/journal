import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  computeAnalytics,
  filterTradesByUtcPeriod,
  getUtcPeriodBounds,
  shiftUtcCursor,
} from '../../lib/v2/analytics'
import { formatHoldMinutes, formatRMultiple, formatUsd } from '../../lib/v2/tradeMath'
import { EquityCurveV2, MaeMfeScatter } from '../../components/v2/ChartsV2'

const DURATIONS = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'quarter', label: 'Quarter' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All time' },
]

function StatCard({ label, value, sub, tone }) {
  return (
    <div className="v2-stat-card">
      <div className="v2-stat-label">{label}</div>
      <div className={`v2-stat-value ${tone ? `v2-${tone}` : ''}`}>{value}</div>
      {sub && <div className="v2-stat-sub">{sub}</div>}
    </div>
  )
}

function BreakdownTable({ title, rows, note }) {
  return (
    <div className="v2-card">
      <div className="v2-section-title" style={{ marginBottom: note ? 4 : 10 }}>
        <span>{title}</span>
      </div>
      {note && (
        <p className="v2-hint" style={{ margin: '0 0 10px' }}>
          {note}
        </p>
      )}
      {!rows || rows.length === 0 ? (
        <p className="v2-muted">No data for this period.</p>
      ) : (
        <div className="v2-table-wrap">
          <table className="v2-table">
            <thead>
              <tr>
                <th>Group</th>
                <th>Trades</th>
                <th>W / L</th>
                <th>Win %</th>
                <th>Avg PnL</th>
                <th>Total PnL</th>
                <th>PF</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td>
                    <strong>{r.label}</strong>
                  </td>
                  <td className="v2-mono">{r.count}</td>
                  <td className="v2-mono">
                    <span className="v2-long">{r.wins}</span> /{' '}
                    <span className="v2-short">{r.losses}</span>
                  </td>
                  <td className="v2-mono">{r.winRate !== null ? `${r.winRate}%` : '—'}</td>
                  <td className={`v2-mono ${r.avgPnl > 0 ? 'v2-long' : r.avgPnl < 0 ? 'v2-short' : ''}`}>
                    {formatUsd(r.avgPnl)}
                  </td>
                  <td className={`v2-mono ${r.totalPnl > 0 ? 'v2-long' : r.totalPnl < 0 ? 'v2-short' : ''}`}>
                    {formatUsd(r.totalPnl)}
                  </td>
                  <td className="v2-mono">
                    {r.profitFactor === Infinity
                      ? '∞'
                      : r.profitFactor !== null
                        ? r.profitFactor.toFixed(2)
                        : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function AnalyticsPage({
  trades,
  dailyContextMap,
  minSampleSize,
  onChangeMinSampleSize,
  loading,
}) {
  const [duration, setDuration] = useState('month')
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date()
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  })
  const [breakdownTab, setBreakdownTab] = useState('setup')

  const periodBounds = useMemo(
    () => getUtcPeriodBounds(duration, cursorDate),
    [duration, cursorDate]
  )

  const filteredTrades = useMemo(
    () => filterTradesByUtcPeriod(trades, duration, cursorDate),
    [trades, duration, cursorDate]
  )

  const data = useMemo(
    () =>
      computeAnalytics({
        trades: filteredTrades,
        dailyContextMap,
        minSampleSize,
      }),
    [filteredTrades, dailyContextMap, minSampleSize]
  )

  const { profitability, performance, equityCurve, breakdowns, leaks, byExitReason, holdTime, maeMfe, heatmaps } =
    data

  const showDayExtremes = duration !== 'day'
  const showWeekExtremes = ['month', 'quarter', 'year', 'all'].includes(duration)

  return (
    <div>
      <div className="v2-page-header">
        <div>
          <h1>Analytics</h1>
          <p className="v2-muted">
            {periodBounds.label} (UTC) · {filteredTrades.length} trade
            {filteredTrades.length === 1 ? '' : 's'}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div className="v2-segmented">
            {DURATIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                className={duration === d.id ? 'active' : ''}
                onClick={() => setDuration(d.id)}
              >
                {d.label}
              </button>
            ))}
          </div>

          {duration !== 'all' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="v2-icon-btn"
                onClick={() => setCursorDate((c) => shiftUtcCursor(duration, c, -1))}
              >
                <ChevronLeft size={16} />
              </button>
              <span className="v2-mono" style={{ minWidth: 155, textAlign: 'center', fontSize: 13 }}>
                {periodBounds.label}
              </span>
              <button
                type="button"
                className="v2-icon-btn"
                onClick={() => setCursorDate((c) => shiftUtcCursor(duration, c, 1))}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>

      {loading && <p className="v2-muted">Loading analytics…</p>}

      {/* 1. Profitability */}
      <section className="v2-section">
        <div className="v2-section-title">
          <span>1. Profitability</span>
          <span
            className={`v2-pill ${
              profitability.totalPnl > 0
                ? 'v2-pill-long'
                : profitability.totalPnl < 0
                  ? 'v2-pill-short'
                  : ''
            }`}
          >
            {profitability.status}
          </span>
        </div>

        <div className="v2-stat-grid">
          <StatCard
            label="Net PnL"
            value={formatUsd(profitability.totalPnl)}
            tone={profitability.totalPnl > 0 ? 'long' : profitability.totalPnl < 0 ? 'short' : undefined}
            sub={`${performance.wins}W / ${performance.losses}L / ${performance.breakevens}BE`}
          />
          {showDayExtremes && (
            <>
              <StatCard
                label="Avg Day PnL"
                value={formatUsd(profitability.dayStats.avgPnl)}
                tone={
                  profitability.dayStats.avgPnl > 0
                    ? 'long'
                    : profitability.dayStats.avgPnl < 0
                      ? 'short'
                      : undefined
                }
                sub={`${profitability.dayStats.greenCount} green / ${profitability.dayStats.redCount} red days`}
              />
              <StatCard
                label="Best Day"
                value={formatUsd(profitability.dayStats.best?.pnl ?? null)}
                tone="long"
                sub={profitability.dayStats.best?.key || '—'}
              />
              <StatCard
                label="Worst Day"
                value={formatUsd(profitability.dayStats.worst?.pnl ?? null)}
                tone="short"
                sub={profitability.dayStats.worst?.key || '—'}
              />
            </>
          )}
          {showWeekExtremes && (
            <>
              <StatCard
                label="Avg Week PnL"
                value={formatUsd(profitability.weekStats.avgPnl)}
                tone={
                  profitability.weekStats.avgPnl > 0
                    ? 'long'
                    : profitability.weekStats.avgPnl < 0
                      ? 'short'
                      : undefined
                }
                sub={`${profitability.weekStats.count} active weeks`}
              />
              <StatCard
                label="Best Week"
                value={formatUsd(profitability.weekStats.best?.pnl ?? null)}
                tone="long"
                sub={profitability.weekStats.best ? `Wk of ${profitability.weekStats.best.key}` : '—'}
              />
              <StatCard
                label="Worst Week"
                value={formatUsd(profitability.weekStats.worst?.pnl ?? null)}
                tone="short"
                sub={profitability.weekStats.worst ? `Wk of ${profitability.weekStats.worst.key}` : '—'}
              />
            </>
          )}
          <StatCard
            label="Best Trade"
            value={formatUsd(profitability.bestTrade?.pnl ?? null)}
            tone="long"
            sub={profitability.bestTrade?.setup || profitability.bestTrade?.trade_day || '—'}
          />
          <StatCard
            label="Worst Trade"
            value={formatUsd(profitability.worstTrade?.pnl ?? null)}
            tone="short"
            sub={profitability.worstTrade?.setup || profitability.worstTrade?.trade_day || '—'}
          />
        </div>
      </section>

      {/* 2. Core Performance Metrics */}
      <section className="v2-section">
        <div className="v2-section-title">
          <span>2. Performance Metrics</span>
          {performance.totalR !== null && (
            <span className="v2-muted v2-mono" style={{ fontSize: 12 }}>
              R-multiple: {formatRMultiple(performance.totalR)} (avg {formatRMultiple(performance.avgR)})
            </span>
          )}
        </div>
        <div className="v2-stat-grid">
          <StatCard
            label="Win Rate"
            value={performance.winRate !== null ? `${performance.winRate}%` : '—'}
            sub={`${performance.closedCount} closed trades`}
          />
          <StatCard
            label="Expectancy / Trade"
            value={formatUsd(performance.expectancy)}
            tone={performance.expectancy > 0 ? 'long' : performance.expectancy < 0 ? 'short' : undefined}
          />
          <StatCard label="Average Win" value={formatUsd(performance.avgWin)} tone="long" />
          <StatCard label="Average Loss" value={formatUsd(performance.avgLoss)} tone="short" />
          <StatCard
            label="Avg Win / Avg Loss"
            value={performance.avgWinLossRatio !== null ? `${performance.avgWinLossRatio}x` : '—'}
          />
          <StatCard
            label="Profit Factor"
            value={
              performance.profitFactor === Infinity
                ? '∞'
                : performance.profitFactor !== null
                  ? performance.profitFactor.toFixed(2)
                  : '—'
            }
          />
          <StatCard
            label="Max Drawdown"
            value={formatUsd(-performance.maxDrawdownUsd)}
            tone="short"
            sub="Peak-to-trough equity"
          />
          <StatCard
            label="Win / Loss Streaks"
            value={`${performance.longestWinStreak}W / ${performance.longestLossStreak}L`}
            sub={
              performance.currentStreak
                ? `Current: ${performance.currentStreak.count}${
                    performance.currentStreak.type === 'win' ? 'W' : 'L'
                  }`
                : '—'
            }
          />
        </div>
      </section>

      {/* 3. Equity Curve */}
      <section className="v2-section">
        <div className="v2-section-title">
          <span>3. Equity Curve</span>
        </div>
        <EquityCurveV2 points={equityCurve} />
      </section>

      {/* 4. Setup Edge Discovery & Breakdowns */}
      <section className="v2-section">
        <div className="v2-section-title" style={{ flexWrap: 'wrap' }}>
          <span>4. Edge Discovery — Setups, Grade, Mental State, Session &amp; Location</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label className="v2-muted" htmlFor="min-sample-input" style={{ fontSize: 12 }}>
              Min sample size:
            </label>
            <input
              id="min-sample-input"
              type="number"
              min={1}
              className="v2-input v2-mono"
              style={{ width: 68, padding: '4px 8px' }}
              value={minSampleSize}
              onChange={(e) => onChangeMinSampleSize(e.target.value)}
            />
          </div>
        </div>

        <div className="v2-form-grid-wide" style={{ marginBottom: 14 }}>
          <div className="v2-card">
            <div className="v2-section-title" style={{ marginBottom: 8 }}>
              <span className="v2-long">Do More Of (≥ {breakdowns.minSampleSize} trades)</span>
            </div>
            {breakdowns.doMoreOfSetups.length === 0 ? (
              <p className="v2-muted">
                No profitable setup with at least {breakdowns.minSampleSize} trades in this period yet.
              </p>
            ) : (
              breakdowns.doMoreOfSetups.map((s) => (
                <div
                  key={s.label}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '6px 0',
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <div>
                    <strong>{s.label}</strong>{' '}
                    <span className="v2-muted">
                      ({s.count} trades · {s.winRate}% WR)
                    </span>
                  </div>
                  <div className="v2-mono v2-long">
                    Avg {formatUsd(s.avgPnl)} · Total {formatUsd(s.totalPnl)}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="v2-card">
            <div className="v2-section-title" style={{ marginBottom: 8 }}>
              <span className="v2-short">Needs Fix (≥ {breakdowns.minSampleSize} trades)</span>
            </div>
            {breakdowns.needsFixSetups.length === 0 ? (
              <p className="v2-muted">
                No unprofitable setup with at least {breakdowns.minSampleSize} trades in this period.
              </p>
            ) : (
              breakdowns.needsFixSetups.map((s) => (
                <div
                  key={s.label}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '6px 0',
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <div>
                    <strong>{s.label}</strong>{' '}
                    <span className="v2-muted">
                      ({s.count} trades · {s.winRate}% WR)
                    </span>
                  </div>
                  <div className="v2-mono v2-short">
                    Avg {formatUsd(s.avgPnl)} · Total {formatUsd(s.totalPnl)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="v2-segmented" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          {[
            ['setup', 'Setup'],
            ['session', 'Session'],
            ['direction', 'Direction'],
            ['grade', 'Grade (S/A/B/C)'],
            ['mental', 'Mental (A/B/C/D)'],
            ['repeat', 'Would Repeat?'],
            ['location', 'Locations'],
            ['trigger', 'Triggers'],
            ['matrix', 'Location × Trigger'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={breakdownTab === id ? 'active' : ''}
              onClick={() => setBreakdownTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {breakdownTab === 'setup' && <BreakdownTable title="By Setup" rows={breakdowns.bySetup} />}
        {breakdownTab === 'session' && <BreakdownTable title="By Session" rows={breakdowns.bySession} />}
        {breakdownTab === 'direction' && (
          <BreakdownTable title="By Direction" rows={breakdowns.byDirection} />
        )}
        {breakdownTab === 'grade' && <BreakdownTable title="By Setup Grade" rows={breakdowns.byGrade} />}
        {breakdownTab === 'mental' && (
          <BreakdownTable
            title="By Daily Mental State (How are you today)"
            rows={breakdowns.byMentalState}
            note="Joined from Daily Context for each trade's UTC day."
          />
        )}
        {breakdownTab === 'repeat' && (
          <BreakdownTable title="By Would Repeat?" rows={breakdowns.byWouldRepeat} />
        )}
        {breakdownTab === 'location' && (
          <BreakdownTable
            title="By Location"
            rows={breakdowns.byLocation}
            note="Trades with multiple locations contribute to each selected tag."
          />
        )}
        {breakdownTab === 'trigger' && (
          <BreakdownTable
            title="By Trigger"
            rows={breakdowns.byTrigger}
            note="Trades with multiple triggers contribute to each selected tag."
          />
        )}
        {breakdownTab === 'matrix' && (
          <BreakdownTable
            title="Location × Trigger Matrix"
            rows={breakdowns.locationTriggerMatrix}
          />
        )}
      </section>

      {/* 5. Behavioral Leaks */}
      <section className="v2-section">
        <div className="v2-section-title">
          <span>5. Behavioral Leaks (Missed &amp; Extra Lost PnL)</span>
        </div>
        <div className="v2-form-grid-wide">
          <StatCard
            label="Roundtripped Trades (SL Hit + Roundtripped)"
            value={`${leaks.roundtripped.count} trades`}
            tone={leaks.roundtripped.count > 0 ? 'short' : undefined}
            sub={`Missed PnL (from MFE): ${formatUsd(leaks.roundtripped.missedPnl)} (MFE peak ${formatUsd(
              leaks.roundtripped.mfePotentialPnl
            )})${leaks.roundtripped.missingMfeCount ? ` · ${leaks.roundtripped.missingMfeCount} missing MFE` : ''}`}
          />
          <StatCard
            label="Early Exits Out of Fear"
            value={`${leaks.fearExits.count} trades`}
            tone={leaks.fearExits.count > 0 ? 'short' : undefined}
            sub={`Missed PnL (to Target): ${formatUsd(leaks.fearExits.missedPnl)}${
              leaks.fearExits.skippedNoTargetCount
                ? ` · ${leaks.fearExits.skippedNoTargetCount} skipped (no valid target > exit)`
                : ''
            }`}
          />
          <StatCard
            label="Held Past Stop"
            value={`${leaks.heldPastStop.count} trades`}
            tone={leaks.heldPastStop.count > 0 ? 'short' : undefined}
            sub={`Extra Loss Beyond SL: ${formatUsd(-leaks.heldPastStop.extraLoss)}${
              leaks.heldPastStop.missingStopCount
                ? ` · ${leaks.heldPastStop.missingStopCount} without valid SL comparison`
                : ''
            }`}
          />
        </div>
      </section>

      {/* 6. Exit Reasons & 7. Hold Time */}
      <section className="v2-section">
        <div className="v2-form-grid-wide">
          <BreakdownTable title="6. Exit Reasons & Timings" rows={byExitReason} />
          <div className="v2-card">
            <div className="v2-section-title">
              <span>7. Hold Time Analysis</span>
            </div>
            <div className="v2-stat-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              <StatCard label="Average Hold" value={formatHoldMinutes(holdTime.avgMinutes)} />
              <StatCard label="Median Hold" value={formatHoldMinutes(holdTime.medianMinutes)} />
              <StatCard
                label="Avg Hold (Wins)"
                value={formatHoldMinutes(holdTime.avgWinMinutes)}
                tone="long"
              />
              <StatCard
                label="Avg Hold (Losses)"
                value={formatHoldMinutes(holdTime.avgLossMinutes)}
                tone="short"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 8. MAE/MFE Efficiency & Heatmaps */}
      <section className="v2-section">
        <div className="v2-section-title">
          <span>8. MAE / MFE Efficiency &amp; Time Heatmaps</span>
        </div>

        <div className="v2-stat-grid" style={{ marginBottom: 14 }}>
          <StatCard
            label="Avg MAE % (Wins)"
            value={maeMfe.avgWinMaePct !== null ? `${maeMfe.avgWinMaePct}%` : '—'}
          />
          <StatCard
            label="Avg MAE % (Losses)"
            value={maeMfe.avgLossMaePct !== null ? `${maeMfe.avgLossMaePct}%` : '—'}
            tone="short"
          />
          <StatCard
            label="Avg MFE % (Wins)"
            value={maeMfe.avgWinMfePct !== null ? `${maeMfe.avgWinMfePct}%` : '—'}
            tone="long"
          />
          <StatCard
            label="Avg MFE % (Losses)"
            value={maeMfe.avgLossMfePct !== null ? `${maeMfe.avgLossMfePct}%` : '—'}
          />
          <StatCard
            label="MFE Capture Efficiency (Wins)"
            value={
              maeMfe.avgCaptureEfficiencyPct !== null
                ? `${maeMfe.avgCaptureEfficiencyPct}%`
                : '—'
            }
            sub="Avg Actual PnL / MFE PnL"
          />
        </div>

        <MaeMfeScatter points={maeMfe.scatterPoints} />

        <div className="v2-form-grid-wide" style={{ marginTop: 14 }}>
          <div className="v2-card">
            <div className="v2-section-title">
              <span className="v2-muted">Day of Week (UTC)</span>
            </div>
            <div className="v2-heatmap-grid">
              {heatmaps.byDayOfWeek.map((d) => (
                <div className="v2-heatmap-cell" key={d.label}>
                  <div style={{ fontWeight: 600 }}>{d.label}</div>
                  <div className="v2-muted">{d.count}t · {d.winRate ?? '—'}%</div>
                  <div className={`v2-mono ${d.totalPnl > 0 ? 'v2-long' : d.totalPnl < 0 ? 'v2-short' : ''}`}>
                    {formatUsd(d.totalPnl)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="v2-card">
            <div className="v2-section-title">
              <span className="v2-muted">Hour of Entry (UTC, active hours)</span>
            </div>
            <div className="v2-heatmap-grid">
              {heatmaps.byHourUtc
                .filter((h) => h.count > 0)
                .map((h) => (
                  <div className="v2-heatmap-cell" key={h.label}>
                    <div className="v2-mono" style={{ fontWeight: 600 }}>
                      {h.label}
                    </div>
                    <div className="v2-muted">{h.count}t · {h.winRate ?? '—'}%</div>
                    <div className={`v2-mono ${h.totalPnl > 0 ? 'v2-long' : h.totalPnl < 0 ? 'v2-short' : ''}`}>
                      {formatUsd(h.totalPnl)}
                    </div>
                  </div>
                ))}
              {heatmaps.byHourUtc.every((h) => h.count === 0) && (
                <span className="v2-muted">No hourly data yet.</span>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
