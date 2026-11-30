import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Archive,
  BarChart3,
  CalendarDays,
  CheckSquare,
  ListOrdered,
  LogOut,
  Menu,
  Moon,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react'
import { supabase } from './supabaseClient'
import './styles/v2.css'
import LoginScreen from './components/v2/LoginScreen'
import LegacyV1App from './pages/v1/LegacyV1App'
import AnalyticsPage from './pages/v2/AnalyticsPage'
import JournalPage from './pages/v2/JournalPage'
import TradesPage from './pages/v2/TradesPage'
import TodoPage from './pages/v2/TodoPage'
import ManagePage from './pages/v2/ManagePage'

const NAV_ITEMS = [
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'journal', label: 'Journal', icon: CalendarDays },
  { id: 'trades', label: 'Trades', icon: ListOrdered },
  { id: 'todo', label: 'To-do', icon: CheckSquare },
  { id: 'manage', label: 'Manage', icon: SlidersHorizontal },
]

export default function App() {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [theme, setTheme] = useState(() => localStorage.getItem('journal_v2_theme') || 'dark')
  const [activeTab, setActiveTab] = useState('journal')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const [trades, setTrades] = useState([])
  const [dailyContexts, setDailyContexts] = useState([])
  const [manageOptions, setManageOptions] = useState([])
  const [todos, setTodos] = useState([])
  const [minSampleSize, setMinSampleSize] = useState(10)
  const [v2Loading, setV2Loading] = useState(false)
  const [v2Error, setV2Error] = useState('')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('journal_v2_theme', theme)
  }, [theme])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data?.session ?? null)
      setAuthLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  const fetchAllV2 = useCallback(async () => {
    if (!session) return
    setV2Loading(true)
    setV2Error('')
    try {
      const [tradesRes, ctxRes, optsRes, todosRes, settingsRes] = await Promise.all([
        supabase.from('v2_trades').select('*').order('entry_time', { ascending: false }),
        supabase.from('v2_daily_contexts').select('*').order('trade_day', { ascending: false }),
        supabase.from('v2_manage_options').select('*').order('sort_order', { ascending: true }).order('label', { ascending: true }),
        supabase.from('v2_todos').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
        supabase.from('v2_settings').select('*').eq('key', 'analytics_min_sample_size').maybeSingle(),
      ])

      const firstErr =
        tradesRes.error || ctxRes.error || optsRes.error || todosRes.error || settingsRes.error
      if (firstErr) {
        setV2Error(firstErr.message)
      } else {
        setTrades(tradesRes.data || [])
        setDailyContexts(ctxRes.data || [])
        setManageOptions(optsRes.data || [])
        setTodos(todosRes.data || [])
        if (settingsRes.data?.value != null) {
          const parsed = Number(settingsRes.data.value)
          if (Number.isFinite(parsed) && parsed >= 1) setMinSampleSize(parsed)
        }
      }
    } catch (err) {
      setV2Error(err.message || 'Failed to load v2 data')
    } finally {
      setV2Loading(false)
    }
  }, [session])

  useEffect(() => {
    if (session) {
      fetchAllV2()
    }
  }, [session, fetchAllV2])

  const dailyContextMap = useMemo(() => {
    const map = new Map()
    dailyContexts.forEach((c) => map.set(c.trade_day, c))
    return map
  }, [dailyContexts])

  const activeOptionsByCat = useMemo(() => {
    const grouped = { setup: [], location: [], trigger: [], exit_reason: [] }
    manageOptions.forEach((opt) => {
      if (opt.is_active && grouped[opt.category]) {
        grouped[opt.category].push(opt.label)
      }
    })
    return grouped
  }, [manageOptions])

  async function handleUpdateMinSampleSize(nextVal) {
    const n = Math.max(1, Math.round(Number(nextVal) || 10))
    setMinSampleSize(n)
    await supabase
      .from('v2_settings')
      .upsert({ key: 'analytics_min_sample_size', value: n }, { onConflict: 'key' })
  }

  function selectTab(id) {
    setActiveTab(id)
    setMobileNavOpen(false)
  }

  function toggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }

  async function handleSignOut() {
    await supabase.auth.signOut()
  }

  if (authLoading) {
    return (
      <div className="v2-login-page">
        <p className="v2-muted">Checking session…</p>
      </div>
    )
  }

  if (!session) {
    return <LoginScreen theme={theme} onToggleTheme={toggleTheme} />
  }

  return (
    <div className="v2-shell">
      <div className="v2-mobile-topbar">
        <button
          type="button"
          className="v2-icon-btn"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open menu"
        >
          <Menu size={18} />
        </button>
        <span className="v2-brand-title">
          JOURNAL <span className="v2-brand-tag">v2.0</span>
        </span>
        <button type="button" className="v2-icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      {mobileNavOpen && (
        <div className="v2-sidebar-backdrop" onClick={() => setMobileNavOpen(false)} />
      )}

      <aside className={`v2-sidebar ${mobileNavOpen ? 'open' : ''}`}>
        <div>
          <div className="v2-brand">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="v2-brand-title">
                JOURNAL <span className="v2-brand-tag">v2.0</span>
              </div>
              {mobileNavOpen && (
                <button
                  type="button"
                  className="v2-icon-btn v2-btn-sm"
                  onClick={() => setMobileNavOpen(false)}
                >
                  <X size={15} />
                </button>
              )}
            </div>
            <p className="v2-brand-sub">BTC LTF · UTC</p>
          </div>

          <nav className="v2-nav">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`v2-nav-item ${activeTab === id ? 'active' : ''}`}
                onClick={() => selectTab(id)}
              >
                <Icon size={16} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="v2-sidebar-footer">
          <button
            type="button"
            className={`v2-nav-item ${activeTab === 'v1' ? 'active' : ''}`}
            onClick={() => selectTab('v1')}
          >
            <Archive size={16} />
            <span>v1 (Legacy)</span>
          </button>

          <button type="button" className="v2-nav-item" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>

          <button type="button" className="v2-nav-item" onClick={handleSignOut}>
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="v2-main">
        {activeTab !== 'v1' && v2Error && (
          <div className="v2-alert v2-alert-error">
            <strong>Supabase error:</strong> {v2Error}. Make sure you have run{' '}
            <code>supabase/v2_schema.sql</code> in Supabase SQL Editor.
          </div>
        )}

        {activeTab === 'analytics' && (
          <AnalyticsPage
            trades={trades}
            dailyContextMap={dailyContextMap}
            minSampleSize={minSampleSize}
            onChangeMinSampleSize={handleUpdateMinSampleSize}
            loading={v2Loading}
          />
        )}

        {activeTab === 'journal' && (
          <JournalPage
            trades={trades}
            dailyContextMap={dailyContextMap}
            optionsByCat={activeOptionsByCat}
            loading={v2Loading}
            onRefresh={fetchAllV2}
          />
        )}

        {activeTab === 'trades' && (
          <TradesPage
            trades={trades}
            dailyContextMap={dailyContextMap}
            optionsByCat={activeOptionsByCat}
            loading={v2Loading}
            onRefresh={fetchAllV2}
          />
        )}

        {activeTab === 'todo' && (
          <TodoPage todos={todos} setTodos={setTodos} onRefresh={fetchAllV2} />
        )}

        {activeTab === 'manage' && (
          <ManagePage manageOptions={manageOptions} onRefresh={fetchAllV2} />
        )}

        {activeTab === 'v1' && <LegacyV1App />}
      </main>
    </div>
  )
}
