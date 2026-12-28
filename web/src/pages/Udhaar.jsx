import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import { rupees } from '../lib/format'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'

const METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI / QR' },
  { value: 'card', label: 'Card' },
]

// WhatsApp needs digits with the country code. Ten-digit Indian numbers get 91 added.
function whatsappLink(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (!digits) return null
  const full = digits.length === 10 ? `91${digits}` : digits
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`
}

const input = 'w-full bg-surface-container-low rounded-lg px-space-md py-3 text-on-surface font-body-lg text-body-lg focus:bg-surface-container focus:outline-none'

export default function Udhaar({ tenant }) {
  const [customers, setCustomers] = useState([])
  const [ready, setReady] = useState(false)
  const [filter, setFilter] = useState('owing')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [ledger, setLedger] = useState([])
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [, setError] = useToastError()

  async function load() {
    const { data, error } = await supabase
      .from('customer_balances')
      .select('id, name, phone, balance')
      .eq('tenant_id', tenant.id)
      .order('name')
    if (error) return setError(error.message)
    setCustomers(data.map((c) => ({ ...c, balance: Number(c.balance) })))
  }

  async function loadLedger(id) {
    if (!id) return setLedger([])
    const { data, error } = await supabase
      .from('credit_ledger')
      .select('id, entry_type, amount, payment_method, note, created_at')
      .eq('customer_id', id)
      .order('created_at', { ascending: false })
      .limit(100)
    if (error) return setError(error.message)
    setLedger(data)
  }

  useEffect(() => {
    load().finally(() => setReady(true))
  }, [tenant.id])

  useEffect(() => {
    loadLedger(selectedId)
  }, [selectedId])

  const selected = customers.find((c) => c.id === selectedId) || null
  const q = search.trim().toLowerCase()
  const shown = customers.filter((c) => {
    if (filter === 'owing' && c.balance <= 0) return false
    return !q || c.name.toLowerCase().includes(q) || c.phone.includes(q)
  })
  const totalOwed = customers.reduce((sum, c) => sum + (c.balance > 0 ? c.balance : 0), 0)

  async function addCustomer(e) {
    e.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)
    const { data, error } = await supabase.rpc('add_customer', { p_tenant: tenant.id, p_name: newName, p_phone: newPhone })
    setBusy(false)
    if (error) return setError(error.message)
    setNewName('')
    setNewPhone('')
    setAdding(false)
    await load()
    setSelectedId(data)
    setMessage(t('Customer added'))
  }

  async function recordPayment(e) {
    e.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)
    const { error } = await supabase.rpc('record_udhaar_payment', {
      p_tenant: tenant.id,
      p_customer: selected.id,
      p_amount: Number(amount),
      p_method: method,
      p_note: note,
    })
    setBusy(false)
    if (error) return setError(error.message)
    setAmount('')
    setNote('')
    setMessage(t('Payment recorded'))
    await load()
    await loadLedger(selected.id)
  }

  if (!ready) {
    return (
      <div className="flex justify-center py-space-xl">
        <Spinner />
      </div>
    )
  }

  const reminder = selected && selected.balance > 0
    ? whatsappLink(selected.phone, t('Hi {name}, your balance at {shop} is {amt}. Please pay when convenient. Thank you.', { name: selected.name, shop: tenant.name, amt: rupees(selected.balance) }))
    : null

  return (
    <section className="flex flex-col gap-space-lg">
      <div className="flex flex-wrap items-center justify-between gap-space-md">
        <div>
          <h1 className="font-headline-md md:font-headline-lg text-headline-md md:text-headline-lg text-on-surface">{t('Udhaar')}</h1>
          <p className="font-body-sm text-body-sm text-on-surface-variant">{t('Money customers owe the shop')}</p>
        </div>
        <div className="bg-primary-fixed text-primary rounded-xl px-space-md py-space-sm">
          <span className="font-label-sm text-label-sm uppercase tracking-wider">{t('Total to collect')}</span>
          <p className="font-numeric-pos-lg text-numeric-pos-lg">{rupees(totalOwed)}</p>
        </div>
      </div>

      {message && <p className="text-sm text-success">{message}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* Customer list */}
        <section className="lg:col-span-5 bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-sm">
          <div className="flex items-center gap-space-sm">
            <div className="relative flex-1">
              <Icon name="search" className="absolute left-space-sm top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('Search name or phone')} className={`${input} pl-10 py-space-sm`} />
            </div>
            <button onClick={() => setAdding((v) => !v)} className="shrink-0 min-h-10 inline-flex items-center gap-1 px-space-md rounded-lg bg-primary text-on-primary font-label-md text-label-md">
              <Icon name="person_add" className="text-[18px]" /> {t('Add')}
            </button>
          </div>

          <div className="flex gap-space-xs">
            {[{ id: 'owing', label: t('Owing') }, { id: 'all', label: t('All customers') }].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`px-space-md py-2 rounded-lg font-label-md text-label-md ${filter === f.id ? 'bg-primary text-on-primary' : 'bg-surface-container-low text-on-surface-variant'}`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {adding && (
            <form onSubmit={addCustomer} className="flex flex-col gap-space-xs bg-surface-container-low rounded-lg p-space-sm">
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t('Customer name')} className={input} />
              <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder={t('Phone (for WhatsApp reminders)')} inputMode="tel" className={input} />
              <button disabled={busy || !newName.trim()} className="min-h-10 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg disabled:opacity-60">
                {busy ? t('Saving...') : t('Save customer')}
              </button>
            </form>
          )}

          <div className="flex flex-col divide-y divide-surface-container max-h-[60vh] overflow-y-auto">
            {shown.length === 0 && <p className="py-space-md text-on-surface-variant">{filter === 'owing' ? t('No one owes money right now.') : t('No customers yet.')}</p>}
            {shown.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={`flex items-center justify-between gap-space-sm py-space-sm px-space-xs text-left rounded-lg ${selectedId === c.id ? 'bg-primary-fixed/50' : 'hover:bg-surface-container-low'}`}
              >
                <div className="min-w-0">
                  <p className="font-label-lg text-label-lg text-on-surface truncate">{c.name}</p>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">{c.phone || t('No phone')}</p>
                </div>
                <span className={`font-numeric-pos-md text-numeric-pos-md shrink-0 ${c.balance > 0 ? 'text-error' : 'text-on-surface-variant'}`}>{rupees(c.balance)}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Selected customer */}
        <section className="lg:col-span-7 bg-surface-container-lowest rounded-xl shadow-sm p-space-md flex flex-col gap-space-md">
          {!selected ? (
            <p className="py-space-xl text-center text-on-surface-variant">{t('Pick a customer to see their balance and record a payment.')}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-space-sm">
                <div className="min-w-0">
                  <h2 className="font-headline-md text-headline-md text-on-surface truncate">{selected.name}</h2>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">{selected.phone || t('No phone')}</p>
                </div>
                <div className="text-right">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('Balance due')}</span>
                  <p className={`font-numeric-pos-lg text-numeric-pos-lg ${selected.balance > 0 ? 'text-error' : 'text-on-surface'}`}>{rupees(selected.balance)}</p>
                </div>
              </div>

              {reminder && (
                <a href={reminder} target="_blank" rel="noopener noreferrer" className="min-h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-surface-container text-on-surface font-label-lg text-label-lg py-2.5">
                  <Icon name="send" className="text-[18px]" /> {t('Send WhatsApp reminder')}
                </a>
              )}

              {selected.balance > 0 && (
                <form onSubmit={recordPayment} className="flex flex-col gap-space-xs bg-surface-container-low rounded-xl p-space-md">
                  <span className="font-label-lg text-label-lg text-on-surface">{t('Record a payment')}</span>
                  <div className="flex gap-space-xs">
                    <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className={`${input} flex-1`} />
                    <button type="button" onClick={() => setAmount(String(selected.balance))} className="px-space-md rounded-lg bg-primary-fixed text-primary font-label-md text-label-md">{t('Full')}</button>
                  </div>
                  <div className="grid grid-cols-3 gap-space-xs">
                    {METHODS.map((m) => (
                      <button key={m.value} type="button" onClick={() => setMethod(m.value)} className={`py-2.5 rounded-lg font-label-md text-label-md ${method === m.value ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-on-surface'}`}>
                        {t(m.label)}
                      </button>
                    ))}
                  </div>
                  <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Note (optional)')} className={input} />
                  <button disabled={busy || !(Number(amount) > 0)} className="min-h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg disabled:opacity-60">
                    {busy && <Spinner />}
                    {t('Save payment')}
                  </button>
                </form>
              )}

              <div className="flex flex-col gap-space-xs">
                <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('History')}</span>
                {ledger.length === 0 && <p className="text-on-surface-variant">{t('No entries yet.')}</p>}
                {ledger.map((l) => {
                  const credit = l.entry_type === 'credit'
                  const label = credit ? t('Bill') : l.entry_type === 'reversal' ? t('Bill cancelled') : `${t('Paid')} · ${t(METHODS.find((m) => m.value === l.payment_method)?.label ?? '')}`
                  return (
                    <div key={l.id} className="flex items-center justify-between gap-space-sm py-2 border-b border-surface-container">
                      <div className="min-w-0">
                        <p className="font-label-md text-label-md text-on-surface">{label}{l.note ? ` · ${l.note}` : ''}</p>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">{new Date(l.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                      </div>
                      <span className={`font-numeric-pos-md text-numeric-pos-md shrink-0 ${credit ? 'text-error' : 'text-tertiary'}`}>
                        {credit ? '+' : '−'}{rupees(l.amount)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </section>
  )
}
