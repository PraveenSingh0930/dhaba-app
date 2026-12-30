import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { TOAST_DURATION_MS } from './config'
import { t as translate } from './i18n'

const ToastContext = createContext(null)
const MAX_VISIBLE = 3

const STYLES = {
  error: { chip: 'bg-error-container text-error', bar: 'bg-error', title: 'Something went wrong', icon: 'error' },
  info: { chip: 'bg-primary-fixed text-primary', bar: 'bg-primary', title: 'Heads up', icon: 'info' },
  success: { chip: 'bg-tertiary-fixed text-tertiary', bar: 'bg-tertiary', title: 'Done', icon: 'check_circle' },
}

// Shows short messages at the bottom centre of the screen and hides them after the configured duration
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(1)

  const dismiss = useCallback((id) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)))
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 220)
  }, [])

  const show = useCallback(
    (message, type = 'error', duration = TOAST_DURATION_MS) => {
      if (!message) return
      const id = nextId.current++
      setToasts((list) => [...list.slice(-(MAX_VISIBLE - 1)), { id, message, type, duration }])
      setTimeout(() => dismiss(id), duration)
    },
    [dismiss],
  )

  const api = useMemo(
    () => ({
      show,
      error: (message, duration) => show(message, 'error', duration),
      info: (message, duration) => show(message, 'info', duration),
      success: (message, duration) => show(message, 'success', duration),
    }),
    [show],
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-14 z-[80] flex flex-col items-center gap-space-sm px-gutter no-print" aria-live="polite">
        {toasts.map((t) => {
          const s = STYLES[t.type] || STYLES.error
          return (
            <div
              key={t.id}
              role={t.type === 'error' ? 'alert' : 'status'}
              style={{ animation: `${t.leaving ? 'toast-out 0.22s ease-in' : 'toast-in 0.32s cubic-bezier(0.2,0.7,0.2,1)'} both` }}
              className="pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl bg-surface-container-lowest/95 backdrop-blur shadow-2xl ring-1 ring-black/5"
            >
              <div className="flex items-center gap-space-md px-space-md py-space-md">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${s.chip}`}>
                  <Icon name={s.icon} filled className="text-[22px]" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="font-label-lg text-label-lg text-on-surface">{translate(s.title)}</span>
                  <span className="font-body-md text-body-md text-on-surface-variant break-words">{t.message}</span>
                </div>
                <button
                  onClick={() => dismiss(t.id)}
                  aria-label="Dismiss"
                  className="shrink-0 rounded-full p-1.5 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                >
                  <Icon name="close" className="text-[18px]" />
                </button>
              </div>
              <div className="h-1 w-full bg-surface-container">
                <div
                  className={`h-full origin-left ${s.bar}`}
                  style={{ animation: `toast-countdown ${t.duration}ms linear both` }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}

// Drop-in replacement for useState('') used for errors: every non-empty error also shows as a toast
export function useToastError() {
  const toast = useToast()
  const [error, setErrorState] = useState('')
  const setError = useCallback(
    (message) => {
      setErrorState(message || '')
      if (message) toast.error(message)
    },
    [toast],
  )
  return [error, setError]
}

// Drop-in replacement for useState('') used for confirmations: every non-empty message shows as a success toast
export function useToastSuccess() {
  const toast = useToast()
  return useCallback(
    (message) => {
      if (message) toast.success(message)
    },
    [toast],
  )
}
