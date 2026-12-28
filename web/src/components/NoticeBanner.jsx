import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from './Icon'
import { dateTime } from '../lib/format'
import { t } from '../lib/i18n'

const DISMISSED_KEY = 'dismissedNotices'

function readDismissed() {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]')
  } catch {
    // Storage can be blocked; the banner then simply comes back next time
    return []
  }
}

// Maintenance and announcements from the platform owner. Shown only while they are current.
// Maintenance stays until it ends; announcements can be dismissed.
export default function NoticeBanner() {
  const [notices, setNotices] = useState([])
  const [dismissed, setDismissed] = useState(readDismissed)
  // Ticks every minute so a notice appears or disappears when its start or end time passes
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let cancelled = false
    const load = () =>
      supabase
        .from('platform_notices')
        .select('id, kind, title, message, starts_at, ends_at')
        .order('starts_at', { ascending: false })
        .then(({ data, error }) => {
          if (!cancelled && !error) setNotices(data ?? [])
        })
    load()
    // Any change by the platform owner (new, edited or ended) reloads the list
    const channel = supabase
      .channel('platform-notices')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'platform_notices' }, load)
      .subscribe()
    const onVisible = () => {
      if (document.visibilityState === 'visible') load()
    }
    const tick = setInterval(() => setNow(Date.now()), 60000)
    window.addEventListener('focus', load)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      supabase.removeChannel(channel)
      clearInterval(tick)
      window.removeEventListener('focus', load)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const current = notices.filter(
    (n) =>
      new Date(n.starts_at) <= now &&
      (!n.ends_at || new Date(n.ends_at) >= now) &&
      (n.kind === 'maintenance' || !dismissed.includes(n.id)),
  )
  if (current.length === 0) return null

  function dismiss(id) {
    const next = [...dismissed, id]
    setDismissed(next)
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next))
    } catch {
      // Dismissed for this visit only
    }
  }

  return (
    <div className="flex flex-col gap-space-sm pb-space-md">
      {current.map((n) => {
        const maintenance = n.kind === 'maintenance'
        return (
          <div
            key={n.id}
            role="status"
            className={`flex items-start gap-space-sm rounded-xl px-space-md py-space-sm ${maintenance ? 'bg-error-container text-on-error-container' : 'bg-primary-fixed/50 text-on-surface'}`}
          >
            <Icon name={maintenance ? 'build' : 'campaign'} className="text-[20px] mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-label-lg text-label-lg">{n.title}</p>
              {n.message && <p className="font-body-sm text-body-sm">{n.message}</p>}
              {n.ends_at && <p className="font-label-sm text-label-sm opacity-80">{t('Until {time}', { time: dateTime(n.ends_at) })}</p>}
            </div>
            {!maintenance && (
              <button onClick={() => dismiss(n.id)} className="p-1 rounded hover:bg-black/5" aria-label={t('Dismiss')}>
                <Icon name="close" className="text-[18px]" />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
