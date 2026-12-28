import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { BRAND } from '../brand'

export default function Login() {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error } = await signIn(email.trim(), password)
    setBusy(false)
    if (error) setError('Email or password is incorrect.')
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <form onSubmit={handleSubmit} className="w-full max-w-sm bg-white rounded-2xl shadow-xl p-8 flex flex-col gap-5">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-14 h-14 rounded-2xl bg-brand flex items-center justify-center text-white font-display text-xl font-extrabold">
            D
          </div>
          <div>
            <h1 className="font-display text-3xl font-extrabold text-ink">
              Dhaba<span className="text-brand-accent">POS</span>
            </h1>
            <p className="text-sm text-muted mt-1">{BRAND.tagline}</p>
          </div>
        </div>

        <label className="flex flex-col gap-1 text-sm font-medium text-muted">
          Email
          <input type="email" required autoComplete="username" value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="bg-surface rounded-lg px-4 py-3 text-ink placeholder:text-muted/60 outline-none focus:ring-2 focus:ring-brand-accent" />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-muted">
          Password
          <input type="password" required autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="bg-surface rounded-lg px-4 py-3 text-ink outline-none focus:ring-2 focus:ring-brand-accent" />
        </label>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button type="submit" disabled={busy}
          className="bg-brand hover:bg-brand-strong text-white rounded-lg px-4 py-3 font-display font-bold shadow disabled:opacity-60">
          {busy ? 'Signing in...' : 'Sign In  →'}
        </button>
      </form>
    </main>
  )
}
