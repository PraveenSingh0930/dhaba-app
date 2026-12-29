import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { t } from './i18n'
import Sheet from '../components/Sheet'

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
        <Sheet
          role="alertdialog"
          z="z-[70]"
          icon={state.danger ? 'delete' : 'help'}
          tone={state.danger ? 'danger' : 'primary'}
          title={state.title}
          subtitle={state.message}
          onClose={() => answer(false)}
          footer={
            <div className="grid grid-cols-2 gap-space-sm">
              <button autoFocus type="button" onClick={() => answer(false)} className="py-3 rounded-xl bg-surface-container-low text-on-surface font-label-lg text-label-lg hover:bg-surface-container">
                {state.cancelLabel}
              </button>
              <button type="button" onClick={() => answer(true)} className={`py-3 rounded-xl font-label-lg text-label-lg shadow-md ${state.danger ? 'bg-error text-on-error hover:opacity-90' : 'bg-primary text-on-primary hover:opacity-90'}`}>
                {state.confirmLabel}
              </button>
            </div>
          }
        />
      )}
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider')
  return confirm
}
