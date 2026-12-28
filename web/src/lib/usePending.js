import { useCallback, useState } from 'react'

// Tracks which action is in progress so its button can show a spinner and block repeat taps.
// Usage: const [pending, run] = usePending(); run('save', async () => { ... }); <button disabled={!!pending}>
export function usePending() {
  const [pending, setPending] = useState(null)
  const run = useCallback(async (key, fn) => {
    setPending(key)
    try {
      return await fn()
    } finally {
      setPending(null)
    }
  }, [])
  return [pending, run]
}
