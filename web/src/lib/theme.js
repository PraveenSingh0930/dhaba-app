// Light or dark colours for the whole app. The first visit follows the phone or computer setting;
// after that the choice made with the moon button is remembered.
const KEY = 'dhabapos-theme'
const system = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : null

function stored() {
  try {
    return localStorage.getItem(KEY)
  } catch {
    // Storage can be blocked; the system setting is used instead
    return null
  }
}

// A shop can switch dark mode off (super admin feature flag). When off, the app stays light.
let darkAllowed = true
export function setDarkAllowed(allowed) {
  if (darkAllowed === allowed) return
  darkAllowed = allowed
  applyColourMode()
}

export function resolvedTheme() {
  if (!darkAllowed) return 'light'
  const saved = stored()
  if (saved === 'dark' || saved === 'light') return saved
  return system?.matches ? 'dark' : 'light'
}

// Sets the mode on <html> and tells the brand colour code to re-derive its shades
export function applyColourMode() {
  document.documentElement.dataset.theme = resolvedTheme()
  window.dispatchEvent(new Event('themechange'))
}

export function toggleTheme() {
  const next = resolvedTheme() === 'dark' ? 'light' : 'dark'
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // Not remembered on this device; still switches for this visit
  }
  applyColourMode()
}

export function initTheme() {
  applyColourMode()
  // Follow the system setting live, until the person makes an explicit choice
  system?.addEventListener?.('change', () => {
    if (!stored()) applyColourMode()
  })
}
