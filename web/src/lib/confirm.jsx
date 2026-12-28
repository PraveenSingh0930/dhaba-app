import { createContext, useCallback, useContext, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { t } from './i18n'

const ConfirmContext = createContext(null)

// In-app confirmation popup. `const ok = await confirm({ title, message, confirmLabel })` resolves to true only on Yes.
export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null)
  const resolver = useRef(null)

  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        resolver.current = resolve
        setState({ danger: true, cancelLabel: t('Cancel'), ...options })
      }),
    [],
  )

  function answer(ok) {
    resolver.current?.(ok)
    resolver.current = null
    setState(null)
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state && (
        <div className="fixed inset-0 z-[70] bg-inverse-surface/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-space-lg" onClick={() => answer(false)}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-message"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === 'Escape') answer(false) }}
            className="w-full sm:max-w-md bg-surface-container-lowest rounded-t-2xl sm:rounded-xl shadow-2xl p-space-lg pb-[calc(env(safe-area-inset-bottom)+1rem)] flex flex-col gap-space-md"
          >
            <div className="flex items-start gap-3">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${state.danger ? 'bg-error-container text-error' : 'bg-primary-fixed text-primary'}`}>
                <Icon name={state.danger ? 'delete' : 'help'} className="text-[24px]" />
              </div>
              <div className="min-w-0">
                <h2 id="confirm-title" className="font-headline-md text-headline-md text-on-surface">{state.title}</h2>
                {state.message && <p id="confirm-message" className="font-body-md text-body-md text-on-surface-variant mt-1">{state.message}</p>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-space-sm">
              <button autoFocus type="button" onClick={() => answer(false)} className="py-3 rounded-xl bg-surface-container-low text-on-surface font-label-lg text-label-lg hover:bg-surface-container">
                {state.cancelLabel}
              </button>
              <button type="button" onClick={() => answer(true)} className={`py-3 rounded-xl font-label-lg text-label-lg shadow-md ${state.danger ? 'bg-error text-on-error hover:opacity-90' : 'bg-primary text-on-primary hover:bg-primary-container'}`}>
                {state.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider')
  return confirm
}
