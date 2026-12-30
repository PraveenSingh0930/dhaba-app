import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import { SkeletonRows } from '../components/Skeleton'
import { useToastError } from '../lib/toast'
import { rupees, qty as fmtQty, localDate, startOfLocalDay, endOfLocalDay, dateTime } from '../lib/format'
import { t } from '../lib/i18n'

const RANGES = [
  { id: 'today', label: 'Today', daysBack: 0 },
  { id: '7', label: 'Last 7 days', daysBack: 6 },
  { id: '30', label: 'Last 30 days', daysBack: 29 },
]

// Admin and Manager only (the database enforces this too). Shows food cost, profit per dish,
// wastage value, and the daily cash reconciliation.
function MobileStat({ label, value, tone = '', className = '' }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="font-label-sm text-label-sm text-on-surface-variant">{label}</div>
      <div className={`font-body-md text-body-md text-on-surface break-words ${tone}`}>{value}</div>
    </div>
  )
}

export default function Reports({ tenant }) {
  const [range, setRange] = useState('7')
  const [data, setData] = useState(null)
  const [ready, setReady] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [, setError] = useToastError()
  const [showAmounts, setShowAmounts] = useState(false)

  const daysBack = RANGES.find((r) => r.id === range).daysBack
  const from = startOfLocalDay(localDate(daysBack))
  const to = endOfLocalDay(localDate(0))
  const todayStart = startOfLocalDay(localDate(0))

  useEffect(() => {
    let cancelled = false
    async function load() {
      const [ing, rec, uni, items, sales, waste, closings, cash, udOpen, udLedger, disc] = await Promise.all([
        supabase.from('ingredients').select('id, name, unit, unit_cost').eq('tenant_id', tenant.id),
        supabase.from('recipes').select('menu_item_id, ingredient_id, qty, unit').eq('tenant_id', tenant.id),
        supabase.from('units').select('code, factor'),
        supabase.from('menu_items').select('id, name, price, is_active').eq('tenant_id', tenant.id).order('name'),
        supabase
          .from('order_items')
          .select('menu_item_id, item_name, qty, line_total, unit_cost_snapshot, orders!inner(created_at, status)')
          .eq('tenant_id', tenant.id)
          .eq('orders.status', 'paid')
          .gte('orders.created_at', from)
          .lte('orders.created_at', to),
        supabase
          .from('stock_movements')
          .select('ingredient_id, qty, reason, created_at')
          .eq('tenant_id', tenant.id)
          .eq('movement_type', 'wastage')
          .gte('created_at', from)
          .lte('created_at', to)
          .order('created_at', { ascending: false }),
        supabase
          .from('cash_closings')
          .select('id, closing_date, expected_cash, counted_cash, difference, note')
          .eq('tenant_id', tenant.id)
          .order('closing_date', { ascending: false })
          .limit(14),
        supabase
          .from('orders')
          .select('grand_total')
          .eq('tenant_id', tenant.id)
          .eq('status', 'paid')
          .eq('payment_method', 'cash')
          .gte('created_at', todayStart)
          .lte('created_at', to),
        supabase.from('customer_balances').select('id, name, balance').eq('tenant_id', tenant.id).gt('balance', 0),
        supabase
          .from('credit_ledger')
          .select('entry_type, amount, payment_method')
          .eq('tenant_id', tenant.id)
          .gte('created_at', from)
          .lte('created_at', to),
        supabase
          .from('orders')
          .select('subtotal, discount_total, discount_pct')
          .eq('tenant_id', tenant.id)
          .eq('status', 'paid')
          .gte('created_at', from)
          .lte('created_at', to),
      ])
      if (cancelled) return
      const failed = [ing, rec, uni, items, sales, waste, closings, cash, udOpen, udLedger, disc].find((r) => r.error)
      if (failed) return setError(failed.error.message)
      setData({
        ingredients: ing.data,
        recipes: rec.data,
        units: uni.data,
        items: items.data,
        sales: sales.data,
        wastage: waste.data,
        closings: closings.data,
        cashToday: cash.data.reduce((sum, o) => sum + Number(o.grand_total), 0),
        udhaarOpen: udOpen.data,
        udhaarLedger: udLedger.data,
        discountOrders: disc.data,
      })
    }
    load().finally(() => {
      if (!cancelled) setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [tenant.id, range, refresh])

  // Discounts given in the selected period. Stored subtotal is after discount, so sales before discount add it back.
  const discount = useMemo(() => {
    if (!data) return null
    const bills = data.discountOrders
    const given = bills.reduce((sum, o) => sum + Number(o.discount_total), 0)
    const gross = bills.reduce((sum, o) => sum + Number(o.subtotal) + Number(o.discount_total), 0)
    const count = bills.filter((o) => Number(o.discount_total) > 0).length
    return { given, gross, count, total: bills.length, pct: gross > 0 ? (given / gross) * 100 : null }
  }, [data])

  // Udhaar: given and collected in the selected period, and what customers still owe now
  const udhaar = useMemo(() => {
    if (!data) return null
    const given = data.udhaarLedger.filter((e) => e.entry_type === 'credit').reduce((sum, e) => sum + Number(e.amount), 0)
    const byMethod = { cash: 0, upi: 0, card: 0 }
    for (const e of data.udhaarLedger) {
      if (e.entry_type === 'payment' && e.payment_method in byMethod) byMethod[e.payment_method] += Number(e.amount)
    }
    const collected = byMethod.cash + byMethod.upi + byMethod.card
    const outstanding = data.udhaarOpen.reduce((sum, c) => sum + Number(c.balance), 0)
    return { given, collected, byMethod, outstanding, customers: data.udhaarOpen.length }
  }, [data])

  const calc = useMemo(() => {
    if (!data) return null
    const factor = Object.fromEntries(data.units.map((u) => [u.code, Number(u.factor)]))
    const ingById = Object.fromEntries(data.ingredients.map((i) => [i.id, i]))

    // Food cost of one plate: recipe amounts converted to the ingredient's unit, times its cost
    const costPerDish = {}
    for (const r of data.recipes) {
      const ing = ingById[r.ingredient_id]
      if (!ing) continue
      const inIngredientUnit = (Number(r.qty) * (factor[r.unit] ?? 1)) / (factor[ing.unit] ?? 1)
      costPerDish[r.menu_item_id] = (costPerDish[r.menu_item_id] || 0) + inIngredientUnit * Number(ing.unit_cost)
    }

    // Sales in the period, per dish. Each sold line uses the cost saved when it was sold;
    // lines sold before costs were saved fall back to today's recipe cost.
    const sold = {}
    for (const row of data.sales) {
      const key = row.menu_item_id || `name:${row.item_name}`
      sold[key] ||= { name: row.item_name, qty: 0, sales: 0, id: row.menu_item_id, cost: 0, uncosted: false }
      sold[key].qty += Number(row.qty)
      sold[key].sales += Number(row.line_total)
      const perPlate = row.unit_cost_snapshot != null ? Number(row.unit_cost_snapshot) : costPerDish[row.menu_item_id]
      if (perPlate === undefined) sold[key].uncosted = true
      else sold[key].cost += perPlate * Number(row.qty)
    }

    // Profit per dish uses the price before tax (tax is passed on to the government)
    const dishRows = Object.values(sold)
      .map((s) => {
        const menu = data.items.find((m) => m.id === s.id)
        const unitPrice = menu ? Number(menu.price) : s.qty ? s.sales / s.qty : 0
        const hasRecipe = !s.uncosted
        const unitCost = hasRecipe ? (s.qty ? s.cost / s.qty : 0) : null
        return {
          key: s.id || s.name,
          name: s.name,
          qty: s.qty,
          sales: s.sales,
          unitPrice,
          unitCost,
          profit: hasRecipe ? unitPrice - unitCost : null,
          margin: hasRecipe && unitPrice > 0 ? ((unitPrice - unitCost) / unitPrice) * 100 : null,
          cost: hasRecipe ? s.cost : null,
        }
      })
      .sort((a, b) => b.sales - a.sales)

    const costed = dishRows.filter((r) => r.cost !== null)
    const totalCost = costed.reduce((sum, r) => sum + r.cost, 0)
    const costedSales = costed.reduce((sum, r) => sum + r.sales, 0)
    const foodCostPct = costedSales > 0 ? (totalCost / costedSales) * 100 : null

    const wasteRows = data.wastage.map((w) => {
      const ing = ingById[w.ingredient_id]
      const value = ing ? Number(w.qty) * Number(ing.unit_cost) : 0
      return { ...w, name: ing?.name || t('Removed item'), unit: ing?.unit || '', value }
    })
    const wasteTotal = wasteRows.reduce((sum, w) => sum + Math.abs(w.value), 0)

    return { dishRows, totalCost, foodCostPct, wasteRows, wasteTotal }
  }, [data])

  // Overall tentative profit: sales minus food cost and wastage (rent, salaries and other costs are not tracked)
  const overall = useMemo(() => {
    if (!calc) return null
    const sales = calc.dishRows.reduce((sum, r) => sum + r.sales, 0)
    const uncostedSales = calc.dishRows.filter((r) => r.cost === null).reduce((sum, r) => sum + r.sales, 0)
    const profit = sales - calc.totalCost - calc.wasteTotal
    return {
      sales,
      cost: calc.totalCost,
      waste: calc.wasteTotal,
      profit,
      pct: sales > 0 ? (profit / sales) * 100 : null,
      hasUncosted: uncostedSales > 0,
    }
  }, [calc])


  async function closeCash(e) {
    e.preventDefault()
    setError('')
    if (counted.trim() === '' || Number(counted) < 0) return setError(t('Enter the cash counted.'))
    setBusy(true)
    const { error } = await supabase.rpc('record_cash_closing', {
      p_tenant: tenant.id,
      p_date: localDate(0),
      p_counted: Number(counted),
      p_note: note,
    })
    setBusy(false)
    if (error) return setError(error.message)
    setCounted('')
    setNote('')
    setRefresh((n) => n + 1)
  }

  const header = (
      <div className="flex flex-wrap items-center justify-between gap-space-md">
        <div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface">{t('Reports')}</h1>
          <p className="font-body-md text-body-md text-on-surface-variant">{t('Food cost, profit per dish, wastage and cash closing.')}</p>
        </div>
        <div className="flex gap-space-xs">
          {RANGES.map((r) => (
            <button key={r.id} onClick={() => setRange(r.id)}
              className={`px-space-md py-2 rounded-lg font-label-lg text-label-lg transition-colors ${range === r.id ? 'bg-primary text-on-primary' : 'bg-surface-container-low text-on-surface hover:bg-surface-container'}`}>
              {t(r.label)}
            </button>
          ))}
        </div>
      </div>
  )

  if (!ready || !calc) {
    return (
      <div className="flex flex-col gap-space-lg">
        {header}
        <SkeletonRows rows={5} />
      </div>
    )
  }

  const countedNumber = counted === '' ? null : Number(counted)
  const todayDifference = countedNumber === null ? null : countedNumber - data.cashToday
  const alreadyClosedToday = data.closings.some((c) => c.closing_date === localDate(0))

  return (
    <div className="flex flex-col gap-space-lg">
      {header}

      {/* Cash reconciliation */}
      <section className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
        <div className="flex items-center gap-2">
          <Icon name="payments" className="text-primary" />
          <h2 className="font-headline-md text-headline-md text-on-surface">{t('Cash closing (today)')}</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-md">
          <div className="bg-surface-container-low rounded-lg p-space-md">
            <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t('Expected cash')}</div>
            <div className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{rupees(data.cashToday)}</div>
          </div>
          <div className="bg-surface-container-low rounded-lg p-space-md">
            <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t('Difference')}</div>
            <div className={`font-numeric-pos-md text-numeric-pos-md ${todayDifference === null ? 'text-on-surface-variant' : todayDifference < 0 ? 'text-error' : 'text-on-surface'}`}>
              {todayDifference === null ? '—' : rupees(todayDifference)}
            </div>
          </div>
          <div className="bg-surface-container-low rounded-lg p-space-md">
            <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t('Status')}</div>
            <div className="font-body-md text-body-md text-on-surface">{alreadyClosedToday ? t('Closed for today') : t('Not closed yet')}</div>
          </div>
        </div>
        {!alreadyClosedToday && (
          <form onSubmit={closeCash} className="grid grid-cols-1 sm:grid-cols-[1fr_2fr_auto] gap-space-sm items-end">
            <label className="flex flex-col gap-1.5">
              <span className="font-label-lg text-label-lg text-on-surface">{t('Cash counted in the drawer')}</span>
              <input type="number" min="0" step="0.01" value={counted} onChange={(e) => setCounted(e.target.value)} placeholder="0"
                className="w-full bg-surface-container-low rounded-lg px-space-md py-3 font-numeric-pos-md text-numeric-pos-md focus:bg-surface-container focus:outline-none" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label-lg text-label-lg text-on-surface">{t('Note (optional)')}</span>
              <input value={note} onChange={(e) => setNote(e.target.value)}
                className="w-full bg-surface-container-low rounded-lg px-space-md py-3 font-body-lg text-body-lg focus:bg-surface-container focus:outline-none" />
            </label>
            <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 px-space-lg py-3 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg shadow-md disabled:opacity-60">
              {busy && <Spinner />}
              {busy ? t('Saving...') : t('Close cash')}
            </button>
          </form>
        )}
        {data.closings.length > 0 && (
          <>
          <ul className="sm:hidden flex flex-col gap-2">
            {data.closings.map((c) => (
              <li key={c.id} className="bg-surface-container-low rounded-lg p-space-md flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label-lg text-label-lg text-on-surface">{c.closing_date}</span>
                  {c.note && <span className="font-body-sm text-body-sm text-on-surface-variant truncate">{c.note}</span>}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <MobileStat label={t('Expected')} value={rupees(c.expected_cash)} />
                  <MobileStat label={t('Counted')} value={rupees(c.counted_cash)} />
                  <MobileStat className="col-span-2" label={t('Difference')} value={rupees(c.difference)} tone={Number(c.difference) < 0 ? 'text-error' : ''} />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left font-body-sm text-body-sm">
              <thead className="text-on-surface-variant">
                <tr><th className="py-2">{t('Date')}</th><th>{t('Expected')}</th><th>{t('Counted')}</th><th>{t('Difference')}</th><th>{t('Note')}</th></tr>
              </thead>
              <tbody>
                {data.closings.map((c) => (
                  <tr key={c.id} className="border-t border-surface-container">
                    <td className="py-2">{c.closing_date}</td>
                    <td>{rupees(c.expected_cash)}</td>
                    <td>{rupees(c.counted_cash)}</td>
                    <td className={Number(c.difference) < 0 ? 'text-error' : ''}>{rupees(c.difference)}</td>
                    <td>{c.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      {/* Overall tentative profit, with amounts hidden or shown */}
      {overall && (
        <section className="flex flex-col gap-space-md rounded-xl bg-gradient-to-br from-primary to-primary-container p-space-lg text-on-primary shadow-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col">
              <span className="font-label-sm text-label-sm uppercase tracking-wider opacity-80">{t('Estimated profit')}</span>
              <span className="font-body-sm text-body-sm opacity-80">{t('Tentative, for this period')}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowAmounts((v) => !v)}
              aria-pressed={showAmounts}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 font-label-md text-label-md hover:bg-white/25"
            >
              <Icon name={showAmounts ? 'visibility_off' : 'visibility'} className="text-[18px]" />
              {showAmounts ? t('Hide amounts') : t('Show amounts')}
            </button>
          </div>

          <div className="flex flex-col">
            <span className="font-numeric-pos-lg text-numeric-pos-lg leading-tight">
              {showAmounts ? rupees(overall.profit) : '₹ ••••••'}
            </span>
            {overall.pct !== null && (
              <span className="font-body-sm text-body-sm opacity-80">
                {showAmounts ? t('{pct}% of sales', { pct: overall.pct.toFixed(1) }) : t('Hidden')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-space-sm">
            {[
              [t('Sales'), overall.sales],
              [t('Food cost'), overall.cost],
              [t('Wastage'), overall.waste],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-white/15 p-space-sm min-w-0">
                <div className="font-label-sm text-label-sm opacity-80">{label}</div>
                <div className="font-label-lg text-label-lg break-words">{showAmounts ? rupees(value) : '••••'}</div>
              </div>
            ))}
          </div>

          <p className="font-body-sm text-body-sm opacity-80">
            {t('Rent, salaries, gas and other expenses are not included.')}
            {overall.hasUncosted && ` ${t('Dishes without a recipe have no food cost, so profit may look higher.')}`}
          </p>
        </section>
      )}

      {/* Discounts given on bills in this period */}
      {discount && (
        <section className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
          <div className="flex items-center gap-2">
            <Icon name="sell" className="text-primary" />
            <h2 className="font-headline-md text-headline-md text-on-surface">{t('Discounts given')}</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-md">
            <div className="bg-surface-container-low rounded-lg p-space-md">
              <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t('Discount given')}</div>
              <div className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{showAmounts ? rupees(discount.given) : '••••'}</div>
              <div className="font-body-sm text-body-sm text-on-surface-variant">{t('In this period')}</div>
            </div>
            <div className="bg-surface-container-low rounded-lg p-space-md">
              <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t('Bills with discount')}</div>
              <div className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{t('{n} of {total} bills', { n: discount.count, total: discount.total })}</div>
            </div>
            <div className="bg-surface-container-low rounded-lg p-space-md">
              <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t('Average discount')}</div>
              <div className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{discount.pct === null ? '—' : `${discount.pct.toFixed(1)}%`}</div>
              <div className="font-body-sm text-body-sm text-on-surface-variant">{t('Of sales before discount')}</div>
            </div>
          </div>
          <p className="font-body-sm text-body-sm text-on-surface-variant">{t('Sales and profit above already count these discounts.')}</p>
        </section>
      )}

      {/* Udhaar: credit given and collected in this period, and what is still owed */}
      {udhaar && (
        <section className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon name="account_balance_wallet" className="text-primary" />
              <h2 className="font-headline-md text-headline-md text-on-surface">{t('Udhaar')}</h2>
            </div>
            <span className="font-label-lg text-label-lg text-on-surface-variant">
              {t('{n} customers owe money', { n: udhaar.customers })}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-md">
            <div className="bg-surface-container-low rounded-lg p-space-md">
              <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t('Given on udhaar')}</div>
              <div className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{rupees(udhaar.given)}</div>
              <div className="font-body-sm text-body-sm text-on-surface-variant">{t('In this period')}</div>
            </div>
            <div className="bg-surface-container-low rounded-lg p-space-md">
              <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t('Collected')}</div>
              <div className="font-numeric-pos-md text-numeric-pos-md text-on-surface">{rupees(udhaar.collected)}</div>
              <div className="font-body-sm text-body-sm text-on-surface-variant">
                {t('Cash')} {rupees(udhaar.byMethod.cash)} · UPI {rupees(udhaar.byMethod.upi)} · {t('Card')} {rupees(udhaar.byMethod.card)}
              </div>
            </div>
            <div className="bg-surface-container-low rounded-lg p-space-md">
              <div className="font-label-sm text-label-sm text-on-surface-variant uppercase">{t('Still to collect')}</div>
              <div className={`font-numeric-pos-md text-numeric-pos-md ${udhaar.outstanding > 0 ? 'text-error' : 'text-on-surface'}`}>{rupees(udhaar.outstanding)}</div>
              <div className="font-body-sm text-body-sm text-on-surface-variant">{t('As of now')}</div>
            </div>
          </div>
        </section>
      )}

      {/* Food cost and profit per dish */}
      <section className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Icon name="restaurant_menu" className="text-primary" />
            <h2 className="font-headline-md text-headline-md text-on-surface">{t('Profit per dish')}</h2>
          </div>
          {calc.foodCostPct !== null && (
            <span className="font-label-lg text-label-lg text-on-surface-variant">
              {t('Food cost: {pct}% of sales', { pct: calc.foodCostPct.toFixed(1) })} · {t('Cost of food sold: {cost}', { cost: rupees(calc.totalCost) })}
            </span>
          )}
        </div>
        {calc.dishRows.length === 0 ? (
          <p className="font-body-md text-body-md text-on-surface-variant">{t('No sales in this period.')}</p>
        ) : (
          <>
          <ul className="sm:hidden flex flex-col gap-2">
            {calc.dishRows.map((r) => (
              <li key={r.key} className="bg-surface-container-low rounded-lg p-space-md flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-label-lg text-label-lg text-on-surface break-words min-w-0">{r.name}</span>
                  <span className="font-label-sm text-label-sm text-on-surface-variant whitespace-nowrap">{t('Sold')}: {fmtQty(r.qty)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <MobileStat label={t('Price (ex tax)')} value={rupees(r.unitPrice)} />
                  <MobileStat label={t('Food cost per plate')} value={r.unitCost === null ? t('No recipe') : rupees(r.unitCost)} tone={r.unitCost === null ? 'text-on-surface-variant' : ''} />
                  <MobileStat label={t('Profit per plate')} value={r.profit === null ? '—' : rupees(r.profit)} tone={r.profit !== null && r.profit < 0 ? 'text-error' : ''} />
                  <MobileStat label={t('Margin')} value={r.margin === null ? '—' : `${r.margin.toFixed(0)}%`} />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left font-body-sm text-body-sm">
              <thead className="text-on-surface-variant">
                <tr><th className="py-2">{t('Dish')}</th><th>{t('Sold')}</th><th>{t('Price (ex tax)')}</th><th>{t('Food cost per plate')}</th><th>{t('Profit per plate')}</th><th>{t('Margin')}</th></tr>
              </thead>
              <tbody>
                {calc.dishRows.map((r) => (
                  <tr key={r.key} className="border-t border-surface-container">
                    <td className="py-2 text-on-surface">{r.name}</td>
                    <td>{fmtQty(r.qty)}</td>
                    <td>{rupees(r.unitPrice)}</td>
                    <td>{r.unitCost === null ? <span className="text-on-surface-variant">{t('No recipe')}</span> : rupees(r.unitCost)}</td>
                    <td className={r.profit !== null && r.profit < 0 ? 'text-error' : ''}>{r.profit === null ? '—' : rupees(r.profit)}</td>
                    <td>{r.margin === null ? '—' : `${r.margin.toFixed(0)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
        <p className="font-body-sm text-body-sm text-on-surface-variant">{t('Food cost uses each ingredient’s cost per unit (set in Inventory). Dishes without a recipe cannot be costed.')}</p>
      </section>

      {/* Wastage */}
      <section className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col gap-space-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Icon name="delete_sweep" className="text-primary" />
            <h2 className="font-headline-md text-headline-md text-on-surface">{t('Wastage')}</h2>
          </div>
          <span className="font-label-lg text-label-lg text-error">{t('Lost stock value: {value}', { value: rupees(calc.wasteTotal) })}</span>
        </div>
        {calc.wasteRows.length === 0 ? (
          <p className="font-body-md text-body-md text-on-surface-variant">{t('No wastage recorded in this period.')}</p>
        ) : (
          <>
          <ul className="sm:hidden flex flex-col gap-2">
            {calc.wasteRows.map((w, i) => (
              <li key={i} className="bg-surface-container-low rounded-lg p-space-md flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-label-lg text-label-lg text-on-surface break-words min-w-0">{w.name}</span>
                  <span className="font-body-md text-body-md text-error whitespace-nowrap">{rupees(Math.abs(w.value))}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <MobileStat label={t('Qty')} value={`${fmtQty(Math.abs(w.qty))} ${w.unit}`} />
                  <MobileStat label={t('When')} value={dateTime(w.created_at)} />
                  <MobileStat className="col-span-2" label={t('Reason')} value={w.reason} />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left font-body-sm text-body-sm">
              <thead className="text-on-surface-variant">
                <tr><th className="py-2">{t('When')}</th><th>{t('Item')}</th><th>{t('Qty')}</th><th>{t('Value')}</th><th>{t('Reason')}</th></tr>
              </thead>
              <tbody>
                {calc.wasteRows.map((w, i) => (
                  <tr key={i} className="border-t border-surface-container">
                    <td className="py-2">{dateTime(w.created_at)}</td>
                    <td>{w.name}</td>
                    <td>{fmtQty(Math.abs(w.qty))} {w.unit}</td>
                    <td>{rupees(Math.abs(w.value))}</td>
                    <td>{w.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

    </div>
  )
}
