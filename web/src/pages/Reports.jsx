import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import { PageSkeleton } from '../components/Skeleton'
import { useToastError } from '../lib/toast'
import { rupees, qty as fmtQty, localDate, startOfLocalDay, endOfLocalDay, dateTime } from '../lib/format'
import { t } from '../lib/i18n'
import { MyTelegramAlerts } from '../components/TelegramSettings'

const RANGES = [
  { id: 'today', label: 'Today', daysBack: 0 },
  { id: '7', label: 'Last 7 days', daysBack: 6 },
  { id: '30', label: 'Last 30 days', daysBack: 29 },
]

// Admin and Manager only (the database enforces this too). Shows food cost, profit per dish,
// wastage value, and the daily cash reconciliation.
export default function Reports({ tenant, me }) {
  const [range, setRange] = useState('7')
  const [data, setData] = useState(null)
  const [ready, setReady] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [, setError] = useToastError()

  const daysBack = RANGES.find((r) => r.id === range).daysBack
  const from = startOfLocalDay(localDate(daysBack))
  const to = endOfLocalDay(localDate(0))
  const todayStart = startOfLocalDay(localDate(0))

  useEffect(() => {
    let cancelled = false
    async function load() {
      const [ing, rec, uni, items, sales, waste, closings, cash] = await Promise.all([
        supabase.from('ingredients').select('id, name, unit, unit_cost').eq('tenant_id', tenant.id),
        supabase.from('recipes').select('menu_item_id, ingredient_id, qty, unit').eq('tenant_id', tenant.id),
        supabase.from('units').select('code, factor'),
        supabase.from('menu_items').select('id, name, price, is_active').eq('tenant_id', tenant.id).order('name'),
        supabase
          .from('order_items')
          .select('menu_item_id, item_name, qty, line_total, orders!inner(created_at, status)')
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
      ])
      if (cancelled) return
      const failed = [ing, rec, uni, items, sales, waste, closings, cash].find((r) => r.error)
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
      })
    }
    load().finally(() => {
      if (!cancelled) setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [tenant.id, range, refresh])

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

    // Sales in the period, per dish
    const sold = {}
    for (const row of data.sales) {
      const key = row.menu_item_id || `name:${row.item_name}`
      sold[key] ||= { name: row.item_name, qty: 0, sales: 0, id: row.menu_item_id }
      sold[key].qty += Number(row.qty)
      sold[key].sales += Number(row.line_total)
    }

    // Profit per dish uses the price before tax (tax is passed on to the government)
    const dishRows = Object.values(sold)
      .map((s) => {
        const hasRecipe = s.id && costPerDish[s.id] !== undefined
        const menu = data.items.find((m) => m.id === s.id)
        const unitPrice = menu ? Number(menu.price) : s.qty ? s.sales / s.qty : 0
        const unitCost = hasRecipe ? costPerDish[s.id] : null
        return {
          key: s.id || s.name,
          name: s.name,
          qty: s.qty,
          sales: s.sales,
          unitPrice,
          unitCost,
          profit: hasRecipe ? unitPrice - unitCost : null,
          margin: hasRecipe && unitPrice > 0 ? ((unitPrice - unitCost) / unitPrice) * 100 : null,
          cost: hasRecipe ? unitCost * s.qty : null,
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

  if (!ready || !calc) return <PageSkeleton variant="rows" />

  const countedNumber = counted === '' ? null : Number(counted)
  const todayDifference = countedNumber === null ? null : countedNumber - data.cashToday
  const alreadyClosedToday = data.closings.some((c) => c.closing_date === localDate(0))

  return (
    <div className="flex flex-col gap-space-lg">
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
          <div className="overflow-x-auto">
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
        )}
      </section>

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
          <div className="overflow-x-auto">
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
          <div className="overflow-x-auto">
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
        )}
      </section>

      <MyTelegramAlerts tenant={tenant} isAdmin={me.role === 'admin'} />
    </div>
  )
}
