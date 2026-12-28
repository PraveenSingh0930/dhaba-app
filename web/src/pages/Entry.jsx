import { useState } from 'react'
import { navigate, RESERVED_SLUGS } from '../lib/router'
import Icon from '../components/Icon'
import { useToastError } from '../lib/toast'
import { t, LanguageSwitch } from '../lib/i18n'

// Front page: asks for the shop name and opens that shop's sign-in
export default function Entry() {
  const [name, setName] = useState('')
  const [, setError] = useToastError()

  function submit(e) {
    e.preventDefault()
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '')
      .replace(/^-+|-+$/g, '')
    if (slug.length < 3) return setError(t("Enter the shop name or code (at least 3 letters)."))
    if (RESERVED_SLUGS.includes(slug)) return setError(t("That name is not available. Try the shop code given to you."))
    navigate(`/${slug}`)
  }

  return (
    <main className="w-full min-h-screen flex flex-col justify-center items-center p-gutter bg-surface">
      <div className="relative w-full max-w-md bg-surface-container-lowest rounded-xl shadow-xl p-8 sm:p-10 flex flex-col items-center">
        <div className="absolute top-4 right-4">
          <LanguageSwitch />
        </div>
        <img src="/dhabapos-wordmark.svg" alt="DhabaPOS" className="h-16 w-auto mb-3" />
        <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">{t("DhabaPOS")}</h1>
        <p className="font-body-md text-body-md text-on-surface-variant mt-1 mb-8 text-center">
          {t("Enter your shop name to sign in")}
        </p>
        <form onSubmit={submit} className="w-full flex flex-col gap-4">
          <label htmlFor="shop-name" className="font-label-md text-label-md text-on-surface-variant">{t("Shop name or code")}</label>
          <input
            id="shop-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("e.g. princedhaba")}
            autoFocus
            className="w-full h-12 px-4 bg-surface-container-low text-on-surface font-body-lg text-body-lg rounded-lg focus:outline-none focus:bg-surface-container-lowest"
          />
          <button type="submit" className="w-full py-3.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-headline-sm text-headline-sm flex items-center justify-center gap-2">
            <span>{t("Continue")}</span>
            <Icon name="arrow_forward" className="text-xl" />
          </button>
        </form>
      </div>
    </main>
  )
}
