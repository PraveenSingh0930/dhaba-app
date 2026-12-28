import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import SortSelect from '../components/SortSelect'
import { supabase } from '../lib/supabase'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import Receipt from '../components/Receipt'
import { canManageMenu } from '../lib/permissions'
import { rupees, rupeesShort, dateTime, localDate, startOfLocalDay, endOfLocalDay, qty as fmtQty } from '../lib/format'
import { OrdersSkeleton } from '../components/Skeleton'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'
import { useConfirm } from '../lib/confirm'

const PAY = {
  upi: { label: 'UPI / QR', icon: 'qr_code_2' },
  cash: { label: 'Cash', icon: 'payments' },
  card: { label: 'Card', icon: 'credit_card' },
  udhaar: { label: 'Udhaar', icon: 'account_balance_wallet' },
}

const RANGES = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'Past 7 Days' },
]

function bounds(range) {
  const today = localDate(0)
  if (range === 'yesterday') return { from: localDate(1), to: localDate(1) }
  if (range === 'week') return { from: localDate(6), to: today }
  return { from: today, to: today }
}

const typeText = (o) => (o.order_type === 'dine_in' ? `${t("Dine-in")} ${o.table_label ?? ''}`.trim() : 'Takeaway')

const ORDER_SORTS = [
  { id: 'latest', label: 'Latest' },
  { id: 'oldest', label: 'Oldest' },
  { id: 'high', label: 'Amount: high to low' },
  { id: 'low', label: 'Amount: low to high' },
]

function sortRows(list, sort) {
  const copy = [...list]
  const time = (r) => new Date(r.created_at).getTime()
  const amount = (r) => Number(r.grand_total)
  if (sort === 'oldest') return copy.sort((a, b) => time(a) - time(b))
  if (sort === 'high') return copy.sort((a, b) => amount(b) - amount(a))
  if (sort === 'low') return copy.sort((a, b) => amount(a) - amount(b))
  return copy.sort((a, b) => time(b) - time(a))
}

export default function Orders({ me, tenant }) {
  const confirm = useConfirm()
  const [range, setRange] = useState('today')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('latest')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [usage, setUsage] = useState([])
  const [reason, setReason] = useState('')
  const [, setError] = useToastError()
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const canCancel = me.role === 'admin'

  const [ready, setReady] = useState(false)

  async function load() {
    setLoading(true)
    try {
      await loadBills()
    } finally {
      setLoading(false)
      setReady(true)
    }
  }

  async function loadBills() {
    setError('')
    const b = bounds(range)
    const { data, error } = await supabase
      .from('orders')
      .select('id, bill_no, order_type, table_label, discount_total, discount_pct, subtotal, tax_total, round_off, grand_total, payment_method, stock_deducted, status, cancelled_at, cancel_reason, created_at, order_items(item_name, unit_price, qty, line_total), profiles!created_by(full_name)')
      .eq('tenant_id', tenant.id)
      .gte('created_at', startOfLocalDay(b.from))
      .lte('created_at', endOfLocalDay(b.to))
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) return setError(error.message)
    setRows(data)
    setSelectedId((prev) => (data.some((r) => r.id === prev) ? prev : data[0]?.id ?? null))
  }

  useEffect(() => {
    load()
  }, [range])

  const selected = rows.find((r) => r.id === selectedId) || null

  // Ingredients used by the selected bill
  useEffect(() => {
    if (!selected) return setUsage([])
    supabase
      .from('stock_movements')
      .select('qty, unit, ingredients(name)')
      .eq('tenant_id', tenant.id)
      .eq('movement_type', 'sale')
      .eq('reason', `Bill #${selected.bill_no}`)
      .then(({ data }) => setUsage(data || []))
  }, [selectedId, rows])

  const q = search.trim().toLowerCase()
  const shown = rows.filter((r) => {
    if (filter !== 'all' && r.status !== filter) return false
    if (!q) return true
    return (
      String(r.bill_no).includes(q) ||
      (r.table_label || '').toLowerCase().includes(q) ||
      r.payment_method.includes(q) ||
      (r.profiles?.full_name || '').toLowerCase().includes(q)
    )
  })
  const sorted = sortRows(shown, sort)
  const paidCount = rows.filter((r) => r.status === 'paid').length
  const cancelledCount = rows.filter((r) => r.status === 'cancelled').length

  async function cancelBill() {
    setError('')
    setMessage('')
    if (!reason.trim()) return setError(t("Enter a reason for cancelling the bill."))
    const ok = await confirm({ title: t("Cancel this bill?"), message: t("Cancel bill #{no} and put its stock back?", { no: selected.bill_no }), confirmLabel: t("Cancel bill") })
    if (!ok) return
    setCancelling(true)
    const { error } = await supabase.rpc('cancel_bill', { p_order: selected.id, p_reason: reason.trim() })
    setCancelling(false)
    if (error) return setError(error.message)
    setReason('')
    setMessage(t("Bill #{no} cancelled and stock restored", { no: selected.bill_no }))
    load()
  }

  if (!ready) return <OrdersSkeleton />

  return (
    <section className="flex flex-col gap-space-lg">
      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md bg-surface-container-lowest p-space-md rounded-xl shadow-sm">
        <div className="flex flex-wrap items-center gap-space-md flex-1">
          <div className="relative min-w-[260px] sm:w-80">
            <Icon name="search" className="absolute left-space-md top-1/2 -translate-y-1/2 text-secondary text-[20px]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("Search by bill #, table, payment, staff...")}
              className="w-full pl-10 pr-space-md py-2.5 bg-surface-container-low text-on-surface font-body-md text-body-md rounded-lg focus:outline-none focus:bg-surface-container-high transition-colors"
            />
          </div>
          <div className="inline-flex max-w-full overflow-x-auto p-1 bg-surface-container-low rounded-lg gap-space-xs">
            {RANGES.map((r) => (
              <button
                key={r.id}
                onClick={() => setRange(r.id)}
                className={`inline-flex items-center gap-1 px-space-md py-1.5 rounded-lg font-label-md text-label-md transition-colors ${range === r.id ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-secondary hover:text-on-surface'}`}
              >
                {loading && range === r.id && <Spinner />}
                {t(r.label)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-space-xs overflow-x-auto pb-1 lg:pb-0">
          {[
            { id: 'all', label: t("All Bills"), count: rows.length },
            { id: 'paid', label: t("Paid"), count: paidCount },
            { id: 'cancelled', label: t("Cancelled"), count: cancelledCount },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`flex items-center gap-space-xs px-space-md py-2 rounded-lg font-label-md text-label-md whitespace-nowrap transition-colors ${filter === f.id ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-low text-secondary hover:text-on-surface'}`}
            >
              <span>{f.label}</span>
              <span className="bg-surface-container-high text-secondary px-1.5 py-0.5 rounded-full font-label-sm text-label-sm">{f.count}</span>
            </button>
          ))}
        </div>
      </div>

      {message && <p className="text-sm text-success">{message}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* List */}
        <div className="lg:col-span-5 flex flex-col gap-space-sm">
          <div className="flex items-center justify-between px-space-xs py-1">
            <div className="flex items-center gap-space-xs">
              <span className="font-label-md text-label-md text-secondary uppercase tracking-wider">{t("Bill logs")}</span>
              <span className="h-1 w-1 rounded-full bg-secondary" />
              <span className="font-body-sm text-body-sm text-secondary">Showing {shown.length} of {rows.length} records</span>
            </div>
            <SortSelect value={sort} onChange={setSort} options={ORDER_SORTS} />
          </div>

          {sorted.map((r) => {
            const active = r.id === selectedId
            const cancelled = r.status === 'cancelled'
            return (
              <button
                key={r.id}
                onClick={() => setSelectedId(r.id)}
                className={`relative text-left bg-surface-container-lowest p-space-md rounded-xl shadow-sm transition-all hover:bg-surface-container-low ${active ? 'shadow-md ring-2 ring-primary-container' : ''}`}
              >
                {active && <div className="absolute left-0 top-3 bottom-3 w-1 bg-primary-container rounded-r-full" />}
                <div className="flex items-start justify-between gap-space-sm">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-space-xs">
                      <span className={`font-headline-sm text-headline-sm font-bold ${cancelled ? 'line-through text-secondary' : 'text-on-surface'}`}>#{r.bill_no}</span>
                      <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm">{typeText(r)}</span>
                      {cancelled && <span className="px-2 py-0.5 rounded-full bg-error-container text-on-error-container font-label-sm text-label-sm">{t("Cancelled")}</span>}
                    </div>
                    <div className="flex items-center gap-space-xs text-secondary font-body-sm text-body-sm pt-1">
                      <Icon name="person" className="text-[14px]" />
                      <span>{r.profiles?.full_name || t("Staff")}</span>
                      <span>•</span>
                      <span>{new Date(r.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                  </div>
                  <div className="flex flex-col items-end">
                    <span className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{rupeesShort(r.grand_total)}</span>
                    <div className="flex items-center gap-1 font-label-sm text-label-sm text-secondary">
                      <Icon name={PAY[r.payment_method].icon} className="text-[13px]" />
                      <span>{t(PAY[r.payment_method].label)}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-space-sm pt-space-xs flex items-center justify-between">
                  <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-label-sm text-label-sm ${r.stock_deducted ? 'bg-tertiary-container/10 text-tertiary-container' : 'bg-surface-container-high text-secondary'}`}>
                    <Icon name={r.stock_deducted ? 'inventory_2' : 'help_outline'} className="text-[14px]" />
                    <span>{r.stock_deducted ? t("Inventory deducted") : t("Stock untracked")}</span>
                  </div>
                  <span className="font-label-sm text-label-sm text-secondary">{r.order_items.length} items</span>
                </div>
              </button>
            )
          })}
          {shown.length === 0 && <p className="text-sm text-on-surface-variant px-space-xs">{t("No bills in this range.")}</p>}
        </div>

        {/* Detail */}
        <div className="lg:col-span-7 flex flex-col gap-space-md">
          {selected ? (
            <>
              <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-md flex flex-col gap-space-lg">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-md pb-space-md bg-surface-container-low/60 -mx-space-lg -mt-space-lg p-space-lg rounded-t-xl">
                  <div className="flex items-center gap-space-md">
                    <div className="w-12 h-12 rounded-xl bg-primary-container text-on-primary-container flex items-center justify-center">
                      <Icon name="receipt" className="text-[28px]" />
                    </div>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-space-xs">
                        <span className="font-headline-lg text-headline-lg text-on-surface">#{selected.bill_no}</span>
                        <span className={`px-2 py-0.5 rounded-full font-label-sm text-label-sm font-bold uppercase tracking-wider ${selected.status === 'cancelled' ? 'bg-error-container text-on-error-container' : 'bg-tertiary-container/15 text-tertiary-container'}`}>
                          {selected.status === 'cancelled' ? t("Cancelled") : t("Settled")}
                        </span>
                      </div>
                      <span className="font-body-sm text-body-sm text-secondary">{tenant.name} • {typeText(selected)}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => window.print()}
                    className="flex items-center gap-1.5 px-space-md py-2 rounded-lg bg-primary text-on-primary font-label-md text-label-md hover:bg-primary-container transition-all active:scale-95 shadow-sm"
                  >
                    <Icon name="print" className="text-[18px]" />
                    <span>{t("Print Receipt")}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-space-sm bg-surface-container-low p-space-md rounded-lg">
                  <div className="flex flex-col">
                    <span className="font-label-sm text-label-sm text-secondary uppercase">{t("Order type")}</span>
                    <span className="font-label-lg text-label-lg text-on-surface mt-0.5">{typeText(selected)}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label-sm text-label-sm text-secondary uppercase">{t("Time logged")}</span>
                    <span className="font-label-lg text-label-lg text-on-surface mt-0.5">{dateTime(selected.created_at)}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label-sm text-label-sm text-secondary uppercase">{t("Staff")}</span>
                    <span className="font-label-lg text-label-lg text-on-surface mt-0.5">{selected.profiles?.full_name || t("Staff")}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label-sm text-label-sm text-secondary uppercase">{t("Kitchen stock")}</span>
                    <span className={`font-label-lg text-label-lg mt-0.5 flex items-center gap-1 ${selected.stock_deducted ? 'text-tertiary' : 'text-secondary'}`}>
                      <Icon name={selected.stock_deducted ? 'check_circle' : 'help_outline'} className="text-[16px]" />
                      {selected.stock_deducted ? t("Deducted") : t("Untracked")}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col">
                  <div className="flex items-center justify-between pb-space-xs mb-space-xs text-secondary font-label-sm text-label-sm uppercase tracking-wider">
                    <span>{t("Items")}</span>
                    <span>{t("Amount")}</span>
                  </div>
                  <div className="flex flex-col gap-space-xs">
                    {selected.order_items.map((i, idx) => (
                      <div key={idx} className="flex items-center justify-between bg-surface-container-low/40 p-space-sm rounded-lg">
                        <div>
                          <span className="font-headline-sm text-headline-sm text-on-surface">{i.item_name}</span>
                          <span className="font-body-sm text-body-sm text-secondary block">{i.qty} × {rupees(i.unit_price)}</span>
                        </div>
                        <span className="font-label-lg text-label-lg text-on-surface">{rupees(i.line_total)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-space-xs p-space-md rounded-xl bg-surface-container-low">
                  <span className="font-label-sm text-label-sm text-secondary uppercase">{t("Kitchen stock used")}</span>
                  {!selected.stock_deducted && <span className="font-body-sm text-body-sm text-secondary">{t("Stock was not deducted for this bill.")}</span>}
                  {selected.stock_deducted && usage.length === 0 && <span className="font-body-sm text-body-sm text-secondary">No recipe stock was used (items have no recipe).</span>}
                  {usage.map((u, idx) => (
                    <div key={idx} className="flex justify-between font-body-md text-body-md text-on-surface">
                      <span>{u.ingredients?.name}</span>
                      <span>{fmtQty(Math.abs(Number(u.qty)))} {u.unit}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col gap-1.5 p-space-md bg-surface-container-low rounded-xl">
                  {Number(selected.tax_total) > 0 && (
                    <div className="flex justify-between text-secondary font-body-md text-body-md">
                      <span>{t("Tax")}</span><span className="text-on-surface">{rupees(selected.tax_total)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-secondary font-body-md text-body-md">
                    <span>{t("Subtotal")}</span><span className="text-on-surface">{rupees(selected.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-secondary font-body-md text-body-md">
                    <span>{t("Round-off")}</span><span className="text-on-surface">{rupees(selected.round_off)}</span>
                  </div>
                  <div className="h-px bg-outline-variant/30 my-space-xs" />
                  <div className="flex justify-between items-center pt-1">
                    <div className="flex flex-col">
                      <span className="font-headline-md text-headline-md text-on-surface font-extrabold">{t("Final Billed Amount")}</span>
                      <span className="font-body-sm text-body-sm text-secondary flex items-center gap-1">
                        <Icon name={PAY[selected.payment_method].icon} className="text-[14px]" />
                        {t("Paid via")} {t(PAY[selected.payment_method].label)}
                      </span>
                    </div>
                    <span className="font-numeric-pos-lg text-numeric-pos-lg text-primary">{rupees(selected.grand_total)}</span>
                  </div>
                </div>

                {selected.status === 'cancelled' && (
                  <div className="p-space-md rounded-xl bg-error-container/40 flex flex-col gap-1">
                    <span className="font-label-md text-label-md text-on-surface font-bold">{t("Cancelled")}</span>
                    <span className="font-body-sm text-body-sm text-on-surface-variant">
                      {selected.cancel_reason} {selected.cancelled_at && `• ${dateTime(selected.cancelled_at)}`}
                    </span>
                  </div>
                )}

                {selected.status === 'paid' && canCancel && (
                  <div className="p-space-md rounded-xl bg-error-container/40 flex flex-col gap-space-sm">
                    <div className="flex items-start gap-space-sm">
                      <Icon name="lock_person" className="text-error text-[22px] mt-0.5" />
                      <div className="flex flex-col">
                        <span className="font-label-md text-label-md text-on-surface font-bold">{t("Owner override: cancel bill")}</span>
                        <span className="font-body-sm text-body-sm text-on-surface-variant">{t("Puts the kitchen stock used by this bill back into inventory.")}</span>
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-space-sm">
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder={t("Reason (required)")}
                        className="flex-1 bg-surface-container-lowest rounded-lg px-space-md py-2 font-body-md text-body-md focus:outline-none"
                      />
                      <button onClick={cancelBill} disabled={cancelling} className="inline-flex items-center justify-center gap-2 px-space-md py-2 rounded-lg bg-error text-on-error font-label-md text-label-md hover:bg-error/90 active:scale-95 transition-all whitespace-nowrap shadow-sm disabled:opacity-60">
                        {cancelling && <Spinner />}
                        Cancel Bill &amp; Restore Stock
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Print copy: lives on document.body so it prints alone (see index.css) */}
              {createPortal(
                <div id="print-receipt">
                  <Receipt
                  billNo={selected.bill_no}
                  lines={selected.order_items.map((i) => ({ name: i.item_name, qty: i.qty, price: Number(i.unit_price), amount: Number(i.unit_price) * i.qty }))}
                  subtotal={Number(selected.subtotal) + Number(selected.discount_total)}
                  discount={Number(selected.discount_total)}
                  discountPct={Number(selected.discount_pct)}
                  tax={Number(selected.tax_total)}
                  roundOff={Number(selected.round_off)}
                  total={Number(selected.grand_total)}
                  orderType={selected.order_type}
                  table={selected.table_label}
                  payment={selected.payment_method}
                  deducted={selected.stock_deducted}
                  when={new Date(selected.created_at)}
                  cashier={selected.profiles?.full_name}
                  shop={tenant}
                  />
                </div>,
                document.body,
              )}
            </>
          ) : (
            <div className="bg-surface-container-lowest p-space-lg rounded-xl text-sm text-on-surface-variant">{t("Select a bill to see its details.")}</div>
          )}
        </div>
      </div>
    </section>
  )
}

