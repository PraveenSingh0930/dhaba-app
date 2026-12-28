import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import Receipt from '../components/Receipt'
import { rupees, rupeesShort } from '../lib/format'
import { buildItemStock } from '../lib/stock'
import { loadQueue, queueBill, removeQueued, syncQueue, isNetworkError } from '../lib/offlineQueue'
import { PageSkeleton } from '../components/Skeleton'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'
import { useConfirm } from '../lib/confirm'
import { featureOn, maxDiscountPct } from '../lib/permissions'

// The shop's calendar day in India. Dishes marked sold out are sold out for this day only.
const todayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

// One dish tile. Memoised so changing one dish doesn't re-render every other tile.
const ProductCard = memo(function ProductCard({ item, out, soldOut, stock, category, qty, onAdd, onQty, onToggleSoldOut }) {
  return (
    <div className={`bg-surface-container-lowest p-space-md rounded-xl shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between ${out || soldOut ? 'opacity-60' : ''}`}>
      <div>
        <div className="flex items-center justify-between gap-1 mb-1.5">
          <span className="h-3 w-3 rounded-full bg-tertiary" />
          {soldOut ? (
            <span className="font-label-sm text-label-sm text-error bg-error-container px-1.5 py-0.5 rounded font-bold">{t('Sold out today')}</span>
          ) : (
            <span className="font-label-sm text-label-sm text-on-surface-variant bg-surface-container-low px-1.5 py-0.5 rounded">{stock}</span>
          )}
        </div>
        <h3 className="font-headline-sm text-headline-sm text-on-surface leading-snug">{item.name}</h3>
        <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-1">{category}</p>
      </div>
      <div className="mt-space-md flex flex-col gap-2 pt-space-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="whitespace-nowrap font-numeric-pos-md text-numeric-pos-md text-on-surface">{rupeesShort(item.price)}</span>
          <button
            onClick={() => onToggleSoldOut(item.id, !soldOut)}
            title={soldOut ? t('Put back on sale') : t('Mark sold out for today')}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 font-label-sm text-label-sm ${soldOut ? 'bg-surface-container-high text-on-surface' : 'bg-surface-container-low text-on-surface-variant hover:text-error'}`}
          >
            {soldOut ? t('Undo') : t('Sold out')}
          </button>
        </div>
        {qty > 0 ? (
          <div className="flex h-11 w-full items-center justify-between rounded-lg bg-primary-fixed p-1">
            <button onClick={() => onQty(item.id, qty - 1)} aria-label={t('Remove one')} className="flex h-9 w-11 items-center justify-center rounded-md text-on-primary-fixed transition-colors hover:bg-primary hover:text-on-primary">
              <Icon name="remove" className="text-[18px]" />
            </button>
            <span className="font-label-lg text-label-lg text-on-primary-fixed">{qty}</span>
            <button onClick={() => onAdd(item.id)} disabled={out || soldOut} aria-label={t('Add one')} className="flex h-9 w-11 items-center justify-center rounded-md text-on-primary-fixed transition-colors hover:bg-primary hover:text-on-primary disabled:cursor-not-allowed disabled:opacity-50">
              <Icon name="add" className="text-[18px]" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => onAdd(item.id)}
            disabled={out || soldOut}
            className="flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-primary-fixed font-label-md text-label-md text-on-primary-fixed transition-colors hover:bg-primary hover:text-on-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="add" className="text-[18px]" /> {t('Add')}
          </button>
        )}
      </div>
    </div>
  )
})

// Udhaar: pick an existing customer, or add a new one on the spot
function CustomerPicker({ customers, selected, onSelect, onCreate, busy }) {
  const [q, setQ] = useState('')
  const [phone, setPhone] = useState('')
  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 bg-primary-fixed/40 rounded-lg px-space-sm py-2">
        <div className="min-w-0">
          <p className="font-label-md text-label-md text-on-surface truncate">{selected.name}</p>
          <p className="font-body-sm text-body-sm text-on-surface-variant">{t('Owes now')} {rupees(selected.balance)}</p>
        </div>
        <button type="button" onClick={() => onSelect(null)} className="font-label-md text-label-md text-primary px-2">{t('Change')}</button>
      </div>
    )
  }
  const needle = q.trim().toLowerCase()
  const matches = customers.filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.phone.includes(needle)).slice(0, 5)
  const exact = customers.some((c) => c.name.toLowerCase() === needle)
  return (
    <div className="flex flex-col gap-space-xs">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('Find or add customer')}
        className="w-full bg-surface-container-low rounded-lg px-space-md py-space-xs font-body-md text-body-md focus:outline-none focus:bg-surface-container"
      />
      {matches.map((c) => (
        <button key={c.id} type="button" onClick={() => onSelect(c)} className="flex items-center justify-between gap-2 text-left px-space-sm py-2 rounded-lg hover:bg-surface-container-low">
          <span className="font-label-md text-label-md text-on-surface truncate">{c.name}</span>
          <span className="font-body-sm text-body-sm text-on-surface-variant shrink-0">{rupees(c.balance)}</span>
        </button>
      ))}
      {needle && !exact && (
        <div className="flex gap-space-xs">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t('Phone (optional)')}
            inputMode="tel"
            className="flex-1 min-w-0 bg-surface-container-low rounded-lg px-space-md py-space-xs font-body-md text-body-md focus:outline-none"
          />
          <button type="button" disabled={busy} onClick={() => onCreate(q.trim(), phone)} className="px-space-md rounded-lg bg-primary text-on-primary font-label-md text-label-md disabled:opacity-60">
            {t('Add "{name}"', { name: q.trim() })}
          </button>
        </div>
      )}
    </div>
  )
}

const PAYMENTS = [
  { value: 'upi', label: 'UPI / QR', icon: 'qr_code_2' },
  { value: 'cash', label: 'Cash', icon: 'payments' },
  { value: 'card', label: 'Card', icon: 'credit_card' },
  { value: 'udhaar', label: 'Udhaar', icon: 'account_balance_wallet' },
]

export default function Billing({ me, tenant }) {
  const confirm = useConfirm()
  const [categories, setCategories] = useState([])
  const [discountInput, setDiscountInput] = useState('')
  const [items, setItems] = useState([])
  const [recipes, setRecipes] = useState([])
  const [ingredients, setIngredients] = useState([])
  const [units, setUnits] = useState({})
  const [customers, setCustomers] = useState([])
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState({})
  const [orderType, setOrderType] = useState('dine_in')
  const [table, setTable] = useState('')
  const [deduct, setDeduct] = useState(true)
  const [payment, setPayment] = useState('upi')
  const [customer, setCustomer] = useState(null)
  const [custBusy, setCustBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [, setError] = useToastError()
  const [tableError, setTableError] = useState('')
  const [message, setMessage] = useState('')
  const [bill, setBill] = useState(null) // last bill, shown on the receipt
  const [sheetOpen, setSheetOpen] = useState(false) // phones: cart opens as a sheet
  const [paidCheck, setPaidCheck] = useState(null) // bill waiting for the cashier's payment answer
  const [online, setOnline] = useState(() => navigator.onLine)
  const [pending, setPending] = useState(() => loadQueue(tenant.id))
  const syncing = useRef(false)
  const [ready, setReady] = useState(false)

  async function loadCustomers() {
    const { data, error } = await supabase
      .from('customer_balances')
      .select('id, name, phone, balance')
      .eq('tenant_id', tenant.id)
      .order('name')
    if (!error) setCustomers(data.map((c) => ({ ...c, balance: Number(c.balance) })))
  }

  async function load() {
    const [c, m, r, i, u] = await Promise.all([
      supabase.from('categories').select('id, name, sort_order').eq('tenant_id', tenant.id).eq('is_active', true).order('sort_order').order('name'),
      supabase.from('menu_items').select('id, name, price, tax_percent, unit, category_id, sold_out_on').eq('tenant_id', tenant.id).eq('is_active', true).order('name'),
      supabase.from('recipes').select('menu_item_id, ingredient_id, qty, unit').eq('tenant_id', tenant.id),
      supabase.from('ingredients').select('id, name, unit, current_qty').eq('tenant_id', tenant.id).eq('is_active', true),
      supabase.from('units').select('code, factor'),
    ])
    const err = c.error || m.error || r.error || i.error || u.error
    if (err) return setError(err.message)
    setCategories(c.data)
    setItems(m.data)
    setRecipes(r.data)
    setIngredients(i.data)
    setUnits(Object.fromEntries(u.data.map((x) => [x.code, Number(x.factor)])))
    loadCustomers()
  }

  const refreshPending = useCallback(() => setPending(loadQueue(tenant.id)), [tenant.id])

  // Sends bills saved while offline. Safe to call often: only one run at a time.
  async function runSync() {
    if (syncing.current || !navigator.onLine || loadQueue(tenant.id).length === 0) return
    syncing.current = true
    const { sent, failed } = await syncQueue(tenant.id)
    syncing.current = false
    refreshPending()
    if (sent.length) {
      setMessage(t('{n} offline bill(s) sent. Bill numbers: {nos}', { n: sent.length, nos: sent.join(', ') }))
      load()
    }
    if (failed) setError(t('Some offline bills could not be saved. See the list above.'))
  }

  useEffect(() => {
    load().finally(() => setReady(true))
  }, [tenant.id])

  useEffect(() => {
    refreshPending()
    runSync()
    const timer = setInterval(runSync, 30000)
    const up = () => {
      setOnline(true)
      runSync()
    }
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [tenant.id])

  const itemStock = useMemo(() => buildItemStock(recipes, ingredients, units), [recipes, ingredients, units])
  const byId = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items])
  const categoryName = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c.name])), [categories])
  const today = todayKey()

  const lines = Object.entries(cart)
    .filter(([itemId, qty]) => qty > 0 && byId[itemId])
    .map(([itemId, qty]) => ({ item: byId[itemId], qty }))
  const itemCount = lines.reduce((sum, l) => sum + l.qty, 0)

  // Discount: admin up to 100%, manager up to 10%. The database checks the same cap when the bill is saved.
  const maxDiscount = maxDiscountPct(me.role)
  const discountPct = Math.min(Math.max(Number(discountInput) || 0, 0), maxDiscount)

  // Totals shown on screen. The database recalculates them with the same steps when the bill is saved.
  const cents = (x) => Math.round(x * 100) / 100
  const priced = lines.map((l) => {
    const gross = Number(l.item.price) * l.qty
    const discount = cents((gross * discountPct) / 100)
    const net = gross - discount
    return { gross, discount, tax: cents((net * Number(l.item.tax_percent)) / 100) }
  })
  const subtotal = priced.reduce((sum, p) => sum + p.gross, 0)
  const discountTotal = priced.reduce((sum, p) => sum + p.discount, 0)
  const tax = priced.reduce((sum, p) => sum + p.tax, 0)
  const grand = Math.round(subtotal - discountTotal + tax)
  const roundOff = grand - (subtotal - discountTotal + tax)

  // A new or cleared cart starts without a discount
  useEffect(() => {
    if (lines.length === 0) setDiscountInput('')
  }, [lines.length])

  const draft = lines.length
    ? {
        billNo: null,
        lines: lines.map((l) => ({ name: l.item.name, qty: l.qty, price: Number(l.item.price), amount: Number(l.item.price) * l.qty })),
        subtotal, discount: discountTotal, discountPct, tax, roundOff, total: grand,
        orderType, table: table.trim(), payment, deducted: deduct,
        customerName: payment === 'udhaar' ? customer?.name ?? null : null,
        when: new Date(), cashier: me.full_name,
      }
    : null
  const shown = draft || bill

  const visible = items.filter((i) => {
    if (category !== 'all' && i.category_id !== category) return false
    return !search.trim() || i.name.toLowerCase().includes(search.trim().toLowerCase())
  })

  const addOne = useCallback((itemId) => {
    setCart((c) => ({ ...c, [itemId]: (c[itemId] || 0) + 1 }))
  }, [])

  const setQty = useCallback((itemId, qty) => {
    setCart((c) => {
      const next = { ...c }
      if (qty <= 0) delete next[itemId]
      else next[itemId] = qty
      return next
    })
  }, [])

  async function toggleSoldOut(itemId, out) {
    setError('')
    const { error } = await supabase.rpc('set_item_sold_out', { p_item: itemId, p_sold_out: out })
    if (error) return setError(error.message)
    setItems((list) => list.map((i) => (i.id === itemId ? { ...i, sold_out_on: out ? today : null } : i)))
  }

  async function createCustomer(name, phone) {
    setError('')
    setCustBusy(true)
    const { data, error } = await supabase.rpc('add_customer', { p_tenant: tenant.id, p_name: name, p_phone: phone })
    setCustBusy(false)
    if (error) return setError(error.message)
    await loadCustomers()
    setCustomer({ id: data, name, phone, balance: 0 })
  }

  function stockLabel(item) {
    const s = itemStock[item.id]
    return s === undefined ? t('Always ready') : t('Stock: {s}', { s })
  }

  function outOfStock(item) {
    const s = itemStock[item.id]
    return deduct && s !== undefined && s <= 0
  }

  async function generateBill() {
    setError('')
    setMessage('')
    if (!draft) return setError(t('Add at least one item.'))
    if (orderType === 'dine_in' && !table.trim()) return setTableError(t('Enter the table number for dine-in.'))
    if (payment === 'udhaar' && !customer) return setError(t('Choose the customer for this udhaar bill.'))
    if (payment === 'udhaar' && !online) return setError(t('Udhaar needs internet. Choose another payment method.'))

    const ref = crypto.randomUUID()
    const payload = {
      lines: lines.map((l) => ({ menu_item_id: l.item.id, qty: l.qty })),
      orderType,
      table: table.trim(),
      payment,
      deduct,
      customerId: payment === 'udhaar' ? customer.id : null,
      discountPct,
      ref,
    }

    // Print first, then ask whether the payment came in. Stock is updated only after Yes.
    setBill({ ...draft, billNo: null, when: new Date() })
    setTimeout(() => {
      window.print()
      setPaidCheck({ payload, draft, grand, itemCount, customer })
    }, 300)
  }

  async function confirmPaid() {
    const { payload, draft: d, grand: g, itemCount: n, customer: c } = paidCheck
    setPaidCheck(null)
    setError('')
    setBusy(true)
    const { data, error } = await supabase.rpc('create_bill', {
      p_tenant_id: tenant.id,
      p_lines: payload.lines,
      p_order_type: payload.orderType,
      p_table: payload.table,
      p_payment: payload.payment,
      p_deduct: payload.deduct,
      p_customer_id: payload.customerId,
      p_client_ref: payload.ref,
      p_discount_pct: payload.discountPct ?? 0,
    })
    setBusy(false)

    if (error && isNetworkError(error)) {
      // No connection: keep the bill on this phone. The same ref means it is never saved twice.
      queueBill(tenant.id, {
        ...payload,
        summary: { total: g, count: n, customer: c?.name ?? null, payment: payload.payment },
      })
      refreshPending()
      setBill({ ...d, billNo: null, pending: true, when: new Date() })
      setCart({})
      setTable('')
      setCustomer(null)
      setSheetOpen(false)
      setMessage(t('No internet. The bill is saved on this phone and will be sent when it is back.'))
      return
    }
    if (error) return setError(error.message)

    const row = data[0]
    setBill({ ...d, billNo: row.out_bill_no, total: Number(row.out_grand_total), when: new Date() })
    setCart({})
    setTable('')
    setCustomer(null)
    setSheetOpen(false)
    setMessage(t('Bill #{no} saved', { no: row.out_bill_no }))
    load()
  }

  function notPaid() {
    setPaidCheck(null)
    setBill(null)
    setMessage(t('Bill not saved. Your cart is still here.'))
  }

  async function discardPending(ref) {
    const ok = await confirm({
      title: t('Discard this offline bill?'),
      message: t('It has not been sent yet. It will be removed from this phone and cannot be recovered.'),
      confirmLabel: t('Discard'),
    })
    if (!ok) return
    removeQueued(tenant.id, ref)
    refreshPending()
  }

  function shareWhatsApp() {
    if (!shown) return
    const text = [
      tenant.name,
      shown.billNo ? t('Bill #{no}', { no: shown.billNo }) : t('Draft bill'),
      ...shown.lines.map((l) => `${l.name} x${l.qty} = ${rupees(l.amount)}`),
      t('Total: {amt}', { amt: rupees(shown.total) }),
    ].join('\n')
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }

  if (!ready) return <PageSkeleton variant="billing" />

  // The cart. Shown in the right column on desktop and in the sheet on phones.
  const cartBody = (
    <>
      <div className="p-space-md bg-surface-container-low/60 flex items-center justify-between">
        <div className="flex items-center gap-space-xs bg-surface-container p-1 rounded-lg">
          <button
            onClick={() => setOrderType('dine_in')}
            className={`px-space-md py-1 rounded-md font-label-md text-label-md transition-all ${orderType === 'dine_in' ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant hover:text-on-surface'}`}
          >
            {t('Dine-In')}
          </button>
          <button
            onClick={() => setOrderType('takeaway')}
            className={`px-space-md py-1 rounded-md font-label-md text-label-md transition-all ${orderType === 'takeaway' ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant hover:text-on-surface'}`}
          >
            {t('Takeaway')}
          </button>
        </div>
        <span className="font-label-sm text-label-sm text-primary uppercase font-bold tracking-wider">{t('Active Cart')}</span>
      </div>

      {orderType === 'dine_in' && (
        <div className="px-space-md pt-space-sm">
          <input
            value={table}
            onChange={(e) => {
              setTable(e.target.value)
              setTableError('')
            }}
            placeholder={t('Table number (e.g. T-04 or 4)')}
            className={`w-full bg-surface-container-low rounded-lg px-space-md py-space-xs font-body-md text-body-md focus:outline-none focus:bg-surface-container ${tableError ? 'ring-2 ring-error' : ''}`}
          />
          {tableError && <p className="text-sm text-error mt-1">{tableError}</p>}
        </div>
      )}

      <div className="px-space-md py-space-xs bg-tertiary-fixed/30 flex items-center justify-between mt-space-sm">
        <label className="flex items-center gap-space-xs cursor-pointer select-none">
          <input type="checkbox" checked={deduct} onChange={(e) => setDeduct(e.target.checked)} className="w-4 h-4 rounded accent-primary" />
          <span className="font-label-md text-label-md text-on-surface">{t('Deduct kitchen stock')}</span>
        </label>
        <span className={`font-label-sm text-label-sm px-2 py-0.5 rounded-full font-medium ${deduct ? 'bg-tertiary-container text-on-tertiary' : 'bg-surface-container-high text-secondary'}`}>
          {deduct ? t('Auto-Sync On') : t('Auto-Sync Off')}
        </span>
      </div>

      <div className="p-space-md flex flex-col gap-space-sm max-h-[340px] overflow-y-auto">
        {lines.length === 0 && <p className="text-sm text-on-surface-variant">{t('Tap a dish to add it to the cart.')}</p>}
        {lines.map((l) => (
          <div key={l.item.id} className="flex items-center justify-between gap-space-xs p-space-xs bg-surface-container-low rounded-lg">
            <div className="flex items-center gap-space-xs min-w-0 flex-1">
              <span className="h-2 w-2 rounded-full bg-tertiary shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-label-md text-label-md text-on-surface truncate">{l.item.name}</p>
                <p className="font-body-sm text-body-sm text-on-surface-variant">{rupeesShort(l.item.price)} {t('each')}</p>
              </div>
            </div>
            <div className="flex items-center gap-space-xs shrink-0">
              <div className="flex items-center bg-surface-container-lowest rounded-lg p-0.5">
                <button onClick={() => setQty(l.item.id, l.qty - 1)} aria-label={t('Remove one')} className="w-9 h-9 lg:w-7 lg:h-7 flex items-center justify-center rounded text-on-surface hover:bg-surface-container-high transition-colors">
                  <Icon name="remove" className="text-[14px]" />
                </button>
                <span className="w-6 text-center font-label-md text-label-md text-on-surface">{l.qty}</span>
                <button onClick={() => setQty(l.item.id, l.qty + 1)} aria-label={t('Add one')} className="w-9 h-9 lg:w-7 lg:h-7 flex items-center justify-center rounded text-on-surface hover:bg-surface-container-high transition-colors">
                  <Icon name="add" className="text-[14px]" />
                </button>
              </div>
              <span className="font-label-md text-label-md text-on-surface w-14 text-right">{rupeesShort(Number(l.item.price) * l.qty)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-auto p-space-md bg-surface-container-low/40 flex flex-col gap-space-xs">
        <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
          <span>{t('Subtotal')}</span>
          <span className="font-numeric-pos-md text-on-surface">{rupees(subtotal)}</span>
        </div>
        {maxDiscount > 0 && lines.length > 0 && (
          <div className="flex items-center justify-between gap-2 font-body-sm text-body-sm text-on-surface-variant">
            <label htmlFor="bill-discount">{t('Discount')}</label>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-on-surface-variant">{t('Max {max}%', { max: maxDiscount })}</span>
              <div className="flex items-center rounded-lg border border-outline-variant bg-surface-container-lowest pr-2">
                <input
                  id="bill-discount"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max={maxDiscount}
                  step="0.5"
                  placeholder="0"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  onBlur={() => setDiscountInput(discountPct ? String(discountPct) : '')}
                  className="w-16 bg-transparent px-2 py-1.5 text-right font-numeric-pos-md text-on-surface outline-none"
                />
                <span className="text-on-surface-variant">%</span>
              </div>
            </div>
          </div>
        )}
        {discountTotal > 0 && (
          <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
            <span>{t('Discount ({pct}%)', { pct: discountPct })}</span>
            <span className="font-body-md text-body-md text-success">-{rupees(discountTotal)}</span>
          </div>
        )}
        {tax > 0 && (
          <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
            <span>{t('Tax')}</span>
            <span className="font-body-md text-body-md text-on-surface">{rupees(tax)}</span>
          </div>
        )}
        <div className="flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
          <span>{t('Round-off')}</span>
          <span className="font-body-md text-body-md text-on-surface">{rupees(roundOff)}</span>
        </div>
        <div className="pt-space-xs mt-space-xs flex items-center justify-between">
          <span className="font-headline-md text-headline-md text-on-surface">{t('Grand Total')}</span>
          <span className="font-numeric-pos-lg text-numeric-pos-lg text-primary">{rupeesShort(grand)}</span>
        </div>

        <div className="pt-space-sm flex flex-col gap-1.5">
          <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('Payment Method')}</span>
          <div className="grid grid-cols-4 gap-space-xs">
            {PAYMENTS.filter((p) => p.value !== 'udhaar' || featureOn(tenant, 'udhaar')).map((p) => {
              const blocked = p.value === 'udhaar' && !online
              return (
                <button
                  key={p.value}
                  onClick={() => setPayment(p.value)}
                  disabled={blocked}
                  title={blocked ? t('Udhaar needs internet') : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 py-2 px-space-xs rounded-lg font-label-md text-label-md transition-all disabled:opacity-40 ${payment === p.value ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-high text-on-surface hover:bg-surface-variant'}`}
                >
                  <Icon name={p.icon} className="text-[16px]" />
                  {t(p.label)}
                </button>
              )
            })}
          </div>
        </div>

        {payment === 'udhaar' && (
          <div className="pt-space-sm">
            <CustomerPicker
              customers={customers}
              selected={customer}
              onSelect={setCustomer}
              onCreate={createCustomer}
              busy={custBusy}
            />
          </div>
        )}

        <button
          onClick={generateBill}
          disabled={busy || !draft}
          className="mt-space-sm w-full py-3.5 px-space-md rounded-xl bg-primary hover:bg-primary-container text-on-primary font-headline-sm text-headline-sm flex items-center justify-center gap-space-sm shadow-md hover:shadow-lg active:scale-[0.99] transition-all disabled:opacity-50"
        >
          {busy ? <Spinner className="text-[24px]" /> : <Icon name="print" className="text-[24px]" />}
          <span>{busy ? t('Saving...') : t('Generate & Print Bill ({amt})', { amt: rupeesShort(grand) })}</span>
        </button>
      </div>
    </>
  )

  return (
    <section className="flex flex-col gap-space-lg pb-28 lg:pb-0">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-md">
          <div className="hidden md:flex p-space-xs bg-primary-fixed rounded-xl items-center justify-center">
            <Icon name="point_of_sale" className="text-primary text-[28px]" />
          </div>
          <div>
            <div className="flex items-center gap-space-xs">
              <h1 className="font-headline-md md:font-headline-lg text-headline-md md:text-headline-lg text-on-surface tracking-tight">{t('Express Counter POS')}</h1>
              <span className="hidden md:inline bg-tertiary-fixed text-on-tertiary-fixed font-label-sm text-label-sm px-space-xs py-0.5 rounded-full uppercase tracking-wider">{t('Fast Lane')}</span>
            </div>
            <p className="hidden md:block font-body-sm text-body-sm text-on-surface-variant">{t('Live stock • 80mm thermal receipts')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-space-sm bg-surface-container-lowest p-space-xs rounded-xl shadow-sm">
          {!online && (
            <div className="flex items-center gap-1 px-space-sm py-1 bg-error-container text-error rounded-lg">
              <Icon name="cloud_off" className="text-[18px]" />
              <span className="font-label-md text-label-md">{t('Offline')}</span>
            </div>
          )}
          <div className="flex items-center gap-space-xs px-space-sm py-1 bg-surface-container-low rounded-lg">
            <Icon name="table_restaurant" className="text-primary text-[18px]" />
            <span className="font-label-md text-label-md text-on-surface">{orderType === 'dine_in' && table.trim() ? `${t('Table')} ${table.trim()}` : t('Takeaway')}</span>
          </div>
          <div className="h-4 w-px bg-surface-variant" />
          <div className="flex items-center gap-space-xs px-space-sm py-1">
            <Icon name="inventory_2" className={`text-[18px] ${deduct ? 'text-tertiary-container' : 'text-secondary'}`} />
            <span className={`font-label-md text-label-md ${deduct ? 'text-tertiary-container' : 'text-secondary'}`}>{deduct ? t('Live Stock Active') : t('Stock Untracked')}</span>
          </div>
          <div className="h-4 w-px bg-surface-variant" />
          <button
            onClick={() => { setCart({}); setTable(''); setCustomer(null); setDiscountInput('') }}
            className="px-space-sm py-1 font-label-md text-label-md text-secondary hover:text-error transition-colors flex items-center gap-1"
          >
            <Icon name="restart_alt" className="text-[16px]" /> {t('Reset')}
          </button>
        </div>
      </div>

      {message && <p className="text-sm text-success">{message}</p>}

      {pending.length > 0 && (
        <section className="bg-tertiary-fixed/30 rounded-xl p-space-md flex flex-col gap-space-sm">
          <div className="flex flex-wrap items-center justify-between gap-space-sm">
            <span className="font-label-md text-label-md text-on-surface">{t('{n} bill(s) saved on this phone, waiting to send', { n: pending.length })}</span>
            <button onClick={runSync} disabled={!online || syncing.current} className="px-space-md py-1.5 rounded-lg bg-primary text-on-primary font-label-md text-label-md disabled:opacity-50">
              {t('Send now')}
            </button>
          </div>
          {pending.map((b) => (
            <div key={b.ref} className="flex items-center justify-between gap-space-sm font-body-sm text-body-sm text-on-surface">
              <span className="min-w-0 truncate">
                {new Date(b.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · {b.summary?.count} {t('items')} · {rupeesShort(b.summary?.total ?? 0)}
                {b.summary?.customer ? ` · ${b.summary.customer}` : ''}
                {b.error ? <span className="text-error"> — {b.error}</span> : ''}
              </span>
              {b.error && (
                <button onClick={() => discardPending(b.ref)} className="shrink-0 text-error font-label-md text-label-md px-2">{t('Discard')}</button>
              )}
            </div>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* Menu */}
        <section className="lg:col-span-5 flex flex-col gap-space-md">
          <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col gap-space-sm">
            <div className="relative w-full">
              <Icon name="search" className="absolute left-space-md top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('Search dishes (e.g. Roti, Paneer, Chicken)...')}
                className="w-full bg-surface-container-low text-on-surface placeholder:text-on-surface-variant pl-10 pr-space-md py-space-sm rounded-lg font-body-md text-body-md focus:outline-none focus:bg-surface-container-high transition-colors"
              />
            </div>
            <div className="flex items-center gap-space-xs overflow-x-auto pb-1">
              <button
                onClick={() => setCategory('all')}
                className={`px-space-md py-2 lg:py-1.5 rounded-lg font-label-md text-label-md whitespace-nowrap transition-all ${category === 'all' ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'}`}
              >
                {t('All Items')} ({items.length})
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  className={`px-space-md py-2 lg:py-1.5 rounded-lg font-label-md text-label-md whitespace-nowrap transition-all ${category === c.id ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-2 gap-space-sm">
            {visible.map((i) => (
              <ProductCard
                key={i.id}
                item={i}
                out={outOfStock(i)}
                soldOut={i.sold_out_on === today}
                stock={stockLabel(i)}
                category={categoryName[i.category_id]}
                qty={cart[i.id] || 0}
                onAdd={addOne}
                onQty={setQty}
                onToggleSoldOut={toggleSoldOut}
              />
            ))}
            {visible.length === 0 && <p className="col-span-2 text-sm text-on-surface-variant">{t('No items. Add them in the Menu tab.')}</p>}
          </div>
        </section>

        {/* Cart: desktop column */}
        <section className="hidden lg:flex lg:col-span-4 bg-surface-container-lowest rounded-xl shadow-sm flex-col overflow-hidden">
          {cartBody}
        </section>

        {/* Receipt preview: desktop only (phones print from the cart sheet) */}
        <section className="hidden lg:flex lg:col-span-3 flex-col gap-space-sm">
          <div className="bg-surface-container-lowest p-space-xs rounded-xl shadow-sm flex items-center justify-between gap-1 no-print">
            <button
              onClick={() => window.print()}
              disabled={!shown}
              className="flex-1 py-1.5 px-2 bg-primary-fixed hover:bg-primary text-on-primary-fixed hover:text-on-primary rounded-lg font-label-sm text-label-sm flex items-center justify-center gap-1 transition-colors disabled:opacity-50"
            >
              <Icon name="print" className="text-[16px]" /> {t('Print (Thermal)')}
            </button>
            <button
              onClick={shareWhatsApp}
              disabled={!shown}
              className="flex-1 py-1.5 px-2 bg-surface-container-low hover:bg-surface-container-high text-on-surface rounded-lg font-label-sm text-label-sm flex items-center justify-center gap-1 transition-colors disabled:opacity-50"
            >
              <Icon name="send" className="text-[16px]" /> {t('WhatsApp')}
            </button>
          </div>
          {shown ? (
            <Receipt {...shown} shop={tenant} />
          ) : (
            <div className="bg-surface-container-lowest p-space-md rounded-xl text-sm text-on-surface-variant text-center">
              {t('Add items to see the receipt preview.')}
            </div>
          )}
        </section>
      </div>

      {/* The bill to print. Always in the page, so it prints on phones too (the screen hides the desktop receipt there). */}
      {createPortal(<div id="print-receipt">{shown && <Receipt {...shown} shop={tenant} />}</div>, document.body)}

      {paidCheck && (
        <div className="fixed inset-0 z-[60] bg-inverse-surface/60 flex items-center justify-center p-4">
          <div role="alertdialog" aria-modal="true" aria-labelledby="paid-check-title" className="bg-surface-container-lowest rounded-2xl shadow-xl p-space-lg w-full max-w-sm text-center">
            <Icon name="payments" className="text-[40px] text-primary" />
            <h2 id="paid-check-title" className="font-headline-md text-headline-md mt-2">{t('Payment received?')}</h2>
            <p className="font-body-md text-body-md text-on-surface-variant mt-1">{t('Amount: {amt}. Stock is updated only after you confirm.', { amt: rupees(paidCheck.grand) })}</p>
            <div className="grid grid-cols-2 gap-3 mt-5">
              <button onClick={notPaid} disabled={busy} className="py-3 rounded-lg bg-surface-container-high text-on-surface font-label-md text-label-md disabled:opacity-50">{t('No')}</button>
              <button onClick={confirmPaid} disabled={busy} className="py-3 rounded-lg bg-primary text-on-primary font-label-md text-label-md disabled:opacity-50">{t('Yes, paid')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Phones: cart bar above the footer */}
      {itemCount > 0 && !sheetOpen && (
        <div className="lg:hidden fixed inset-x-0 bottom-10 z-30 px-gutter pb-2 no-print">
          <button
            onClick={() => setSheetOpen(true)}
            className="w-full flex items-center justify-between gap-space-sm bg-primary text-on-primary rounded-xl px-space-md py-3 shadow-lg active:scale-[0.99] transition-all"
          >
            <span className="flex items-center gap-2 font-label-lg text-label-lg">
              <span className="bg-on-primary/20 rounded-lg px-2 py-0.5">{itemCount}</span>
              {t('View cart')}
            </span>
            <span className="font-numeric-pos-md text-numeric-pos-md">{rupeesShort(grand)}</span>
          </button>
        </div>
      )}

      {/* Phones: cart sheet */}
      {sheetOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-inverse-surface/60 flex items-end" onClick={() => setSheetOpen(false)}>
          <div className="w-full max-h-[92dvh] bg-surface-container-lowest rounded-t-2xl shadow-2xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-space-md pt-space-sm pb-space-xs">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">{t('Active Cart')}</h2>
              <button onClick={() => setSheetOpen(false)} aria-label={t('Close cart')} className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant">
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="overflow-y-auto flex flex-col">
              {cartBody}
              {shown && (
                <div className="grid grid-cols-2 gap-space-xs p-space-md pt-0 no-print">
                  <button onClick={() => window.print()} className="py-2.5 rounded-lg bg-primary-fixed text-on-primary-fixed font-label-md text-label-md flex items-center justify-center gap-1">
                    <Icon name="print" className="text-[16px]" /> {t('Print (Thermal)')}
                  </button>
                  <button onClick={shareWhatsApp} className="py-2.5 rounded-lg bg-surface-container-low text-on-surface font-label-md text-label-md flex items-center justify-center gap-1">
                    <Icon name="send" className="text-[16px]" /> {t('WhatsApp')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
