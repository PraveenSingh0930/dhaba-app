import { useEffect, useId } from 'react'
import Icon from './Icon'
import { t } from '../lib/i18n'

// A modal that slides up from the bottom on phones and sits centred on larger screens.
// Without onClose it cannot be dismissed, so the person has to pick one of the footer buttons.
export default function Sheet({ title, subtitle, icon, tone, onClose, footer, wide = false, role = 'dialog', z = 'z-50', className = '', children }) {
  const titleId = useId()

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => {
      if (e.key === 'Escape' && onClose) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div
      className={`sheet-backdrop fixed inset-0 ${z} flex items-end justify-center bg-inverse-surface/55 backdrop-blur-[2px] sm:items-center sm:p-space-lg ${className}`}
      onClick={onClose}
    >
      <div
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className={`sheet-panel relative flex w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl bg-surface-container-lowest shadow-2xl sm:max-h-[88vh] sm:rounded-2xl`}
      >
        <div className="flex shrink-0 justify-center pt-2 sm:hidden" aria-hidden="true">
          <span className="h-1.5 w-11 rounded-full bg-outline-variant" />
        </div>
        <header className="flex shrink-0 items-start gap-3 px-space-md pb-space-sm pt-space-xs sm:px-space-lg sm:pt-space-lg">
          {icon && (
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone === 'danger' ? 'bg-error-container text-error' : 'bg-primary-fixed text-primary'}`}>
              <Icon name={icon} className="text-[22px]" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-headline-sm text-headline-sm leading-tight text-on-surface">{title}</h2>
            {subtitle && <p className="mt-0.5 font-body-sm text-body-sm text-on-surface-variant">{subtitle}</p>}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Close')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant transition-colors hover:bg-surface-container-high"
            >
              <Icon name="close" className="text-[20px]" />
            </button>
          )}
        </header>
        {children && (
          <div className="flex min-h-0 flex-1 flex-col gap-space-md overflow-y-auto overscroll-contain px-space-md pb-space-md sm:px-space-lg">
            {children}
          </div>
        )}
        {footer && (
          <footer className="shrink-0 border-t border-outline-variant/40 px-space-md pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-space-sm sm:px-space-lg sm:pb-space-md">
            {footer}
          </footer>
        )}
      </div>
    </div>
  )
}
