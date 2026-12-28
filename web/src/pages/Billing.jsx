import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { rupees, dateTime } from '../lib/format'

const PAYMENTS = [
  { value: 'upi', label: 'UPI / QR' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
]

export default function Billing() {
  const [categories, setCategories] = useState([])
  const [items, setItems] = useState([])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [cart, setCart] = useState({}) // menu item id -> quantity
  const [orderType, setOrderType] = useState('takeaway')
  const [table, setTable] = useState('')
  const [deduct, setDeduct] = useState(true)
  const [payment, setPayment] = useState('cash')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState(null)

  async function load() {
    const [c, m] = await Promise.all([
      supabase.from('categories').select('id, name, sort_order').eq('is_active', true).order('sort_order').order('name'),
      supabase.from('menu_items').select('id, name, price, tax_percent, unit, category_id').eq('is_active', true).order('name'),
    ])
    if (c.error || m.error) return setError((c.error || m.error).message)
    setCategories(c.data)
    setItems(m.data)
  }

  useEffect(() => {
    load()
  }, [])

  const byId = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items])
  const lines = Object.entries(cart)
    .filter(([itemId, qty]) => qty > 0 && byId[itemId])
    .map(([itemId, qty]) => ({ item: byId[itemId], qty }))

  // Totals shown on screen. The database recalculates them when the bill is saved.
  const subtotal = lines.reduce((sum, l) => sum + Number(l.item.price) * l.qty, 0)
  const tax = lines.reduce((sum, l) => sum + Math.round(Number(l.item.price) * l.qty * Number(l.item.tax_percent)) / 100, 0)
  const grand = Math.round(subtotal + tax)
  const roundOff = grand - (subtotal + tax)

  const visible = items.filter((i) => {
    if (category !== 'all' && i.category_id !== category) return false
    return !search.trim() || i.name.toLowerCase().includes(search.trim().toLowerCase())
  })

  function setQty(itemId, qty) {
    setCart((c) => {
      const next = { ...c }
      if (qty <= 0) delete next[itemId]
      else next[itemId] = qty
      return next
    })
  }

  async function generateBill() {
    setError('')
    if (!lines.length) return setError('Add at least one item.')
    if (orderType === 'dine_in' && !table.trim()) return setError('Enter the table number for dine-in.')
    setBusy(true)
    const { data, error } = await supabase.rpc('create_bill', {
      p_lines: lines.map((l) => ({ menu_item_id: l.item.id, qty: l.qty })),
      p_order_type: orderType,
      p_table: table,
      p_payment: payment,
      p_deduct: deduct,
    })
    setBusy(false)
    if (error) return setError(error.message)
    const row = data[0]
    setReceipt({
      billNo: row.out_bill_no,
      total: row.out_grand_total,
      lines: lines.map((l) => ({ name: l.item.name, qty: l.qty, price: Number(l.item.price), amount: Number(l.item.price) * l.qty })),
      subtotal,
      tax,
      roundOff,
      orderType,
      table: table.trim(),
      payment,
      deducted: deduct,
      when: new Date().toISOString(),
    })
    setCart({})
    setTable('')
    load()
  }

  return (
    <section className="grid gap-6 lg:grid-cols-3">
      {/* Menu */}
      <div className="lg:col-span-2 flex flex-col gap-4">
        <div className="flex flex-wrap gap-2 items-center">
          <input placeholder="Search menu" value={search} onChange={(e) => setSearch(e.target.value)}
            className="border rounded-lg px-3 py-2 flex-1 min-w-48 bg-white" />
          <button onClick={() => setCategory('all')}
            className={`rounded-full px-3 py-1 text-sm border ${category === 'all' ? 'bg-brand text-white' : 'bg-white'}`}>All</button>
          {categories.map((c) => (
            <button key={c.id} onClick={() => setCategory(c.id)}
              className={`rounded-full px-3 py-1 text-sm border ${category === c.id ? 'bg-brand text-white' : 'bg-white'}`}>
              {c.name}
            </button>
          ))}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((i) => (
            <button key={i.id} onClick={() => setQty(i.id, (cart[i.id] || 0) + 1)}
              className="bg-white rounded-xl shadow-sm p-4 text-left hover:ring-2 hover:ring-brand-accent">
              <div className="font-semibold text-ink">{i.name}</div>
              <div className="text-sm text-muted">per {i.unit}</div>
              <div className="flex justify-between items-center mt-3">
                <span className="font-display font-bold text-brand">{rupees(i.price)}</span>
                <span className="text-sm bg-brand-tint text-brand-strong rounded px-2 py-0.5">
                  {cart[i.id] ? `In cart: ${cart[i.id]}` : 'Add +'}
                </span>
              </div>
            </button>
          ))}
          {visible.length === 0 && <p className="text-gray-500">No items. Add them in the Menu tab.</p>}
        </div>
      </div>

      {/* Cart */}
      <aside className="bg-white rounded-xl shadow-sm p-5 flex flex-col gap-4 self-start">
        <h2 className="font-display text-lg font-bold text-brand-strong">Current bill</h2>

        <div className="flex gap-2">
          <button onClick={() => setOrderType('dine_in')}
            className={`flex-1 rounded-lg py-2 border ${orderType === 'dine_in' ? 'bg-brand text-white' : ''}`}>Dine-in</button>
          <button onClick={() => setOrderType('takeaway')}
            className={`flex-1 rounded-lg py-2 border ${orderType === 'takeaway' ? 'bg-brand text-white' : ''}`}>Takeaway</button>
        </div>
        {orderType === 'dine_in' && (
          <input placeholder="Table number" value={table} onChange={(e) => setTable(e.target.value)}
            className="border rounded px-3 py-2" />
        )}

        <label className="flex items-center justify-between text-sm">
          <span>Deduct kitchen stock</span>
          <input type="checkbox" checked={deduct} onChange={(e) => setDeduct(e.target.checked)} />
        </label>

        <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
          {lines.length === 0 && <p className="text-sm text-gray-500">Tap an item to add it.</p>}
          {lines.map((l) => (
            <div key={l.item.id} className="flex items-center justify-between text-sm gap-2">
              <span className="flex-1">{l.item.name}</span>
              <button onClick={() => setQty(l.item.id, l.qty - 1)} className="border rounded px-2">−</button>
              <span className="w-6 text-center">{l.qty}</span>
              <button onClick={() => setQty(l.item.id, l.qty + 1)} className="border rounded px-2">+</button>
              <span className="w-20 text-right">{rupees(Number(l.item.price) * l.qty)}</span>
            </div>
          ))}
        </div>

        <div className="border-t pt-3 text-sm flex flex-col gap-1">
          <div className="flex justify-between"><span>Subtotal</span><span>{rupees(subtotal)}</span></div>
          {tax > 0 && <div className="flex justify-between"><span>Tax</span><span>{rupees(tax)}</span></div>}
          <div className="flex justify-between"><span>Round-off</span><span>{rupees(roundOff)}</span></div>
          <div className="flex justify-between font-display font-bold text-lg text-brand-strong">
            <span>Total</span><span>{rupees(grand)}</span>
          </div>
        </div>

        <div className="flex gap-2">
          {PAYMENTS.map((p) => (
            <button key={p.value} onClick={() => setPayment(p.value)}
              className={`flex-1 rounded-lg py-2 text-sm border ${payment === p.value ? 'bg-brand-tint border-brand font-semibold' : ''}`}>
              {p.label}
            </button>
          ))}
        </div>

        <button onClick={generateBill} disabled={busy || !lines.length}
          className="bg-brand text-white rounded-lg py-3 font-semibold disabled:opacity-50">
          {busy ? 'Saving...' : `Generate bill (${rupees(grand)})`}
        </button>
        {lines.length > 0 && (
          <button onClick={() => setCart({})} className="text-sm text-muted underline self-center">Clear cart</button>
        )}
      </aside>

      {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
    </section>
  )
}

function ReceiptModal({ receipt, onClose }) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl p-5 w-full max-w-sm flex flex-col gap-3">
        <div id="receipt" className="font-mono text-xs text-black">
          <div className="text-center font-bold text-base">DHABA POS</div>
          <div className="text-center">Bill #{receipt.billNo}</div>
          <div className="text-center">
            {receipt.orderType === 'dine_in' ? `Dine-in${receipt.table ? ` (Table ${receipt.table})` : ''}` : 'Takeaway'}
          </div>
          <div className="text-center">{dateTime(receipt.when)}</div>
          <hr className="my-2" />
          {receipt.lines.map((l) => (
            <div key={l.name} className="flex justify-between">
              <span>{l.name} {l.qty} x {l.price}</span><span>{l.amount.toFixed(2)}</span>
            </div>
          ))}
          <hr className="my-2" />
          <div className="flex justify-between"><span>Subtotal</span><span>{receipt.subtotal.toFixed(2)}</span></div>
          {receipt.tax > 0 && <div className="flex justify-between"><span>Tax</span><span>{receipt.tax.toFixed(2)}</span></div>}
          <div className="flex justify-between"><span>Round-off</span><span>{receipt.roundOff.toFixed(2)}</span></div>
          <div className="flex justify-between font-bold text-sm"><span>TOTAL</span><span>{rupees(receipt.total)}</span></div>
          <div className="mt-2">Paid via: {receipt.payment.toUpperCase()}</div>
          <div>Kitchen stock: {receipt.deducted ? 'deducted' : 'not deducted'}</div>
          <div className="text-center mt-2">Thank you! Visit again.</div>
        </div>
        <div className="flex gap-2 no-print">
          <button onClick={() => window.print()} className="flex-1 bg-brand text-white rounded-lg py-2">Print</button>
          <button onClick={onClose} className="flex-1 border rounded-lg py-2">New bill</button>
        </div>
      </div>
    </div>
  )
}
