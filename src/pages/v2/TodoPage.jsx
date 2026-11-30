import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, GripVertical, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../supabaseClient'

export default function TodoPage({ todos, setTodos, onRefresh }) {
  const [newTitle, setNewTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [draggedId, setDraggedId] = useState(null)
  const [showCompleted, setShowCompleted] = useState(true)

  const pending = useMemo(
    () =>
      todos
        .filter((t) => !t.completed)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [todos]
  )

  const completed = useMemo(
    () =>
      todos
        .filter((t) => t.completed)
        .sort((a, b) => new Date(b.completed_at || 0) - new Date(a.completed_at || 0)),
    [todos]
  )

  async function handleAdd(e) {
    e.preventDefault()
    const title = newTitle.trim()
    if (!title) return
    setSaving(true)
    setError('')
    const maxOrder = pending.reduce((m, t) => Math.max(m, t.sort_order ?? 0), 0)
    const { error: dbErr } = await supabase.from('v2_todos').insert({
      title,
      completed: false,
      sort_order: maxOrder + 1,
    })
    setSaving(false)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    setNewTitle('')
    onRefresh()
  }

  async function toggleTodo(item) {
    setError('')
    const nextCompleted = !item.completed
    const { error: dbErr } = await supabase
      .from('v2_todos')
      .update({
        completed: nextCompleted,
        completed_at: nextCompleted ? new Date().toISOString() : null,
      })
      .eq('id', item.id)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    onRefresh()
  }

  async function deleteTodo(id) {
    setError('')
    const { error: dbErr } = await supabase.from('v2_todos').delete().eq('id', id)
    if (dbErr) {
      setError(dbErr.message)
      return
    }
    onRefresh()
  }

  async function persistPendingOrder(reorderedPending) {
    const updatedMap = new Map(
      reorderedPending.map((item, idx) => [item.id, { ...item, sort_order: idx + 1 }])
    )
    setTodos((prev) => prev.map((t) => updatedMap.get(t.id) || t))

    try {
      await Promise.all(
        reorderedPending.map((item, idx) =>
          supabase.from('v2_todos').update({ sort_order: idx + 1 }).eq('id', item.id)
        )
      )
    } catch (err) {
      setError(err.message || 'Failed to save order')
      onRefresh()
    }
  }

  function handleDrop(targetId) {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null)
      return
    }
    const fromIdx = pending.findIndex((t) => t.id === draggedId)
    const toIdx = pending.findIndex((t) => t.id === targetId)
    if (fromIdx < 0 || toIdx < 0) return

    const next = [...pending]
    const [moved] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, moved)
    setDraggedId(null)
    persistPendingOrder(next)
  }

  function moveBy(index, delta) {
    const targetIdx = index + delta
    if (targetIdx < 0 || targetIdx >= pending.length) return
    const next = [...pending]
    const [moved] = next.splice(index, 1)
    next.splice(targetIdx, 0, moved)
    persistPendingOrder(next)
  }

  return (
    <div style={{ maxWidth: 820 }}>
      <div className="v2-page-header">
        <div>
          <h1>To-do</h1>
          <p className="v2-muted">
            Prioritized study &amp; daily tasks · drag to reorder ({pending.length} pending)
          </p>
        </div>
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
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Add a learning item or daily task..."
        />
        <button type="submit" className="v2-btn v2-btn-primary" disabled={saving}>
          <Plus size={15} /> Add
        </button>
      </form>

      {/* Pending Section */}
      <section className="v2-section">
        <div className="v2-section-title">
          <span>Pending ({pending.length})</span>
        </div>

        {pending.length === 0 ? (
          <div className="v2-card v2-muted" style={{ textAlign: 'center', padding: 24 }}>
            All caught up! Add something above when ready.
          </div>
        ) : (
          pending.map((item, idx) => (
            <div
              key={item.id}
              className={`v2-todo-item ${draggedId === item.id ? 'dragging' : ''}`}
              draggable
              onDragStart={() => setDraggedId(item.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(item.id)}
              onDragEnd={() => setDraggedId(null)}
            >
              <span className="v2-drag-handle" title="Drag to reorder">
                <GripVertical size={16} />
              </span>

              <input
                type="checkbox"
                checked={false}
                onChange={() => toggleTodo(item)}
                style={{ width: 16, height: 16, cursor: 'pointer' }}
              />

              <span style={{ flex: 1, fontSize: 14 }}>{item.title}</span>

              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className="v2-icon-btn v2-btn-sm"
                  disabled={idx === 0}
                  onClick={() => moveBy(idx, -1)}
                  title="Move up"
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  className="v2-icon-btn v2-btn-sm"
                  disabled={idx === pending.length - 1}
                  onClick={() => moveBy(idx, 1)}
                  title="Move down"
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  className="v2-btn v2-btn-danger v2-btn-sm"
                  onClick={() => deleteTodo(item.id)}
                  title="Delete"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {/* Completed Section */}
      {completed.length > 0 && (
        <section className="v2-section">
          <div
            className="v2-section-title"
            style={{ cursor: 'pointer' }}
            onClick={() => setShowCompleted((s) => !s)}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {showCompleted ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              Completed ({completed.length})
            </span>
          </div>

          {showCompleted &&
            completed.map((item) => (
              <div className="v2-todo-item" key={item.id} style={{ opacity: 0.72 }}>
                <input
                  type="checkbox"
                  checked={true}
                  onChange={() => toggleTodo(item)}
                  style={{ width: 16, height: 16, cursor: 'pointer' }}
                />
                <span style={{ flex: 1, fontSize: 14, textDecoration: 'line-through' }}>
                  {item.title}
                </span>
                <button
                  type="button"
                  className="v2-btn v2-btn-danger v2-btn-sm"
                  onClick={() => deleteTodo(item.id)}
                  title="Delete"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
        </section>
      )}
    </div>
  )
}
