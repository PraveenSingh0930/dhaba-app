import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from '../components/Icon'
import TrendAnalytics from '../components/TrendAnalytics'
import { rupees, rupeesShort, dateTime, qty as fmtQty } from '../lib/format'
import { SkeletonRows } from '../components/Skeleton'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'

const RANGES = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'Last 7D' },
]

const PAY = {
  upi: { label: 'UPI', icon: 'qr_code_2', bar: 'bg-primary' },
  udhaar: { label: 'Udhaar', icon: 'account_balance_wallet', bar: 'bg-secondary' },
  cash: { label: 'Cash', icon: 'payments', bar: 'bg-secondary' },
  card: { label: 'Card', icon: 'credit_card', bar: 'bg-surface-dim' },
}

// Local midnight, offset in days from today
function dayStart(offset) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return d
}

// Current window and the previous window to compare against
function windowsFor(range) {
  const now = new Date()
  if (range === 'yesterday') return { start: dayStart(-1), end: dayStart(0), prevStart: dayStart(-2), prevEnd: dayStart(-1) }
  if (range === 'week') return { start: dayStart(-6), end: now, prevStart: dayStart(-13), prevEnd: dayStart(-6) }
  return { start: dayStart(0), end: now, prevStart: dayStart(-1), prevEnd: dayStart(0) }
}

const sumOf = (rows, key) => rows.reduce((s, r) => s + Number(r[key]), 0)

export default function Dashboard({ onNavigate, tenant }) {
  const [range, setRange] = useState('today')
  const [orders, setOrders] = useState([])
  const [stock, setStock] = useState([])
  const [, setError] = useToastError()
  const [, setLoading] = useState(false)
  const [trendOrders, setTrendOrders] = useState([])
  const [menuNames, setMenuNames] = useState([])

  // Last 30 days of paid bills and active dishes, for the analytics panels below
  useEffect(() => {
    const since = dayStart(-29).toISOString()
    Promise.all([
      supabase
        .from('orders')
        .select('created_at, grand_total, order_items(item_name)')
        .eq('tenant_id', tenant.id)
        .eq('status', 'paid')
        .gte('created_at', since)
        .limit(5000),
      supabase.from('menu_items').select('name').eq('tenant_id', tenant.id).eq('is_active', true),
    ]).then(([o, m]) => {
      if (!o.error) setTrendOrders(o.data)
      if (!m.error) setMenuNames(m.data.map((x) => x.name))
    })
  }, [tenant.id])

  const [ready, setReady] = useState(false)

  async function load() {
    setLoading(true)
    try {
      await loadData()
    } finally {
      setLoading(false)
      setReady(true)
    }
  }

  async function loadData() {
    setError('')
    const w = windowsFor(range)
    const [o, s] = await Promise.all([
      supabase
        .from('orders')
        .select('id, bill_no, order_type, table_label, grand_total, payment_method, status, created_at, order_items(item_name, qty, line_total)')
        .eq('tenant_id', tenant.id)
        .gte('created_at', w.prevStart.toISOString())
        .lt('created_at', w.end.toISOString())
        .order('created_at', { ascending: false })
        .limit(2000),
      supabase.from('ingredients').select('name, unit, current_qty, low_threshold').eq('tenant_id', tenant.id).eq('is_active', true),
    ])
    if (o.error || s.error) return setError((o.error || s.error).message)
    setOrders(o.data)
    setStock(s.data)
  }

  useEffect(() => {
    load()
  }, [range])

  const stats = useMemo(() => {
    const w = windowsFor(range)
    const at = (r) => new Date(r.created_at)
    const cur = orders.filter((r) => at(r) >= w.start && at(r) < w.end)
    const prev = orders.filter((r) => at(r) >= w.prevStart && at(r) < w.prevEnd)
    const paid = cur.filter((r) => r.status === 'paid')
    const prevPaid = prev.filter((r) => r.status === 'paid')

    const revenue = sumOf(paid, 'grand_total')
    const prevRevenue = sumOf(prevPaid, 'grand_total')
    const change = prevRevenue > 0 ? ((revenue - prevRevenue) / prevRevenue) * 100 : null
    const cancelled = cur.filter((r) => r.status === 'cancelled').length
    const dineIn = paid.filter((r) => r.order_type === 'dine_in').length

    const mix = { upi: 0, cash: 0, card: 0, udhaar: 0 }
    paid.forEach((r) => { mix[r.payment_method] += Number(r.grand_total) })

    const hours = Array.from({ length: 16 }, (_, k) => k + 8) // 8 AM to 11 PM
    const hourly = hours.map((h) => paid.filter((r) => at(r).getHours() === h).reduce((s, r) => s + Number(r.grand_total), 0))

    const dishes = {}
    paid.forEach((r) =>
      r.order_items.forEach((i) => {
        const d = (dishes[i.item_name] ||= { name: i.item_name, qty: 0, amount: 0 })
        d.qty += i.qty
        d.amount += Number(i.line_total)
      }),
    )
    const top = Object.values(dishes).sort((a, b) => b.amount - a.amount).slice(0, 5)

    const low = stock.filter((i) => Number(i.current_qty) >= 0 && Number(i.current_qty) <= Number(i.low_threshold))
    const negative = stock.filter((i) => Number(i.current_qty) < 0)

    return {
      revenue, change, bills: paid.length, cancelled, dineIn, takeaway: paid.length - dineIn,
      average: paid.length ? revenue / paid.length : 0,
      mix, hours, hourly, top, recent: cur.slice(0, 4), low, negative,
    }
  }, [orders, stock, range])

  const maxHour = Math.max(1, ...stats.hourly)

  const header = (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-sm bg-surface-container-lowest p-space-md rounded-xl shadow-sm">
        <div className="flex items-center gap-space-sm">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
            <Icon name="insights" className="text-[24px]" />
          </div>
          <div>
            <h2 className="font-headline-sm text-headline-sm text-on-surface">{t("Shift Intelligence")}</h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant">{t("Live sales and stock for this terminal")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-space-xs self-end sm:self-auto">
          <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mr-space-xs">{t("Range")}</span>
          {RANGES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRange(r.id)}
              className={`inline-flex items-center gap-1 font-label-md text-label-md px-space-md py-1.5 rounded-lg transition-colors ${range === r.id ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container-low text-on-surface hover:bg-surface-container-high'}`}
            >
              {t(r.label)}
            </button>
          ))}
        </div>
      </div>
    </>
  )

  if (!ready) {
    return (
      <section className="flex flex-col gap-space-lg max-w-7xl mx-auto w-full">
        {header}
        <SkeletonRows rows={5} />
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-space-lg max-w-7xl mx-auto w-full">

      {header}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="font-label-md text-label-md text-on-surface-variant">{t("Revenue")}</span>
            {stats.change !== null && (
              <span className={`inline-flex items-center gap-0.5 font-label-sm text-label-sm px-2 py-0.5 rounded-full ${stats.change >= 0 ? 'text-tertiary bg-tertiary-fixed/40' : 'text-error bg-error-container'}`}>
                <Icon name={stats.change >= 0 ? 'arrow_upward' : 'arrow_downward'} className="text-[14px]" />
                {Math.abs(stats.change).toFixed(0)}%
              </span>
            )}
          </div>
          <div className="my-space-sm">
            <div className="font-numeric-pos-lg text-numeric-pos-lg text-on-surface tracking-tight">{rupeesShort(Math.round(stats.revenue))}</div>
            <span className="font-body-sm text-body-sm text-on-surface-variant">{stats.change === null ? t("No sales in the previous period") : t("Compared with the previous period")}</span>
          </div>
        </div>

        <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="font-label-md text-label-md text-on-surface-variant">{t("Bills settled")}</span>
            {stats.cancelled > 0 && <span className="font-label-sm text-label-sm text-error bg-error-container px-2 py-0.5 rounded-full">{stats.cancelled} cancelled</span>}
          </div>
          <div className="my-space-sm">
            <div className="font-numeric-pos-lg text-numeric-pos-lg text-on-surface tracking-tight">{stats.bills} <span className="font-headline-sm text-headline-sm font-normal text-on-surface-variant">{t("bills")}</span></div>
            <span className="font-body-sm text-body-sm text-on-surface-variant">{t("Average bill:")} <strong className="font-label-md text-on-surface">{rupeesShort(Math.round(stats.average))}</strong></span>
          </div>
          <div className="flex items-center justify-between text-on-surface-variant font-label-sm text-label-sm pt-space-xs">
            <span>{t("Dine-in")}: {stats.dineIn}</span>
            <span>{t("Takeaway")}: {stats.takeaway}</span>
          </div>
        </div>

        <div className={`bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between border-l-4 ${stats.low.length + stats.negative.length ? 'border-error' : 'border-tertiary'}`}>
          <div className="flex items-center justify-between">
            <span className="font-label-md text-label-md text-error font-semibold flex items-center gap-1">
              <Icon name="warning" className="text-[16px] text-error" />
              {t("Stock attention")}
            </span>
            <button onClick={() => onNavigate('inventory')} className="font-label-sm text-label-sm text-primary hover:underline flex items-center">
              Restock <Icon name="chevron_right" className="text-[14px]" />
            </button>
          </div>
          <div className="my-space-sm">
            <div className="font-numeric-pos-lg text-numeric-pos-lg text-error tracking-tight">{stats.low.length + stats.negative.length} <span className="font-headline-sm text-headline-sm font-normal text-on-surface-variant">{t("items")}</span></div>
            <div className="flex items-center gap-space-xs mt-1">
              <span className="bg-error-container text-on-error-container font-label-sm text-label-sm px-2 py-0.5 rounded">{stats.negative.length} negative</span>
              <span className="bg-primary-fixed text-on-primary-fixed-variant font-label-sm text-label-sm px-2 py-0.5 rounded">{stats.low.length} low</span>
            </div>
          </div>
          <span className="font-body-sm text-body-sm text-on-surface-variant truncate">
            {[...stats.negative, ...stats.low].slice(0, 3).map((i) => i.name).join(', ') || t("All stock is above its alert level")}
          </span>
        </div>

        <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="font-label-md text-label-md text-on-surface-variant">{t("Payment mix")}</span>
            <Icon name="account_balance_wallet" className="text-[18px] text-on-surface-variant" />
          </div>
          <div className="my-space-xs">
            <div className="h-2.5 w-full bg-surface-container rounded-full overflow-hidden flex">
              {Object.keys(PAY).map((k) => {
                const pct = stats.revenue ? (stats.mix[k] / stats.revenue) * 100 : 0
                return <div key={k} className={`${PAY[k].bar} h-full`} style={{ width: `${pct}%` }} title={`${t(PAY[k].label)}: ${pct.toFixed(0)}%`} />
              })}
            </div>
          </div>
          <div className="flex items-center justify-between font-label-sm text-label-sm text-on-surface-variant pt-space-xs">
            {Object.keys(PAY).map((k) => {
              const pct = stats.revenue ? (stats.mix[k] / stats.revenue) * 100 : 0
              return (
                <span key={k} className="flex items-center gap-1">
                  <span className={`w-2 h-2 rounded-full ${PAY[k].bar}`} />
                  {t(PAY[k].label)} {pct.toFixed(0)}%
                </span>
              )
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        <div className="lg:col-span-7 flex flex-col gap-space-lg">
          <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm">
            <div className="flex items-center justify-between mb-space-md">
              <div>
                <h3 className="font-headline-sm text-headline-sm text-on-surface">{t("Hourly revenue")}</h3>
                <p className="font-body-sm text-body-sm text-on-surface-variant">{t("Sales by hour of the day")}</p>
              </div>
            </div>
            <div className="flex items-end gap-1 h-44">
              {stats.hourly.map((v, idx) => (
                <div key={stats.hours[idx]} className="flex-1 flex flex-col items-center justify-end h-full" title={`${stats.hours[idx]}:00 • ${rupees(v)}`}>
                  <div className="w-full bg-primary rounded-t" style={{ height: `${(v / maxHour) * 100}%`, minHeight: v > 0 ? '2px' : '0' }} />
                </div>
              ))}
            </div>
            <div className="flex gap-1 mt-1">
              {stats.hours.map((h) => (
                <span key={h} className="flex-1 text-center font-label-sm text-label-sm text-on-surface-variant">{h % 2 === 0 ? h : ''}</span>
              ))}
            </div>
          </div>

          <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm">
            <div className="flex items-center justify-between mb-space-md">
              <div>
                <h3 className="font-headline-sm text-headline-sm text-on-surface">{t("Recent bills")}</h3>
                <p className="font-body-sm text-body-sm text-on-surface-variant">{t("Latest bills in this range")}</p>
              </div>
              <button onClick={() => onNavigate('orders')} className="font-label-md text-label-md text-primary hover:text-primary-container flex items-center gap-0.5">
                View all <Icon name="arrow_forward" className="text-[16px]" />
              </button>
            </div>
            <div className="flex flex-col divide-y divide-surface-container">
              {stats.recent.map((r) => (
                <div key={r.id} className="py-space-sm flex items-center justify-between px-space-xs rounded-lg">
                  <div className="flex items-center gap-space-md min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-surface-container flex flex-col items-center justify-center font-label-md text-on-surface leading-none shrink-0">
                      <span className="text-[10px] uppercase text-on-surface-variant">{r.order_type === 'dine_in' ? t("Table") : t("Parcel")}</span>
                      <span className="font-bold text-[13px]">{r.order_type === 'dine_in' ? (r.table_label || '-') : t("TK")}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-space-xs">
                        <span className={`font-label-lg text-label-lg ${r.status === 'cancelled' ? 'line-through text-secondary' : 'text-on-surface'}`}>Bill #{r.bill_no}</span>
                        {r.status === 'cancelled' && <span className="text-[11px] text-error">{t("Cancelled")}</span>}
                      </div>
                      <span className="font-body-sm text-body-sm text-on-surface-variant truncate block">{r.order_items.map((i) => `${i.item_name} x${i.qty}`).join(', ')}</span>
                    </div>
                  </div>
                  <div className="text-right flex flex-col items-end shrink-0">
                    <span className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{rupeesShort(r.grand_total)}</span>
                    <span className="inline-flex items-center gap-1 font-label-sm text-label-sm text-on-surface-variant">
                      {t(PAY[r.payment_method].label)} • {new Date(r.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              ))}
              {stats.recent.length === 0 && <p className="text-sm text-on-surface-variant py-space-sm">{t("No bills in this range yet.")}</p>}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-space-lg">
          <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm">
            <div className="flex items-center justify-between mb-space-md">
              <div>
                <h3 className="font-headline-sm text-headline-sm text-on-surface">{t("Top selling dishes")}</h3>
                <p className="font-body-sm text-body-sm text-on-surface-variant">{t("Ranked by revenue in this range")}</p>
              </div>
              <Icon name="local_fire_department" className="text-primary text-[20px]" />
            </div>
            <div className="flex flex-col gap-space-md">
              {stats.top.map((d, idx) => (
                <div key={d.name} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-space-xs">
                      <span className="font-label-md text-label-md w-5 text-on-surface-variant font-bold">{idx + 1}</span>
                      <span className="font-label-lg text-label-lg text-on-surface">{d.name}</span>
                      <span className="font-label-sm text-label-sm text-on-surface-variant bg-surface-container px-1.5 py-0.5 rounded">{fmtQty(d.qty)} sold</span>
                    </div>
                    <span className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{rupeesShort(Math.round(d.amount))}</span>
                  </div>
                  <div className="w-full bg-surface-container h-2 rounded-full overflow-hidden">
                    <div className="bg-primary h-full rounded-full" style={{ width: `${(d.amount / stats.top[0].amount) * 100}%` }} />
                  </div>
                </div>
              ))}
              {stats.top.length === 0 && <p className="text-sm text-on-surface-variant">{t("No sales in this range yet.")}</p>}
            </div>
          </div>

          <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm">
            <h3 className="font-headline-sm text-headline-sm text-on-surface mb-space-sm">{t("Low and negative stock")}</h3>
            {stats.low.length + stats.negative.length === 0 && <p className="text-sm text-success">{t("Everything is above its alert level.")}</p>}
            {[...stats.negative, ...stats.low].map((i) => (
              <div key={i.name} className="flex justify-between text-sm py-1 border-t border-surface-container first:border-t-0">
                <span className={Number(i.current_qty) < 0 ? 'font-semibold text-error' : 'font-semibold text-primary'}>{i.name}</span>
                <span className="text-on-surface-variant">{fmtQty(i.current_qty)} {i.unit} (alert at {fmtQty(i.low_threshold)})</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <TrendAnalytics orders={trendOrders} menuNames={menuNames} />
    </section>
  )
}
