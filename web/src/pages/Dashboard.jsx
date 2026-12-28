import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { rupees, localDate, startOfLocalDay } from '../lib/format'

export default function Dashboard() {
  const [today, setToday] = useState({ count: 0, total: 0, byMethod: { upi: 0, cash: 0, card: 0 } })
  const [top, setTop] = useState([])
  const [low, setLow] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    load()
  }, [])

  async function load() {
    const [o, sold, alerts] = await Promise.all([
      supabase.from('orders').select('grand_total, payment_method').gte('created_at', startOfLocalDay(localDate(0))),
      supabase.from('order_items').select('item_name, qty, line_total, orders!inner(created_at)')
        .gte('orders.created_at', startOfLocalDay(localDate(6))),
      supabase.from('low_stock_ingredients').select('name, current_qty, unit, low_threshold').order('name'),
    ])
    const err = o.error || sold.error || alerts.error
    if (err) return setError(err.message)

    const byMethod = { upi: 0, cash: 0, card: 0 }
    let total = 0
    o.data.forEach((r) => {
      total += Number(r.grand_total)
      byMethod[r.payment_method] += Number(r.grand_total)
    })
    setToday({ count: o.data.length, total, byMethod })

    const totals = {}
    sold.data.forEach((i) => {
      const t = totals[i.item_name] || { name: i.item_name, qty: 0, amount: 0 }
      t.qty += i.qty
      t.amount += Number(i.line_total)
      totals[i.item_name] = t
    })
    setTop(Object.values(totals).sort((a, b) => b.amount - a.amount).slice(0, 5))
    setLow(alerts.data)
  }

  const average = today.count ? today.total / today.count : 0

  return (
    <section className="flex flex-col gap-6">
      <h2 className="font-display text-xl font-bold text-brand-strong">Today</h2>
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="grid gap-4 md:grid-cols-4">
        <Card label="Sales today" value={rupees(today.total)} />
        <Card label="Bills today" value={today.count} />
        <Card label="Average bill" value={rupees(average)} />
        <Card label="UPI / Cash / Card"
          value={`${rupees(today.byMethod.upi)} / ${rupees(today.byMethod.cash)} / ${rupees(today.byMethod.card)}`} small />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="bg-white rounded-xl shadow-sm p-4">
          <h3 className="font-semibold mb-3">Top items (last 7 days)</h3>
          {top.length === 0 && <p className="text-sm text-gray-500">No sales yet.</p>}
          {top.map((t) => (
            <div key={t.name} className="flex justify-between text-sm py-1 border-t first:border-t-0">
              <span>{t.name} <span className="text-muted">× {t.qty}</span></span>
              <span>{rupees(t.amount)}</span>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-xl shadow-sm p-4">
          <h3 className="font-semibold mb-3">Low stock alerts</h3>
          {low.length === 0 && <p className="text-sm text-success">All stock is above its alert level.</p>}
          {low.map((i) => (
            <div key={i.name} className="flex justify-between text-sm py-1 border-t first:border-t-0">
              <span className="font-semibold text-red-600">{i.name}</span>
              <span>{Number(i.current_qty)} {i.unit} left (alert at {Number(i.low_threshold)})</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function Card({ label, value, small }) {
  return (
    <div className="bg-white rounded-xl shadow-sm p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className={`font-display font-bold text-brand-strong ${small ? 'text-base' : 'text-2xl'} mt-1`}>{value}</div>
    </div>
  )
}
