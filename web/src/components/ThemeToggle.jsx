import { useState } from 'react'
import Icon from './Icon'
import { resolvedTheme, toggleTheme } from '../lib/theme'
import { t } from '../lib/i18n'

// Moon and sun button: switches the whole app between light and dark colours
export default function ThemeToggle({ className = 'bg-surface-container text-on-surface hover:bg-surface-container-high' }) {
  const [mode, setMode] = useState(resolvedTheme)
  const dark = mode === 'dark'
  function flip() {
    toggleTheme()
    setMode(resolvedTheme())
  }
  return (
    <button
      type="button"
      onClick={flip}
      title={dark ? t('Light mode') : t('Dark mode')}
      aria-label={dark ? t('Switch to light mode') : t('Switch to dark mode')}
      className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center transition-colors ${className}`}
    >
      <Icon name={dark ? 'light_mode' : 'dark_mode'} className="text-[20px]" />
    </button>
  )
}
