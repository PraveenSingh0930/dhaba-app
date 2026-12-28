import { useMemo } from 'react'
import { rupees, rupeesShort } from '../lib/format'
import { t, dateLocale } from '../lib/i18n'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const HOURS = Array.from({ length: 16 }, (_, k) => k + 8) // 8 AM to 11 PM
const DAY_COUNT = 30

// Local midnight, offset in days from today
function dayStart(offset) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return d
}

const keyOf = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

const card = 'bg-surface-container-lowest p-space-lg rounded-xl shadow-sm'

// Three owner analytics panels, built from the last 30 days of paid bills.
// orders: paid bills with created_at, grand_total and order_items(item_name)
// menuNames: names of dishes that are active on the menu
export default function TrendAnalytics({ orders, menuNames }) {
  const data = useMemo(() => {
    const days = Array.from({ length: DAY_COUNT }, (_, k) => {
      const start = dayStart(k - (DAY_COUNT - 1))
      return { key: keyOf(start), date: start, revenue: 0, bills: 0 }
    })
    const dayIndex = Object.fromEntries(days.map((d, i) => [d.key, i]))

    const grid = Array.from({ length: 7 }, () => Array(HOURS.length).fill(0))
    const soldIn30 = new Set()
    const soldIn7 = new Set()
    const weekAgo = dayStart(-6)

    orders.forEach((o) => {
      const at = new Date(o.created_at)
      const amount = Number(o.grand_total)
      const idx = dayIndex[keyOf(at)]
      if (idx !== undefined) {
        days[idx].revenue += amount
        days[idx].bills += 1
      }
      const h = at.getHours() - HOURS[0]
      if (h >= 0 && h < HOURS.length) grid[at.getDay()][h] += 1
      ;(o.order_items || []).forEach((i) => {
        soldIn30.add(i.item_name)
        if (at >= weekAgo) soldIn7.add(i.item_name)
      })
    })

    const withSales = days.filter((d) => d.bills > 0)
    const best = withSales.reduce((b, d) => (!b || d.revenue > b.revenue ? d : b), null)
    const worst = withSales.reduce((w, d) => (!w || d.revenue < w.revenue ? d : w), null)
    const maxRevenue = Math.max(1, ...days.map((d) => d.revenue))
    const maxCell = Math.max(1, ...grid.flat())

    const slow30 = menuNames.filter((n) => !soldIn30.has(n))
    const slow7 = menuNames.filter((n) => soldIn30.has(n) && !soldIn7.has(n))

    return { days, best, worst, maxRevenue, grid, maxCell, slow30, slow7 }
  }, [orders, menuNames])

  const { days, best, worst, maxRevenue, grid, maxCell, slow30, slow7 } = data
  const total = days.reduce((s, d) => s + d.revenue, 0)

  return (
    <section className="flex flex-col gap-space-lg">
      <div>
        <h2 className="font-headline-sm text-headline-sm text-on-surface">{t("Analytics")}</h2>
        <p className="font-body-sm text-body-sm text-on-surface-variant">Last 30 days • {rupees(total)} total sales</p>
      </div>

      {/* Sales trend */}
      <div className={card}>
        <div className="mb-space-md">
          <h3 className="font-headline-sm text-headline-sm text-on-surface">{t("Daily sales trend")}</h3>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            {best && <>{t("Best day")} <strong className="text-tertiary-container">{best.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</strong> ({rupeesShort(best.revenue)}). </>}
            {worst && best !== worst && <>{t("Slowest day")} <strong className="text-error">{worst.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</strong> ({rupeesShort(worst.revenue)}).</>}
          </p>
        </div>
        <div className="flex items-end gap-[3px] h-48">
          {days.map((d) => {
            const isBest = best && d.key === best.key && d.revenue > 0
            const isWorst = worst && best !== worst && d.key === worst.key
            const tone = isBest ? 'bg-tertiary-container' : isWorst ? 'bg-error' : 'bg-primary/40'
            return (
              <div
                key={d.key}
                className="flex-1 h-full flex flex-col justify-end"
                title={t("{date} • {amt} • {n} bills", { date: d.date.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' }), amt: rupees(d.revenue), n: d.bills })}
              >
                <div className={`w-full rounded-t ${tone}`} style={{ height: `${(d.revenue / maxRevenue) * 100}%`, minHeight: d.revenue > 0 ? '2px' : '0' }} />
              </div>
            )
          })}
        </div>
        <div className="flex gap-[3px] mt-1">
          {days.map((d, i) => (
            <span key={d.key} className="flex-1 text-center font-label-sm text-label-sm text-on-surface-variant">
              {i % 5 === 0 || i === days.length - 1 ? d.date.getDate() : ''}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-space-md mt-space-sm font-label-sm text-label-sm text-on-surface-variant">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-tertiary-container" /> {t("Best day")}</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-error" /> {t("Slowest day")}</span>
        </div>
      </div>

      {/* Busiest days and hours */}
      <div className={card}>
        <div className="mb-space-md">
          <h3 className="font-headline-sm text-headline-sm text-on-surface">{t("Busiest days and hours")}</h3>
          <p className="font-body-sm text-body-sm text-on-surface-variant">{t("Number of bills by weekday and hour. Darker means busier. Plan staff and stock around these.")}</p>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[640px]">
            <div className="flex gap-[3px] mb-1">
              <span className="w-10 shrink-0" />
              {HOURS.map((h) => (
                <span key={h} className="flex-1 text-center font-label-sm text-label-sm text-on-surface-variant">{h % 2 === 0 ? h : ''}</span>
              ))}
            </div>
            {grid.map((row, day) => (
              <div key={day} className="flex gap-[3px] mb-[3px] items-center">
                <span className="w-10 shrink-0 font-label-sm text-label-sm text-on-surface-variant">{t(WEEKDAYS[day])}</span>
                {row.map((count, h) => (
                  <div
                    key={h}
                    title={t("{day} {hour}:00 • {n} bills", { day: t(WEEKDAYS[day]), hour: HOURS[h], n: count })}
                    className="flex-1 h-7 rounded bg-primary"
                    style={{ opacity: count === 0 ? 0.06 : 0.2 + 0.8 * (count / maxCell) }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Slow sellers */}
      <div className={card}>
        <h3 className="font-headline-sm text-headline-sm text-on-surface mb-space-md">{t("Slow sellers")}</h3>
        {slow30.length === 0 && slow7.length === 0 && (
          <p className="text-sm text-success">{t("Every active dish has sold in the last 30 days.")}</p>
        )}
        {slow30.length > 0 && (
          <div className="mb-space-md">
            <p className="font-label-md text-label-md text-error mb-1">No sales in 30 days ({slow30.length})</p>
            <p className="font-body-sm text-body-sm text-on-surface">{slow30.join(', ')}</p>
          </div>
        )}
        {slow7.length > 0 && (
          <div>
            <p className="font-label-md text-label-md text-on-surface-variant mb-1">No sales in the last 7 days ({slow7.length})</p>
            <p className="font-body-sm text-body-sm text-on-surface">{slow7.join(', ')}</p>
          </div>
        )}
        <p className="font-body-sm text-body-sm text-on-surface-variant mt-space-md">{t("Consider hiding these from the menu in the Menu tab if they are no longer made.")}</p>
      </div>
    </section>
  )
}
