import { useState } from 'react'
import { Moon, Sun, Lock } from 'lucide-react'
import { supabase } from '../../supabaseClient'

export default function LoginScreen({ theme, onToggleTheme }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    setLoading(false)
    if (authError) {
      setError(authError.message)
    }
  }

  return (
    <div className="v2-login-page">
      <button
        type="button"
        className="v2-icon-btn v2-login-theme"
        onClick={onToggleTheme}
        title="Toggle theme"
      >
        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
      </button>

      <div className="v2-login-card">
        <div className="v2-login-badge">
          <Lock size={18} />
        </div>
        <h1>BTC LTF Journal</h1>
        <p className="v2-muted">Sign in with your Supabase account to continue.</p>

        {error && <div className="v2-alert v2-alert-error">{error}</div>}

        <form onSubmit={handleSubmit} className="v2-login-form">
          <div className="v2-field">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>
          <div className="v2-field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
          <button type="submit" className="v2-btn v2-btn-primary" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  )
}
