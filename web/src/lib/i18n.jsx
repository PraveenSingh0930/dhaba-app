import { createContext, Fragment, useCallback, useContext, useMemo, useState } from 'react'
import { HI } from './i18n-hi'

// Language is kept on this device only. Strings are looked up by their English text,
// so any string missing from the Hindi list simply shows in English.
const STORAGE_KEY = 'dhaba-lang'
const readSaved = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'hi' ? 'hi' : 'en'
  } catch {
    return 'en'
  }
}

let current = readSaved()
if (typeof document !== 'undefined') document.documentElement.lang = current

// Translate a string. Use {name} placeholders with vars: t('Hello {name}', { name })
export function t(text, vars) {
  let s = current === 'hi' ? HI[text] ?? text : text
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''))
  return s
}

export const getLang = () => current
export const dateLocale = () => (current === 'hi' ? 'hi-IN' : 'en-IN')

const Ctx = createContext(null)

// Changing language remounts the app tree (the auth session is kept above this, so the user stays signed in)
export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(current)
  const setLang = useCallback((next) => {
    current = next === 'hi' ? 'hi' : 'en'
    try {
      localStorage.setItem(STORAGE_KEY, current)
    } catch {
      /* private mode: language still changes for this visit */
    }
    document.documentElement.lang = current
    setLangState(current)
  }, [])
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang])
  return (
    <Ctx.Provider value={value}>
      <Fragment key={lang}>{children}</Fragment>
    </Ctx.Provider>
  )
}

export function useLang() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useLang must be used inside I18nProvider')
  return ctx
}

// Small English / हिन्दी switch. Used on the login, entry and inside the app header and menu.
export function LanguageSwitch({ className = '' }) {
  const { lang, setLang } = useLang()
  const opts = [
    { id: 'en', label: 'English' },
    { id: 'hi', label: 'हिन्दी' },
  ]
  return (
    <div role="group" aria-label={t('Language')} className={`inline-flex p-0.5 bg-surface-container-low rounded-lg gap-0.5 ${className}`}>
      {opts.map((o) => (
        <button
          key={o.id}
          onClick={() => setLang(o.id)}
          aria-pressed={lang === o.id}
          className={`px-2.5 py-1 rounded-md font-label-md text-label-md transition-colors ${
            lang === o.id ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
