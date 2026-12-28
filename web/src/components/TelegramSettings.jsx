import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from './Icon'
import Spinner from './Spinner'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'

// Connect this shop to a Telegram chat for low-stock and cash-shortage alerts (Admin only)
export default function TelegramSettings({ tenant }) {
  const [info, setInfo] = useState(null) // { telegram_chat_id, telegram_chat_title }
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [, setError] = useToastError()

  async function readInfo() {
    const { data, error } = await supabase
      .from('tenants')
      .select('telegram_chat_id, telegram_chat_title')
      .eq('id', tenant.id)
      .single()
    if (error) return null
    return data
  }

  useEffect(() => {
    let cancelled = false
    readInfo().then((data) => {
      if (!cancelled && data) setInfo(data)
    })
    return () => {
      cancelled = true
    }
  }, [tenant.id])

  // After "Connect", wait (up to 3 minutes) for the person to tap Start in Telegram
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(async () => {
      const data = await readInfo()
      if (data?.telegram_chat_id) {
        setInfo(data)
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
    setBusy(true)
    const { data, error } = await supabase.functions.invoke('telegram-connect', { body: { tenant_id: tenant.id } })
    setBusy(false)
    if (error || data?.error) return setError(data?.error || error?.message || t('Could not start Telegram setup.'))
    window.open(data.link, '_blank', 'noopener')
    setWaiting(true)
  }

  async function disconnect() {
    if (!window.confirm(t('Stop sending alerts to this chat?'))) return
    setError('')
    setBusy(true)
    const { error } = await supabase.rpc('disconnect_telegram', { p_tenant: tenant.id })
    setBusy(false)
    if (error) return setError(error.message)
    setInfo({ telegram_chat_id: null, telegram_chat_title: null })
  }

  const connected = !!info?.telegram_chat_id

  return (
    <section className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
      <div className="flex items-center gap-2">
        <Icon name="notifications_active" className="text-primary" />
        <h2 className="font-headline-md text-headline-md text-on-surface">{t('Telegram alerts')}</h2>
      </div>
      <p className="font-body-md text-body-md text-on-surface-variant">
        {t('Low-stock items and cash shortages are sent to this chat as soon as they happen.')}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-space-md bg-surface-container-low rounded-lg p-space-md">
        <span className="font-body-md text-body-md text-on-surface">
          {connected
            ? t('Connected to {chat}', { chat: info.telegram_chat_title || t('Telegram chat') })
            : waiting
              ? t('Waiting for you to tap Start in Telegram...')
              : t('Not connected')}
        </span>
        {connected ? (
          <button onClick={disconnect} disabled={busy} className="inline-flex items-center gap-2 px-space-md py-2 rounded-lg border border-outline-variant text-on-surface font-label-lg text-label-lg hover:bg-surface-container disabled:opacity-60">
            {busy && <Spinner />}
            {t('Disconnect')}
          </button>
        ) : (
          <button onClick={connect} disabled={busy || waiting} className="inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container disabled:opacity-60">
            {busy && <Spinner />}
            {t('Connect Telegram')}
          </button>
        )}
      </div>
      <p className="font-body-sm text-body-sm text-on-surface-variant">
        {t('Tap Connect Telegram, then tap Start in the chat that opens. Anyone in a group chat can use the link, so use a private chat or a group you trust.')}
      </p>
    </section>
  )
}
