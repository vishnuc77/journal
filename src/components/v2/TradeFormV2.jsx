import { useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { getSessionForUtcTimestamp, parseUtcTimestamp, toUtcDateKey, toUtcDatetimeInput } from '../../lib/v2/sessions'
import {
  computeMaePct,
  computeManualPnl,
  computeMfePct,
  computePlannedRiskUsd,
  computeRealizedR,
  deriveLinkedSize,
  formatRMultiple,
  formatUsd,
  toNum,
} from '../../lib/v2/tradeMath'
import R2ImageField from './R2ImageField'

function mergeHistoricalOption(options, currentVal) {
  const list = [...(options || [])]
  if (currentVal && !list.includes(currentVal)) {
    list.push(currentVal)
  }
  return list
}

function mergeHistoricalTags(options, currentTags) {
  const set = new Set(options || [])
  ;(currentTags || []).forEach((t) => {
    if (t) set.add(t)
  })
  return [...set]
}

function buildInitialState(initialTrade, defaultDay) {
  const entryDefault = defaultDay ? `${defaultDay}T12:00` : toUtcDatetimeInput(new Date())
  const entryInput = initialTrade?.entry_time ? toUtcDatetimeInput(initialTrade.entry_time) : entryDefault
  const exitInput = initialTrade?.exit_time ? toUtcDatetimeInput(initialTrade.exit_time) : ''
  const autoSession = getSessionForUtcTimestamp(entryInput)

  return {
    id: initialTrade?.id || null,
    entry_time: entryInput,
    exit_time: exitInput,
    session: initialTrade?.session || autoSession || 'NY',
    direction: initialTrade?.direction || 'Long',
    setup: initialTrade?.setup || '',
    grade: initialTrade?.grade || '',
    entry_price: initialTrade?.entry_price ?? '',
    exit_price: initialTrade?.exit_price ?? '',
    size_usd: initialTrade?.size_usd ?? '',
    size_btc: initialTrade?.size_btc ?? '',
    fees: initialTrade?.fees ?? 0,
    pnl: initialTrade?.pnl ?? '',
    stop_loss: initialTrade?.stop_loss ?? '',
    target_price: initialTrade?.target_price ?? '',
    mae_price: initialTrade?.mae_price ?? '',
    mfe_price: initialTrade?.mfe_price ?? '',
    locations: Array.isArray(initialTrade?.locations) ? initialTrade.locations : [],
    triggers: Array.isArray(initialTrade?.triggers) ? initialTrade.triggers : [],
    thoughts_on_entry: initialTrade?.thoughts_on_entry || '',
    management: initialTrade?.management || '',
    reason_for_exit: initialTrade?.reason_for_exit || '',
    roundtripped: Boolean(initialTrade?.roundtripped),
    would_repeat: initialTrade?.would_repeat || '',
    comments: initialTrade?.comments || '',
    screenshots: {
      entry: initialTrade?.screenshots?.entry || [],
      during: initialTrade?.screenshots?.during || [],
      after: initialTrade?.screenshots?.after || [],
    },
    import_source: initialTrade?.import_source || 'manual',
  }
}

export default function TradeFormV2({
  initialTrade,
  defaultDay,
  optionsByCat,
  saving,
  onSave,
  onCancel,
}) {
  const [form, setForm] = useState(() => buildInitialState(initialTrade, defaultDay))
  const [sessionManual, setSessionManual] = useState(Boolean(initialTrade?.session))
  const [pnlManual, setPnlManual] = useState(
    Boolean(initialTrade?.id && initialTrade?.pnl !== null && initialTrade?.pnl !== undefined) ||
      initialTrade?.import_source === 'txflow'
  )
  const [error, setError] = useState('')

  const setupOptions = useMemo(
    () => mergeHistoricalOption(optionsByCat?.setup, form.setup),
    [optionsByCat?.setup, form.setup]
  )
  const exitReasonOptions = useMemo(
    () => mergeHistoricalOption(optionsByCat?.exit_reason, form.reason_for_exit),
    [optionsByCat?.exit_reason, form.reason_for_exit]
  )
  const locationOptions = useMemo(
    () => mergeHistoricalTags(optionsByCat?.location, form.locations),
    [optionsByCat?.location, form.locations]
  )
  const triggerOptions = useMemo(
    () => mergeHistoricalTags(optionsByCat?.trigger, form.triggers),
    [optionsByCat?.trigger, form.triggers]
  )

  const tradeDay = toUtcDateKey(form.entry_time) || defaultDay || toUtcDateKey(new Date())

  const plannedRiskUsd = useMemo(
    () =>
      computePlannedRiskUsd({
        entryPrice: form.entry_price,
        stopLoss: form.stop_loss,
        sizeBtc: form.size_btc,
      }),
    [form.entry_price, form.stop_loss, form.size_btc]
  )

  const realizedR = useMemo(
    () =>
      computeRealizedR({
        direction: form.direction,
        entry_price: form.entry_price,
        exit_price: form.exit_price,
        size_btc: form.size_btc,
        fees: form.fees,
        pnl: form.pnl,
        stop_loss: form.stop_loss,
      }),
    [form]
  )

  const maePct = useMemo(
    () =>
      computeMaePct({
        direction: form.direction,
        entryPrice: form.entry_price,
        maePrice: form.mae_price,
      }),
    [form.direction, form.entry_price, form.mae_price]
  )

  const mfePct = useMemo(
    () =>
      computeMfePct({
        direction: form.direction,
        entryPrice: form.entry_price,
        mfePrice: form.mfe_price,
      }),
    [form.direction, form.entry_price, form.mfe_price]
  )

  function updateField(name, value) {
    setForm((prev) => {
      const next = { ...prev, [name]: value }

      if (name === 'entry_time' && !sessionManual) {
        next.session = getSessionForUtcTimestamp(value) || prev.session
      }

      if (name === 'size_usd' || name === 'size_btc' || name === 'entry_price') {
        const linked = deriveLinkedSize({
          sizeUsd: name === 'size_usd' ? value : prev.size_usd,
          sizeBtc: name === 'size_btc' ? value : prev.size_btc,
          entryPrice: name === 'entry_price' ? value : prev.entry_price,
          changedField: name,
        })
        next.size_usd = linked.sizeUsd
        next.size_btc = linked.sizeBtc
      }

      if (name === 'reason_for_exit' && value !== 'SL hit') {
        next.roundtripped = false
      }

      if (
        !pnlManual &&
        ['direction', 'entry_price', 'exit_price', 'size_usd', 'size_btc', 'fees'].includes(name)
      ) {
        const autoPnl = computeManualPnl({
          direction: next.direction,
          entryPrice: next.entry_price,
          exitPrice: next.exit_price,
          sizeBtc: next.size_btc,
          fees: next.fees,
        })
        next.pnl = autoPnl === null ? '' : String(autoPnl)
      }

      return next
    })
  }

  function recalculatePnl() {
    const autoPnl = computeManualPnl({
      direction: form.direction,
      entryPrice: form.entry_price,
      exitPrice: form.exit_price,
      sizeBtc: form.size_btc,
      fees: form.fees,
    })
    setPnlManual(false)
    setForm((prev) => ({ ...prev, pnl: autoPnl === null ? '' : String(autoPnl) }))
  }

  function toggleTag(field, tag) {
    setForm((prev) => {
      const cur = prev[field] || []
      const exists = cur.includes(tag)
      return {
        ...prev,
        [field]: exists ? cur.filter((x) => x !== tag) : [...cur, tag],
      }
    })
  }

  function handleSubmit(e) {
    e.preventDefault()
    setError('')
    const entryDt = parseUtcTimestamp(form.entry_time)
    if (!entryDt) {
      setError('Entry time (UTC) is required.')
      return
    }
    const exitDt = form.exit_time ? parseUtcTimestamp(form.exit_time) : null
    if (form.exit_time && !exitDt) {
      setError('Exit time (UTC) is invalid.')
      return
    }

    const payload = {
      id: form.id,
      trade_day: toUtcDateKey(entryDt),
      entry_time: entryDt.toISOString(),
      exit_time: exitDt ? exitDt.toISOString() : null,
      session: form.session || null,
      direction: form.direction,
      setup: form.setup || null,
      grade: form.grade || null,
      entry_price: toNum(form.entry_price),
      exit_price: toNum(form.exit_price),
      size_usd: toNum(form.size_usd),
      size_btc: toNum(form.size_btc),
      fees: toNum(form.fees) ?? 0,
      pnl: toNum(form.pnl),
      stop_loss: toNum(form.stop_loss),
      target_price: toNum(form.target_price),
      mae_price: toNum(form.mae_price),
      mfe_price: toNum(form.mfe_price),
      locations: form.locations,
      triggers: form.triggers,
      thoughts_on_entry: form.thoughts_on_entry.trim() || null,
      management: form.management.trim() || null,
      reason_for_exit: form.reason_for_exit || null,
      roundtripped: form.reason_for_exit === 'SL hit' ? Boolean(form.roundtripped) : false,
      would_repeat: form.would_repeat || null,
      comments: form.comments.trim() || null,
      screenshots: form.screenshots,
      import_source: form.import_source || 'manual',
    }
    onSave(payload)
  }

  return (
    <form className="v2-card" onSubmit={handleSubmit} style={{ marginTop: 14 }}>
      <div className="v2-section-title">
        <span>{form.id ? 'Edit BTC Trade' : 'New BTC Trade'}</span>
        <span className="v2-pill">UTC · {tradeDay}</span>
      </div>

      {error && <div className="v2-alert v2-alert-error">{error}</div>}

      <div className="v2-form-grid">
        <div className="v2-field">
          <label>Entry time (UTC)</label>
          <input
            type="datetime-local"
            required
            value={form.entry_time}
            onChange={(e) => updateField('entry_time', e.target.value)}
          />
          <span className="v2-hint">All times are stored &amp; grouped in UTC.</span>
        </div>

        <div className="v2-field">
          <label>Exit time (UTC)</label>
          <input
            type="datetime-local"
            value={form.exit_time}
            onChange={(e) => updateField('exit_time', e.target.value)}
          />
        </div>

        <div className="v2-field">
          <label>
            <span>Session</span>
            {sessionManual && (
              <button
                type="button"
                className="v2-btn v2-btn-sm"
                style={{ padding: '1px 6px', fontSize: 10 }}
                onClick={() => {
                  setSessionManual(false)
                  setForm((p) => ({
                    ...p,
                    session: getSessionForUtcTimestamp(p.entry_time) || p.session,
                  }))
                }}
              >
                Auto
              </button>
            )}
          </label>
          <select
            value={form.session}
            onChange={(e) => {
              setSessionManual(true)
              updateField('session', e.target.value)
            }}
          >
            <option value="Asia">Asia (00:00–05:59)</option>
            <option value="London">London (06:00–11:59)</option>
            <option value="Pre-NYO">Pre-NYO (12:00–NY open)</option>
            <option value="NY">NY (13:30/14:30–23:59)</option>
          </select>
          <span className="v2-hint">Auto-detected from UTC entry time (DST-aware).</span>
        </div>

        <div className="v2-field">
          <label>Direction</label>
          <select value={form.direction} onChange={(e) => updateField('direction', e.target.value)}>
            <option value="Long">Long</option>
            <option value="Short">Short</option>
          </select>
        </div>

        <div className="v2-field">
          <label>Setup</label>
          <select value={form.setup} onChange={(e) => updateField('setup', e.target.value)}>
            <option value="">Select setup</option>
            {setupOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="v2-field">
          <label>Grade</label>
          <select value={form.grade} onChange={(e) => updateField('grade', e.target.value)}>
            <option value="">Select grade</option>
            <option value="S">S</option>
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
        </div>

        <div className="v2-field">
          <label>Entry price ($)</label>
          <input
            type="number"
            step="any"
            value={form.entry_price}
            onChange={(e) => updateField('entry_price', e.target.value)}
            placeholder="e.g. 95200"
          />
        </div>

        <div className="v2-field">
          <label>Exit price ($)</label>
          <input
            type="number"
            step="any"
            value={form.exit_price}
            onChange={(e) => updateField('exit_price', e.target.value)}
            placeholder="e.g. 95850"
          />
        </div>

        <div className="v2-field">
          <label>Size (USD)</label>
          <input
            type="number"
            step="any"
            value={form.size_usd}
            onChange={(e) => updateField('size_usd', e.target.value)}
            placeholder="e.g. 10000"
          />
          <span className="v2-hint">Linked to BTC via Entry on manual edit (exact on CSV).</span>
        </div>

        <div className="v2-field">
          <label>Size (BTC)</label>
          <input
            type="number"
            step="any"
            value={form.size_btc}
            onChange={(e) => updateField('size_btc', e.target.value)}
            placeholder="e.g. 0.105"
          />
        </div>

        <div className="v2-field">
          <label>Fees ($)</label>
          <input
            type="number"
            step="any"
            value={form.fees}
            onChange={(e) => updateField('fees', e.target.value)}
          />
        </div>

        <div className="v2-field">
          <label>
            <span>PnL ($)</span>
            {pnlManual && (
              <button
                type="button"
                className="v2-btn v2-btn-sm"
                style={{ padding: '1px 6px', fontSize: 10 }}
                onClick={recalculatePnl}
                title="Recalculate from Entry, Exit, Size BTC, and Fees"
              >
                <RotateCcw size={10} /> Calc
              </button>
            )}
          </label>
          <input
            type="number"
            step="any"
            value={form.pnl}
            onChange={(e) => {
              setPnlManual(true)
              updateField('pnl', e.target.value)
            }}
            placeholder="Auto-calculated"
          />
          <span className="v2-hint">Auto-computed on manual entry; editable to override.</span>
        </div>

        <div className="v2-field">
          <label>
            <span>Stop loss (price)</span>
            {plannedRiskUsd !== null && (
              <span className="v2-mono">Risk: ${plannedRiskUsd.toFixed(2)}</span>
            )}
          </label>
          <input
            type="number"
            step="any"
            value={form.stop_loss}
            onChange={(e) => updateField('stop_loss', e.target.value)}
            placeholder="e.g. 94800"
          />
          <span className="v2-hint">
            Enter SL price. Used for Planned Risk ($)
            {realizedR !== null ? ` · ${formatRMultiple(realizedR)}` : ''}.
          </span>
        </div>

        <div className="v2-field">
          <label>Target price ($)</label>
          <input
            type="number"
            step="any"
            value={form.target_price}
            onChange={(e) => updateField('target_price', e.target.value)}
            placeholder="e.g. 96400"
          />
          <span className="v2-hint">Used to measure missed PnL on fear exits.</span>
        </div>

        <div className="v2-field">
          <label>
            <span>MAE (price)</span>
            {maePct !== null && <span className="v2-mono v2-short">{maePct}%</span>}
          </label>
          <input
            type="number"
            step="any"
            value={form.mae_price}
            onChange={(e) => updateField('mae_price', e.target.value)}
            placeholder="Worst price against you"
          />
          <span className="v2-hint">Price from chart; % shows adverse move from Entry.</span>
        </div>

        <div className="v2-field">
          <label>
            <span>MFE (price)</span>
            {mfePct !== null && <span className="v2-mono v2-long">{mfePct}%</span>}
          </label>
          <input
            type="number"
            step="any"
            value={form.mfe_price}
            onChange={(e) => updateField('mfe_price', e.target.value)}
            placeholder="Best price in your favor"
          />
          <span className="v2-hint">Price from chart; % shows favorable move from Entry.</span>
        </div>
      </div>

      {/* Multi-select Locations & Triggers */}
      <div className="v2-form-grid-wide" style={{ marginTop: 14 }}>
        <div className="v2-field">
          <label>Locations (multi-select)</label>
          <div className="v2-chip-picker">
            {locationOptions.map((loc) => (
              <button
                key={loc}
                type="button"
                className={`v2-chip ${form.locations.includes(loc) ? 'selected' : ''}`}
                onClick={() => toggleTag('locations', loc)}
              >
                {loc}
              </button>
            ))}
          </div>
        </div>

        <div className="v2-field">
          <label>Triggers (multi-select)</label>
          <div className="v2-chip-picker">
            {triggerOptions.map((trig) => (
              <button
                key={trig}
                type="button"
                className={`v2-chip ${form.triggers.includes(trig) ? 'selected' : ''}`}
                onClick={() => toggleTag('triggers', trig)}
              >
                {trig}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Exit & Reflection */}
      <div className="v2-form-grid-wide" style={{ marginTop: 14 }}>
        <div className="v2-field">
          <label>Reason for exit</label>
          <select
            value={form.reason_for_exit}
            onChange={(e) => updateField('reason_for_exit', e.target.value)}
          >
            <option value="">Select reason</option>
            {exitReasonOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <span className="v2-hint">
            Use &ldquo;Early TP - fear&rdquo; only when price actually went on to reach your Target price.
          </span>
        </div>

        {form.reason_for_exit === 'SL hit' && (
          <div className="v2-field">
            <label>Roundtripped?</label>
            <div style={{ display: 'flex', gap: 14, paddingTop: 6 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text)' }}>
                <input
                  type="radio"
                  name="roundtripped"
                  checked={form.roundtripped === true}
                  onChange={() => updateField('roundtripped', true)}
                  style={{ width: 'auto' }}
                />
                Yes
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text)' }}>
                <input
                  type="radio"
                  name="roundtripped"
                  checked={form.roundtripped === false}
                  onChange={() => updateField('roundtripped', false)}
                  style={{ width: 'auto' }}
                />
                No
              </label>
            </div>
            <span className="v2-hint">
              Mark Yes if the trade went well into profit before reversing to hit SL (uses MFE for missed PnL).
            </span>
          </div>
        )}

        <div className="v2-field">
          <label>Would repeat?</label>
          <select
            value={form.would_repeat}
            onChange={(e) => updateField('would_repeat', e.target.value)}
          >
            <option value="">Select</option>
            <option value="Yes">Yes</option>
            <option value="No">No</option>
            <option value="Unsure">Unsure</option>
          </select>
        </div>
      </div>

      {/* Textboxes */}
      <div className="v2-form-grid-wide" style={{ marginTop: 14 }}>
        <div className="v2-field">
          <label>Thoughts on entry</label>
          <textarea
            value={form.thoughts_on_entry}
            onChange={(e) => updateField('thoughts_on_entry', e.target.value)}
            placeholder="Why did you take this trade?"
          />
        </div>
        <div className="v2-field">
          <label>Management</label>
          <textarea
            value={form.management}
            onChange={(e) => updateField('management', e.target.value)}
            placeholder="How did you manage stops, adds, or partials?"
          />
        </div>
        <div className="v2-field">
          <label>Comments</label>
          <textarea
            value={form.comments}
            onChange={(e) => updateField('comments', e.target.value)}
            placeholder="Takeaways, execution notes, mistakes..."
          />
        </div>
      </div>

      {/* 3 Screenshot Sections */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16 }}>
        <R2ImageField
          label="Screenshots — Entry"
          keys={form.screenshots.entry}
          scope="trade"
          tradeDay={tradeDay}
          maxImages={5}
          onChange={(keys) =>
            setForm((p) => ({ ...p, screenshots: { ...p.screenshots, entry: keys } }))
          }
        />
        <R2ImageField
          label="Screenshots — During"
          keys={form.screenshots.during}
          scope="trade"
          tradeDay={tradeDay}
          maxImages={5}
          onChange={(keys) =>
            setForm((p) => ({ ...p, screenshots: { ...p.screenshots, during: keys } }))
          }
        />
        <R2ImageField
          label="Screenshots — After"
          keys={form.screenshots.after}
          scope="trade"
          tradeDay={tradeDay}
          maxImages={5}
          onChange={(keys) =>
            setForm((p) => ({ ...p, screenshots: { ...p.screenshots, after: keys } }))
          }
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
        <span className="v2-muted">
          {form.pnl !== '' && form.pnl != null ? `Preview PnL: ${formatUsd(Number(form.pnl))}` : ''}
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="v2-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="v2-btn v2-btn-primary" disabled={saving}>
            {saving ? 'Saving…' : form.id ? 'Update Trade' : 'Save Trade'}
          </button>
        </div>
      </div>
    </form>
  )
}
