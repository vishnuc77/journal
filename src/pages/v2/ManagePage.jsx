import { useMemo, useState } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { supabase } from '../../supabaseClient'

const CATEGORIES = [
  { id: 'setup', label: 'Setups', placeholder: 'e.g. Reversion, Breakout...' },
  { id: 'location', label: 'Locations', placeholder: 'e.g. DVAH, pWVWAP, 1dr...' },
  { id: 'trigger', label: 'Triggers', placeholder: 'e.g. tick structure, CVD divergence...' },
  { id: 'exit_reason', label: 'Reasons for Exit', placeholder: 'e.g. Target reached, Early TP - fear...' },
]

export default function ManagePage({ manageOptions, onRefresh }) {
  const [activeCat, setActiveCat] = useState('setup')
  const [newLabel, setNewLabel] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const activeItems = useMemo(
    () => manageOptions.filter((o) => o.category === activeCat && o.is_active),
    [manageOptions, activeCat]
  )

  const archivedItems = useMemo(
    () => manageOptions.filter((o) => o.category === activeCat && !o.is_active),
    [manageOptions, activeCat]
  )

  const currentMeta = CATEGORIES.find((c) => c.id === activeCat)

  async function handleAdd(e) {
    e.preventDefault()
    const label = newLabel.trim()
    if (!label) return
    setSaving(true)
    setError('')

    const existing = manageOptions.find(
      (o) => o.category === activeCat && o.label.toLowerCase() === label.toLowerCase()
    )

    let dbErr = null
    if (existing) {
      if (existing.is_active) {
        setSaving(false)
        setError(`"${existing.label}" already exists in ${currentMeta.label}.`)
        return
      }
      const res = await supabase
        .from('v2_manage_options')
        .update({ is_active: true, label })
        .eq('id', existing.id)
      dbErr = res.error
    } else {
      const maxSort = activeItems.reduce((m, o) => Math.max(m, o.sort_order ?? 0), 0)
      const res = await supabase.from('v2_manage_options').insert({
        category: activeCat,
        label,
        sort_order: maxSort + 1,
        is_active: true,
      })
      dbErr = res.error
    }

    setSaving(false)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    setNewLabel('')
    onRefresh()
  }

  async function handleSoftDelete(opt) {
    setError('')
    const { error: dbErr } = await supabase
      .from('v2_manage_options')
      .update({ is_active: false })
      .eq('id', opt.id)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    onRefresh()
  }

  async function handleRestore(opt) {
    setError('')
    const { error: dbErr } = await supabase
      .from('v2_manage_options')
      .update({ is_active: true })
      .eq('id', opt.id)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    onRefresh()
  }

  return (
    <div style={{ maxWidth: 880 }}>
      <div className="v2-page-header">
        <div>
          <h1>Manage Trade Options</h1>
          <p className="v2-muted">
            Add or remove dropdown options. Removed options are hidden from new trades while
            preserving historical trades and analytics.
          </p>
        </div>
      </div>

      <div className="v2-segmented v2-section" style={{ flexWrap: 'wrap' }}>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className={activeCat === c.id ? 'active' : ''}
            onClick={() => {
              setActiveCat(c.id)
              setError('')
            }}
          >
            {c.label}
          </button>
        ))}
      </div>

      {error && <div className="v2-alert v2-alert-error">{error}</div>}

      <form
        onSubmit={handleAdd}
        className="v2-card v2-section"
        style={{ display: 'flex', gap: 10, alignItems: 'center' }}
      >
        <input
          type="text"
          className="v2-input"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder={currentMeta?.placeholder}
        />
        <button type="submit" className="v2-btn v2-btn-primary" disabled={saving}>
          <Plus size={15} /> Add
        </button>
      </form>

      <div className="v2-card v2-section">
        <div className="v2-section-title">
          <span>
            Active {currentMeta?.label} ({activeItems.length})
          </span>
        </div>

        {activeItems.length === 0 ? (
          <p className="v2-muted">No active options in this category.</p>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {activeItems.map((opt) => (
              <div
                key={opt.id}
                className="v2-pill"
                style={{ padding: '6px 10px', gap: 8, fontSize: 13 }}
              >
                <span>{opt.label}</span>
                <button
                  type="button"
                  onClick={() => handleSoftDelete(opt)}
                  title={`Remove "${opt.label}"`}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--short)',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {archivedItems.length > 0 && (
        <div className="v2-card">
          <div className="v2-section-title">
            <span className="v2-muted">Archived ({archivedItems.length})</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {archivedItems.map((opt) => (
              <div
                key={opt.id}
                className="v2-pill"
                style={{ padding: '6px 10px', gap: 8, fontSize: 12.5, opacity: 0.75 }}
              >
                <span>{opt.label}</span>
                <button
                  type="button"
                  onClick={() => handleRestore(opt)}
                  title={`Restore "${opt.label}"`}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--long)',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <RotateCcw size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
