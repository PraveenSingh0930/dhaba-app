import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { rupees, dateTime, localDate, startOfLocalDay, endOfLocalDay, downloadCsv } from '../lib/format'

export default function Orders() {
  const [from, setFrom] = useState(localDate(0))
  const [to, setTo] = useState(localDate(0))
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    load()
  }, [])

  async function load() {
    setError('')
    const { data, error } = await supabase
      .from('orders')
      .select('id, bill_no, order_type, table_label, subtotal, tax_total, round_off, grand_total, payment_method, stock_deducted, created_at, order_items(item_name, qty, line_total)')
      .gte('created_at', startOfLocalDay(from))
      .lte('created_at', endOfLocalDay(to))
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) return setError(error.message)
    setRows(data)
  }

  const total = rows.reduce((sum, r) => sum + Number(r.grand_total), 0)

  function exportCsv() {
    downloadCsv(`bills-${from}-to-${to}.csv`, [
      ['Bill no', 'Date', 'Type', 'Table', 'Items', 'Subtotal', 'Tax', 'Round-off', 'Total', 'Payment', 'Stock deducted'],
      ...rows.map((r) => [
        r.bill_no,
        new Date(r.created_at).toISOString(),
        r.order_type,
        r.table_label ?? '',
        r.order_items.map((i) => `${i.item_name} x${i.qty}`).join('; '),
        r.subtotal, r.tax_total, r.round_off, r.grand_total, r.payment_method,
        r.stock_deducted ? 'yes' : 'no',
      ]),
    ])
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <h2 className="font-display text-xl font-bold text-brand-strong mr-auto">Bills</h2>
        <label className="text-sm">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="border rounded px-2 py-1" /></label>
        <label className="text-sm">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="border rounded px-2 py-1" /></label>
        <button onClick={load} className="border rounded px-3 py-1">Show</button>
        <button onClick={exportCsv} disabled={!rows.length} className="bg-brand text-white rounded px-3 py-1 disabled:opacity-50">Export CSV</button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <p className="text-sm text-muted">{rows.length} bills · total {rupees(total)}</p>

      <div className="overflow-x-auto bg-white rounded-xl shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-brand-tint text-left">
            <tr>
              <th className="px-4 py-2">Bill</th>
              <th className="px-4 py-2">Date</th>
              <th className="px-4 py-2">Type</th>
              <th className="px-4 py-2">Items</th>
              <th className="px-4 py-2 text-right">Total</th>
              <th className="px-4 py-2">Paid</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t align-top">
                <td className="px-4 py-2 font-semibold">#{r.bill_no}</td>
                <td className="px-4 py-2">{dateTime(r.created_at)}</td>
                <td className="px-4 py-2">{r.order_type === 'dine_in' ? `Dine-in ${r.table_label ?? ''}`.trim() : 'Takeaway'}</td>
                <td className="px-4 py-2">{r.order_items.map((i) => `${i.item_name} x${i.qty}`).join(', ')}</td>
                <td className="px-4 py-2 text-right">{rupees(r.grand_total)}</td>
                <td className="px-4 py-2 uppercase">{r.payment_method}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="px-4 py-3 text-gray-500" colSpan={6}>No bills in this range.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  )
}
