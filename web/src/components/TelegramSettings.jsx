import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import Icon from './Icon'
import Spinner from './Spinner'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'
import { useConfirm } from '../lib/confirm'

// Each person connects their own Telegram chat and picks which alerts they get.
// Admins can also get cash shortages. Managers get low-stock alerts only.
export function MyTelegramAlerts({ tenant, isAdmin }) {
  const confirm = useConfirm()
  const { profile } = useAuth()
  const [mine, setMine] = useState(undefined) // undefined = loading, null = not connected
  const [stock, setStock] = useState(true)
  const [cash, setCash] = useState(isAdmin)
  const [summary, setSummary] = useState(false)
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [, setError] = useToastError()

  async function readMine() {
    const { data, error } = await supabase
      .from('telegram_subscriptions')
      .select('chat_title, chat_id, alert_stock, alert_cash, alert_summary')
      .eq('tenant_id', tenant.id)
      .eq('user_id', profile.id)
      .maybeSingle()
    return error ? undefined : data
  }

  useEffect(() => {
    let cancelled = false
    readMine().then((data) => {
      if (cancelled || data === undefined) return
      setMine(data?.chat_id ? data : null)
      if (data) {
        setStock(data.alert_stock)
        setCash(isAdmin && data.alert_cash)
        setSummary(isAdmin && data.alert_summary)
      }
    })
    return () => {
      cancelled = true
    }
  }, [tenant.id, profile.id])

  // After "Connect", wait up to 3 minutes for the person to tap Start in Telegram
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(async () => {
      const data = await readMine()
      if (data?.chat_id) {
        setMine(data)
        setWaiting(false)
      }
    }, 3000)
    const stop = setTimeout(() => setWaiting(false), 180000)
    return () => {
      clearInterval(timer)
      clearTimeout(stop)
    }
  }, [waiting, tenant.id])

  async function connect() {
    setError('')
    if (!stock && !cash && !summary) return setError(t('Choose at least one kind of alert.'))
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('telegram-connect', {
      body: { tenant_id: tenant.id, stock, cash: isAdmin && cash, summary: isAdmin && summary },
    })
    setBusy(false)
    if (error || data?.error) return setError(data?.error || error?.message || t('Could not start Telegram setup.'))
    window.open(data.link, '_blank', 'noopener')
    setWaiting(true)
  }

  async function save() {
    setError('')
    if (!stock && !cash && !summary) return setError(t('Choose at least one kind of alert.'))
    setBusy(true)
    const { error } = await supabase.rpc('set_telegram_alerts', {
      p_tenant: tenant.id,
      p_stock: stock,
      p_cash: isAdmin && cash,
      p_summary: isAdmin && summary,
    })
    setBusy(false)
    if (error) return setError(error.message)
    setMine((m) => (m ? { ...m, alert_stock: stock, alert_cash: isAdmin && cash, alert_summary: isAdmin && summary } : m))
  }

  async function disconnect() {
    const ok = await confirm({ title: t('Stop Telegram alerts?'), message: t('Stop sending Telegram alerts to your chat?'), confirmLabel: t('Stop alerts') })
    if (!ok) return
    setError('')
    setBusy(true)
    const { error } = await supabase.rpc('remove_my_telegram', { p_tenant: tenant.id })
    setBusy(false)
    if (error) return setError(error.message)
    setMine(null)
  }

  const connected = !!mine
  const toggle = 'flex items-center gap-2 font-body-md text-body-md text-on-surface'

  return (
    <section className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
      <div className="flex items-center gap-2">
        <Icon name="notifications_active" className="text-primary" />
        <h2 className="font-headline-md text-headline-md text-on-surface">{t('My Telegram alerts')}</h2>
      </div>
      <p className="font-body-md text-body-md text-on-surface-variant">
        {t('Get alerts in your own Telegram chat. Only you see your chat.')}
      </p>

      {mine === undefined ? (
        <Spinner />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-space-md bg-surface-container-low rounded-lg p-space-md">
            <span className="font-body-md text-body-md text-on-surface">
              {connected
                ? t('Connected to {chat}', { chat: mine.chat_title || t('Telegram chat') })
                : waiting
                  ? t('Waiting for you to tap Start in Telegram...')
                  : t('Not connected')}
            </span>
          </div>

          <div className="flex flex-col gap-space-sm">
            <label className={toggle}>
              <input type="checkbox" checked={stock} onChange={(e) => setStock(e.target.checked)} className="w-4 h-4" />
              {t('Low-stock alerts')}
            </label>
            {isAdmin && (
              <label className={toggle}>
                <input type="checkbox" checked={cash} onChange={(e) => setCash(e.target.checked)} className="w-4 h-4" />
                {t('Cash shortage alerts')}
              </label>
            )}
            {isAdmin && (
              <label className={toggle}>
                <input type="checkbox" checked={summary} onChange={(e) => setSummary(e.target.checked)} className="w-4 h-4" />
                {t('Daily summary at 11:30 pm (admin only)')}
              </label>
            )}
          </div>

          <div className="flex flex-wrap gap-space-sm justify-end">
            {connected ? (
              <>
                <button onClick={disconnect} disabled={busy} className="inline-flex items-center gap-2 px-space-md py-2 rounded-lg border border-outline-variant text-on-surface font-label-lg text-label-lg hover:bg-surface-container disabled:opacity-60">
                  {t('Disconnect')}
                </button>
                <button onClick={save} disabled={busy} className="inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container disabled:opacity-60">
                  {busy && <Spinner />}
                  {t('Save alert choices')}
                </button>
              </>
            ) : (
              <button onClick={connect} disabled={busy || waiting} className="inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container disabled:opacity-60">
                {busy && <Spinner />}
                {t('Connect Telegram')}
              </button>
            )}
          </div>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            {t('Tap Connect Telegram, then tap Start in the chat that opens. Use a private chat, or a group you trust.')}
          </p>
        </>
      )}
    </section>
  )
}

// Admin view in Settings: every chat connected to this shop, with a remove button
export function ShopTelegramChats({ tenant }) {
  const confirm = useConfirm()
  const [rows, setRows] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [, setError] = useToastError()

  async function load() {
    const { data, error } = await supabase
      .from('telegram_subscriptions')
      .select('id, chat_title, alert_stock, alert_cash, user_id, profiles(full_name)')
      .eq('tenant_id', tenant.id)
      .not('chat_id', 'is', null)
      .order('created_at')
    if (error) return setError(error.message)
    setRows(data)
  }

  useEffect(() => {
    load()
  }, [tenant.id])

  async function remove(row) {
    const ok = await confirm({ title: t('Remove this chat?'), message: t('Remove this chat from alerts?'), confirmLabel: t('Remove') })
    if (!ok) return
    setBusyId(row.id)
    const { error } = await supabase.rpc('remove_telegram_subscription', { p_id: row.id })
    setBusyId(null)
    if (error) return setError(error.message)
    load()
  }

  return (
    <section className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
      <div className="flex items-center gap-2">
        <Icon name="notifications_active" className="text-primary" />
        <h2 className="font-headline-md text-headline-md text-on-surface">{t('Telegram alert chats')}</h2>
      </div>
      {rows === null ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <p className="font-body-md text-body-md text-on-surface-variant">{t('No chats connected yet. Each admin and manager connects their own chat.')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-surface-container">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-space-sm py-space-sm">
              <div className="flex flex-col">
                <span className="font-body-md text-body-md text-on-surface">{r.user_id ? r.profiles?.full_name || t('Staff') : t('Shared shop chat')}</span>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  {r.chat_title || t('Telegram chat')} · {r.alert_cash ? t('Low stock and cash') : t('Low stock only')}
                </span>
              </div>
              <button onClick={() => remove(r)} disabled={busyId === r.id} className="inline-flex items-center gap-2 px-space-md py-2 rounded-lg border border-outline-variant text-on-surface font-label-lg text-label-lg hover:bg-surface-container disabled:opacity-60">
                {busyId === r.id && <Spinner />}
                {t('Remove')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
