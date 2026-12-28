import { useState } from 'react'
import { navigate, RESERVED_SLUGS } from '../lib/router'
import Icon from '../components/Icon'

// Front page: asks for the shop name and opens that shop's sign-in
export default function Entry() {
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  function submit(e) {
    e.preventDefault()
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '')
      .replace(/^-+|-+$/g, '')
    if (slug.length < 3) return setError('Enter the shop name or code (at least 3 letters).')
    if (RESERVED_SLUGS.includes(slug)) return setError('That name is not available. Try the shop code given to you.')
    navigate(`/${slug}`)
  }

  return (
    <main className="w-full min-h-screen flex flex-col justify-center items-center p-gutter bg-surface">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-xl shadow-xl p-8 sm:p-10 flex flex-col items-center">
        <div className="w-14 h-14 rounded-full bg-primary flex items-center justify-center shadow-md mb-3">
          <Icon name="restaurant" filled className="text-on-primary text-3xl" />
        </div>
        <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">DhabaPOS</h1>
        <p className="font-body-md text-body-md text-on-surface-variant mt-1 mb-8 text-center">
          Enter your shop name to sign in
        </p>
        <form onSubmit={submit} className="w-full flex flex-col gap-4">
          <label htmlFor="shop-name" className="font-label-md text-label-md text-on-surface-variant">Shop name or code</label>
          <input
            id="shop-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. princedhaba"
            autoFocus
            className="w-full h-12 px-4 bg-surface-container-low text-on-surface font-body-lg text-body-lg rounded-lg focus:outline-none focus:bg-surface-container-lowest"
          />
          {error && <p className="text-sm text-error">{error}</p>}
          <button type="submit" className="w-full py-3.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-headline-sm text-headline-sm flex items-center justify-center gap-2">
            <span>Continue</span>
            <Icon name="arrow_forward" className="text-xl" />
          </button>
        </form>
      </div>
    </main>
  )
}
