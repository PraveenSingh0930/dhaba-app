import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { BRAND } from '../brand'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import SmartImage from '../components/SmartImage'
import { useToastError } from '../lib/toast'
import { t, LanguageSwitch } from '../lib/i18n'

// Password login only (no PIN, no Cashier/Owner tabs), as agreed.
export default function Login({ branding }) {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [, setError] = useToastError()
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error } = await signIn(email.trim(), password)
    setBusy(false)
    if (error) setError(t("Email or password is incorrect."))
  }

  return (
    <main className="w-full min-h-screen flex flex-col justify-center items-center p-gutter bg-surface">
      <div className="flex flex-col w-full items-center justify-center py-space-xl">
        <div className="relative w-full max-w-md bg-surface-container-lowest rounded-xl shadow-xl p-8 sm:p-10 flex flex-col items-center">
          <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-48 h-16 bg-primary/10 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute top-4 right-4">
            <LanguageSwitch />
          </div>
          <div className="flex flex-col items-center text-center mb-8">
            {branding?.logo_url ? (
              <SmartImage src={branding.logo_url} alt="" rounded="rounded-full" className="w-14 h-14 shadow-md mb-3" />
            ) : (
              <img src="/favicon.svg" alt="DhabaPOS" className="w-14 h-14 shadow-md mb-3" />
            )}
            <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">{branding?.name}</h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-1">{t(branding?.tagline || '')}</p>
          </div>

          <form onSubmit={handleSubmit} className="w-full flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-email" className="font-label-md text-label-md text-on-surface-variant">{t("Email")}</label>
              <div className="relative flex items-center">
                <Icon name="badge" className="absolute left-3.5 text-secondary text-xl pointer-events-none" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("you@example.com")}
                  className="w-full h-12 pl-11 pr-4 bg-surface-container-low text-on-surface font-body-lg text-body-lg rounded-lg placeholder:text-secondary/60 focus:outline-none focus:bg-surface-container-lowest transition-colors"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-password" className="font-label-md text-label-md text-on-surface-variant">{t("Password")}</label>
              <div className="relative flex items-center">
                <Icon name="key" className="absolute left-3.5 text-secondary text-xl pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-12 pl-11 pr-12 bg-surface-container-low text-on-surface font-body-lg text-body-lg rounded-lg focus:outline-none focus:bg-surface-container-lowest transition-colors"
                />
                <button
                  type="button"
                  aria-label={t("Show or hide password")}
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-0 top-0 bottom-0 px-3.5 flex items-center justify-center text-secondary hover:text-on-surface transition-colors"
                >
                  <Icon name={showPassword ? 'visibility_off' : 'visibility'} className="text-xl" />
                </button>
              </div>
            </div>


            <button
              type="submit"
              disabled={busy}
              className="w-full mt-2 py-3.5 px-6 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-headline-sm text-headline-sm transition-all active:scale-[0.99] flex items-center justify-center gap-2 shadow-md hover:shadow-lg disabled:opacity-60"
            >
              {busy && <Spinner />}
              <span>{busy ? t("Signing in...") : t("Sign In")}</span>
              {!busy && <Icon name="arrow_forward" className="text-xl" />}
            </button>
          </form>

          <div className="mt-6 flex flex-col items-center gap-4 text-center">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container text-secondary font-label-sm text-label-sm">
              <span className="inline-block w-2 h-2 rounded-full bg-tertiary animate-pulse" />
              <span>DhabaPOS {BRAND.version}</span>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
