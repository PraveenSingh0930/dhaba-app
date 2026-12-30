import { sheetCancelBtn, sheetSaveBtn } from '../components/Sheet'
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from '../components/Icon'
import SortSelect from '../components/SortSelect'
import { MyTelegramAlerts } from '../components/TelegramSettings'
import Spinner from '../components/Spinner'
import RecipeEditor from '../components/RecipeEditor'
import { canManageMenu, featureOn } from '../lib/permissions'
import { downloadCsv, qty as fmtQty, rupees } from '../lib/format'
import { InventorySkeleton } from '../components/Skeleton'
import { useToastError, useToastSuccess } from '../lib/toast'
import { matchScore, rankMatches } from '../lib/search'
import { t } from '../lib/i18n'
import { useConfirm } from '../lib/confirm'

const FILTERS = [
  { id: 'all', label: 'All Items' },
  { id: 'in', label: 'In Stock' },
  { id: 'low', label: 'Low Stock' },
  { id: 'negative', label: 'Negative' },
]

// The units offered when adding an item, as in the design
const ITEM_UNITS = [
  { code: 'kg', label: 'kg' },
  { code: 'g', label: 'gram' },
  { code: 'litre', label: 'litre' },
  { code: 'bottle', label: 'bottle' },
  { code: 'piece', label: 'pcs' },
]

const MOVE_TYPES = [
  { id: 'purchase', label: 'Stock In', icon: 'add_circle' },
  { id: 'wastage', label: 'Wastage / Loss', icon: 'delete_sweep' },
  { id: 'adjustment', label: 'Physical Count', icon: 'equalizer' },
]

const PAGE_SIZE = 15

// Previous / next controls under the item list; hidden when everything fits on one page
function Pager({ page, pageCount, total, onChange }) {
  if (total <= PAGE_SIZE) return null
  const from = (page - 1) * PAGE_SIZE + 1
  const to = Math.min(page * PAGE_SIZE, total)
  const btn = 'px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high disabled:opacity-40'
  return (
    <nav className="mt-space-md flex flex-wrap items-center justify-between gap-space-sm" aria-label={t("Pagination")}>
      <span className="font-body-sm text-body-sm text-on-surface-variant">{t("Showing {from}-{to} of {total}", { from, to, total })}</span>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => onChange(page - 1)} disabled={page <= 1} className={btn}>{t("Previous")}</button>
        <span className="px-2 font-label-md text-label-md text-on-surface">{page} / {pageCount}</span>
        <button type="button" onClick={() => onChange(page + 1)} disabled={page >= pageCount} className={btn}>{t("Next")}</button>
      </div>
    </nav>
  )
}

function statusOf(i) {
  if (!i.is_active) return 'inactive'
  const q = Number(i.current_qty)
  if (q < 0) return 'negative'
  if (q <= Number(i.low_threshold)) return 'low'
  return 'in'
}

const INVENTORY_SORTS = [
  { id: 'name', label: 'Name A to Z' },
  { id: 'low', label: 'Stock: low to high' },
  { id: 'high', label: 'Stock: high to low' },
]

function sortInventory(list, sort) {
  const copy = [...list]
  if (sort === 'low') return copy.sort((a, b) => Number(a.current_qty) - Number(b.current_qty))
  if (sort === 'high') return copy.sort((a, b) => Number(b.current_qty) - Number(a.current_qty))
  return copy.sort((a, b) => a.name.localeCompare(b.name))
}

// Shared sizes so Receive Stock and Delete line up on phones and desktop
const restockBtn = 'inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-4 py-2 font-label-md text-label-md text-on-primary shadow-sm hover:bg-primary-container'
const trashBtn = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-error hover:bg-error-container disabled:opacity-50'

export default function Inventory({ me, tenant }) {
  const confirm = useConfirm()
  const [items, setItems] = useState([])
  const [lastPrice, setLastPrice] = useState({}) // ingredient id -> price paid at its latest purchase
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('name')
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const [adjusting, setAdjusting] = useState(null) // { item, type }
  const setMessage = useToastSuccess()
  const [, setError] = useToastError()
  const [deletingId, setDeletingId] = useState(null)
  const canEdit = canManageMenu(me.role)

  const [ready, setReady] = useState(false)

  async function load() {
    const [ing, prices] = await Promise.all([
      supabase
        .from('ingredients')
        .select('id, name, unit, current_qty, low_threshold, is_active')
        .eq('tenant_id', tenant.id)
        .order('name'),
      supabase.from('ingredient_last_purchase').select('ingredient_id, unit_cost').eq('tenant_id', tenant.id),
    ])
    if (ing.error) return setError(ing.error.message)
    if (prices.error) return setError(prices.error.message)
    setItems(ing.data)
    setLastPrice(Object.fromEntries(prices.data.map((r) => [r.ingredient_id, Number(r.unit_cost)])))
  }

  useEffect(() => {
    load().finally(() => setReady(true))
  }, [])

  async function removeIngredient(i) {
    const ok = await confirm({
      title: t("Delete ingredient?"),
      message: t("\"{name}\" will be removed from all recipes and its stock history will be deleted. This cannot be undone.", { name: i.name }),
      confirmLabel: t("Delete"),
    })
    if (!ok) return
    setDeletingId(i.id)
    const { error } = await supabase.rpc('delete_ingredient', { p_ingredient_id: i.id })
    setDeletingId(null)
    if (error) return setError(error.message)
    setMessage(t("Deleted {name}", { name: i.name }))
    setError('')
    load()
  }

  const counts = useMemo(() => {
    const active = items.filter((i) => i.is_active)
    const by = (s) => active.filter((i) => statusOf(i) === s).length
    return {
      all: active.length,
      in: by('in'),
      low: by('low'),
      negative: by('negative'),
    }
  }, [items])

  const q = search.trim().toLowerCase()
  const shown = items.filter((i) => {
    if (q && matchScore([i.name], q) === null) return false
    if (!i.is_active) return filter === 'all'
    if (filter === 'in' && statusOf(i) !== 'in') return false
    if (filter === 'low' && statusOf(i) !== 'low') return false
    if (filter === 'negative' && statusOf(i) !== 'negative') return false
    return true
  })

  // While searching, the closest matches come first; ties keep the chosen sort order
  const sorted = rankMatches(sortInventory(shown, sort), search, (i) => [i.name])
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pageItems = sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  function exportSheet() {
    downloadCsv(`inventory-${new Date().toISOString().slice(0, 10)}.csv`, [
      [t("Item"), t("Unit"), t("Current stock"), t("Alert level"), t("Status")],
      ...items.map((i) => [i.name, i.unit, i.current_qty, i.low_threshold, statusOf(i)]),
    ])
  }

  const pill = {
    negative: { cls: 'bg-error-container text-error', label: t("Negative Stock"), dot: true },
    low: { cls: 'bg-primary-fixed text-primary', label: null },
    in: { cls: 'bg-tertiary-fixed/40 text-tertiary', label: t("In Stock") },
    inactive: { cls: 'bg-surface-container text-secondary', label: t("Inactive") },
  }

  if (!ready) return <InventorySkeleton canEdit={canEdit} />

  return (
    <section className="flex flex-col gap-space-lg">

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-space-md">
        <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm flex items-center justify-between">
          <div className="flex flex-col">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t("Total Items")}</span>
            <span className="font-numeric-pos-lg text-numeric-pos-lg text-on-surface leading-none mt-space-xs">{counts.all}</span>
            <span className="font-body-sm text-body-sm text-secondary mt-1">{t("Active ingredients")}</span>
          </div>
          <div className="max-sm:hidden w-12 h-12 rounded-xl bg-surface-container flex items-center justify-center text-secondary">
            <Icon name="inventory_2" className="text-[24px]" />
          </div>
        </div>
        <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm flex items-center justify-between">
          <div className="flex flex-col">
            <span className="font-label-sm text-label-sm text-tertiary uppercase tracking-wider font-bold">{t("In Stock")}</span>
            <span className="font-numeric-pos-lg text-numeric-pos-lg text-tertiary leading-none mt-space-xs">{counts.in}</span>
            <span className="font-body-sm text-body-sm text-tertiary mt-1">{t("Above alert level")}</span>
          </div>
          <div className="max-sm:hidden w-12 h-12 rounded-xl bg-tertiary-fixed/30 flex items-center justify-center text-tertiary">
            <Icon name="check_circle" className="text-[24px]" />
          </div>
        </div>
        <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm flex items-center justify-between">
          <div className="flex flex-col">
            <span className="font-label-sm text-label-sm text-primary uppercase tracking-wider font-bold">{t("Low Stock")}</span>
            <span className="font-numeric-pos-lg text-numeric-pos-lg text-primary leading-none mt-space-xs">{counts.low}</span>
            <span className="font-body-sm text-body-sm text-primary mt-1">{t("Refill soon")}</span>
          </div>
          <div className="max-sm:hidden w-12 h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary">
            <Icon name="warning" className="text-[24px]" />
          </div>
        </div>
        <div className="bg-surface-container-lowest p-space-sm sm:p-space-md rounded-xl shadow-sm flex items-center justify-between">
          <div className="flex flex-col">
            <span className="font-label-sm text-label-sm text-error uppercase tracking-wider font-bold">{t("Negative Stock")}</span>
            <span className="font-numeric-pos-lg text-numeric-pos-lg text-error leading-none mt-space-xs">{counts.negative}</span>
            <span className="font-body-sm text-body-sm text-error mt-1">{t("Needs a count")}</span>
          </div>
          <div className="max-sm:hidden w-12 h-12 rounded-xl bg-error-container flex items-center justify-center text-error">
            <Icon name="crisis_alert" className="text-[24px]" />
          </div>
        </div>
      </div>

      {/* Managers get their own low-stock alerts here, since they cannot open Reports */}
      {me.role !== 'admin' && featureOn(tenant, 'telegram') && <MyTelegramAlerts tenant={tenant} isAdmin={false} />}

      {/* Toolbar */}
      <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm flex flex-col lg:flex-row items-center justify-between gap-space-md">
        <div className="flex flex-wrap items-center gap-space-sm w-full lg:w-auto">
          <div className="relative flex items-center w-full sm:w-72 bg-surface-container-low rounded-lg px-space-sm py-space-xs">
            <Icon name="search" className="text-on-surface-variant text-[20px] mr-2" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1) }}
              placeholder={t("Search chicken, paneer, rice...")}
              className="shadow-none bg-transparent text-on-surface font-body-md text-body-md w-full focus:outline-none placeholder:text-on-surface-variant/70"
            />
          </div>
          <div role="tablist" aria-label={t("Stock filter")} className="grid w-full grid-cols-4 gap-1 rounded-xl bg-surface-container-low p-1 sm:inline-flex sm:w-auto">
            {FILTERS.map((f) => {
              const n = f.id === 'all' ? counts.all : counts[f.id]
              const active = filter === f.id
              const danger = f.id === 'negative'
              return (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => { setFilter(f.id); setPage(1) }}
                  className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 font-label-md text-label-md transition-colors sm:flex-row sm:px-space-md sm:py-1.5 ${
                    active
                      ? 'bg-primary text-on-primary shadow-sm'
                      : danger
                        ? 'text-error hover:bg-error-container/40'
                        : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                  }`}
                >
                  <span className="whitespace-nowrap text-[12px] leading-tight sm:text-label-md">{t(f.label)}</span>
                  <span
                    className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                      active ? 'bg-on-primary/20 text-on-primary' : danger ? 'bg-error-container text-error' : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    {n}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="grid w-full grid-cols-[auto_1fr] gap-2 sm:flex sm:w-auto sm:items-center sm:gap-space-sm lg:w-auto">
          <button onClick={exportSheet} aria-label={t("Export Sheet")} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-surface-container px-4 font-label-lg text-label-lg text-on-surface transition-colors hover:bg-surface-container-high sm:h-auto sm:rounded-lg sm:px-space-md sm:py-2.5">
            <Icon name="download" className="text-[20px]" />
            <span className="">{t("Export Sheet")}</span>
          </button>
          {canEdit && (
            <button onClick={() => setAdding(true)} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label-lg text-label-lg text-on-primary shadow-md transition-colors hover:bg-primary-container sm:h-auto sm:w-auto sm:flex-none sm:rounded-lg sm:px-space-lg sm:py-2.5">
              <Icon name="add_circle" className="text-[20px]" />
              <span>{t("Add New Item")}</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex justify-end">
        <SortSelect value={sort} onChange={(v) => { setSort(v); setPage(1) }} options={INVENTORY_SORTS} />
      </div>

      {/* Phone: one card per ingredient */}
      <div className="md:hidden flex flex-col gap-space-sm">
        {shown.length === 0 && <p className="px-1 text-on-surface-variant">{t("No items match.")}</p>}
        {pageItems.map((i) => {
          const s = statusOf(i)
          const p = pill[s]
          const tone = s === 'negative' ? 'border-l-4 border-error' : s === 'low' ? 'border-l-4 border-primary' : 'border-l-4 border-transparent'
          const balanceTone = s === 'negative' ? 'text-error' : s === 'low' ? 'text-primary' : 'text-on-surface'
          return (
            <div key={i.id} className={`bg-surface-container-lowest rounded-xl shadow-sm p-space-md ${tone} ${i.is_active ? '' : 'opacity-50'}`}>
              <div className="flex items-start justify-between gap-space-sm">
                <div className="min-w-0">
                  <p className="font-headline-sm text-headline-sm text-on-surface truncate">{i.name}</p>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">{t("Alert at")} {fmtQty(i.low_threshold)} {i.unit}</p>
                </div>
                <span className={`shrink-0 inline-flex items-center gap-1 px-space-sm py-0.5 rounded-full font-label-sm text-label-sm font-bold ${p.cls}`}>
                  {p.dot && <span className="w-1.5 h-1.5 rounded-full bg-error" />}
                  {s === 'low' ? t("Low Stock") : p.label}
                </span>
              </div>
              <div className="mt-space-sm flex items-end justify-between gap-space-sm">
                <div className="min-w-0">
                  <p className="font-label-sm text-label-sm text-secondary uppercase tracking-wider">{t("Current balance")}</p>
                  <p className={`font-numeric-pos-lg text-numeric-pos-lg leading-tight ${balanceTone}`}>{fmtQty(i.current_qty)} {i.unit}</p>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">{t("Last price")}: {lastPrice[i.id] != null ? `${rupees(lastPrice[i.id])} / ${i.unit}` : '—'}</p>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-space-xs shrink-0">
                    {i.is_active && (
                      <button
                        onClick={() => setAdjusting({ item: i, type: 'purchase' })}
                        className={restockBtn}
                      >
                        <Icon name="add_circle" className="text-[18px]" />
                        {t("Receive Stock")}
                      </button>
                    )}
                    <button
                      onClick={() => removeIngredient(i)}
                      disabled={deletingId !== null}
                      aria-label={t("Delete ingredient")}
                      className={trashBtn}
                    >
                      {deletingId === i.id ? <Spinner /> : <Icon name="delete" className="text-[18px]" />}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-surface-container-low font-label-md text-label-md text-on-surface-variant uppercase tracking-wider">
                <th className="py-space-md px-space-lg">{t("Item")}</th>
                <th className="py-space-md px-space-md">{t("Current balance")}</th>
                <th className="py-space-md px-space-md">{t("Last price")}</th>
                <th className="py-space-md px-space-md">{t("Alert level")}</th>
                <th className="py-space-md px-space-md">{t("Status")}</th>
                {canEdit && <th className="py-space-md px-space-lg text-right">{t("Quick restock")}</th>}
              </tr>
            </thead>
            <tbody className="font-body-md text-body-md">
              {pageItems.map((i) => {
                const s = statusOf(i)
                const p = pill[s]
                const rowTone = s === 'negative' ? 'bg-error-container/10' : s === 'low' ? 'bg-primary-fixed/10' : ''
                const low = s === 'low'
                return (
                  <tr key={i.id} className={`hover:bg-surface-container-low/50 transition-colors border-t border-surface-container ${rowTone} ${i.is_active ? '' : 'opacity-50'}`}>
                    <td className="py-space-lg px-space-lg">
                      <div className="flex items-center gap-space-md">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-fixed/50 text-primary">
                          <Icon name="restaurant" className="text-[20px]" />
                        </div>
                        <div className="flex flex-col">
                          <span className="font-headline-sm text-headline-sm text-on-surface">{i.name}</span>
                          <span className="font-body-sm text-body-sm text-on-surface-variant">Ingredient • unit: {i.unit}</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-space-md px-space-md">
                      <span className={`font-numeric-pos-md text-numeric-pos-md ${s === 'negative' ? 'text-error' : low ? 'text-primary' : 'text-on-surface'}`}>
                        {fmtQty(i.current_qty)} {i.unit}
                      </span>
                    </td>
                    <td className="py-space-md px-space-md">
                      <span className="font-numeric-pos-md text-numeric-pos-md text-on-surface whitespace-nowrap">
                        {lastPrice[i.id] != null ? `${rupees(lastPrice[i.id])} / ${i.unit}` : '—'}
                      </span>
                    </td>
                    <td className="py-space-md px-space-md">
                      <span className="inline-flex whitespace-nowrap rounded-md bg-surface-container px-2.5 py-1 font-body-sm text-body-sm text-on-surface-variant">{fmtQty(i.low_threshold)} {i.unit}</span>
                    </td>
                    <td className="py-space-md px-space-md">
                      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 font-label-sm text-label-sm font-bold ${p.cls}`}>
                        {p.dot && <span className="w-1.5 h-1.5 rounded-full bg-error" />}
                        {s === 'low' ? t("Low Stock ({qty} {unit} left)", { qty: fmtQty(i.current_qty), unit: i.unit }) : t(p.label)}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="py-space-md px-space-lg text-right">
                        <div className="flex items-center justify-end gap-2">
                          {i.is_active && (
                            <button
                              onClick={() => setAdjusting({ item: i, type: 'purchase' })}
                              className={restockBtn}
                            >
                              <Icon name="add_circle" className="text-[18px]" />
                              {t("Receive Stock")}
                            </button>
                          )}
                          <button
                            onClick={() => removeIngredient(i)}
                            disabled={deletingId !== null}
                            title={t("Delete ingredient")}
                            aria-label={t("Delete ingredient")}
                            className={trashBtn}
                          >
                            {deletingId === i.id ? <Spinner /> : <Icon name="delete" className="text-[18px]" />}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
              {shown.length === 0 && (
                <tr><td className="px-space-lg py-space-md text-on-surface-variant" colSpan={canEdit ? 5 : 4}>{t("No items match.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Pager page={safePage} pageCount={pageCount} total={sorted.length} onChange={setPage} />

      <RecipeEditor me={me} tenant={tenant} />

      {adding && (
        <AddItemModal
          tenantId={tenant.id}
          onClose={() => setAdding(false)}
          onSaved={(text) => {
            setAdding(false)
            setMessage(text)
            load()
          }}
        />
      )}
      {adjusting && (
        <AdjustModal
          tenantId={tenant.id}
          item={adjusting.item}
          lastPrice={lastPrice[adjusting.item.id]}
          initialType={adjusting.type}
          onClose={() => setAdjusting(null)}
          onSaved={(text) => {
            setAdjusting(null)
            setMessage(text)
            load()
          }}
        />
      )}
    </section>
  )
}

function Modal({ children, onClose }) {
  return (
    <div className="sheet-backdrop fixed inset-0 z-50 flex items-end justify-center bg-inverse-surface/55 backdrop-blur-[2px] sm:items-center sm:p-space-lg" onClick={onClose}>
      <div className="sheet-panel relative flex w-full sm:max-w-2xl max-h-[92dvh] sm:max-h-[88vh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl bg-surface-container-lowest shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mt-2 mb-1 h-1.5 w-11 shrink-0 rounded-full bg-outline-variant sm:hidden" />
        <div className="hidden sm:block h-2 w-full bg-primary shrink-0" />
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
          {children}
        </div>
      </div>
    </div>
  )
}

function ModalHeader({ icon, title, subtitle, onClose, actions }) {
  return (
    <div className="px-space-md sm:px-space-xl pt-space-sm sm:pt-space-lg pb-space-sm flex items-start justify-between gap-space-sm">
      <div className="flex items-center gap-space-md">
        <div className="max-sm:hidden w-12 h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary shrink-0">
          <Icon name={icon} className="text-[28px]" />
        </div>
        <div className="flex flex-col">
          <h2 className="font-headline-md text-headline-md sm:font-headline-lg sm:text-headline-lg text-on-surface leading-tight">{title}</h2>
          <p className="font-body-md text-body-md text-on-surface-variant">{subtitle}</p>
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 sm:hidden">{actions}</div>}
      <button onClick={onClose} className="w-9 h-9 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors">
        <Icon name="close" className="text-[20px]" />
      </button>
    </div>
  )
}

function AddItemModal({ onClose, onSaved, tenantId }) {
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('kg')
  const [initial, setInitial] = useState('')
  const [alert, setAlert] = useState('')
  const [cost, setCost] = useState('')
  const [, setError] = useToastError()
  const [busy, setBusy] = useState(false)

  async function save(e) {
    e.preventDefault()
    setError('')
    if (!name.trim()) return setError(t("Enter the item name."))
    if (cost !== '' && Number(cost) < 0) return setError(t("Cost cannot be negative."))
    setBusy(true)
    const { data, error } = await supabase
      .from('ingredients')
      .insert({ tenant_id: tenantId, name: name.trim(), unit, low_threshold: Number(alert || 0), unit_cost: Number(cost || 0) })
      .select('id')
      .single()
    if (error) {
      setBusy(false)
      return setError(error.message.includes('duplicate') ? t("An item with this name already exists.") : error.message)
    }
    if (Number(initial) > 0) {
      const { error: stockError } = await supabase.from('stock_movements').insert({
        tenant_id: tenantId,
        ingredient_id: data.id,
        movement_type: 'purchase',
        qty: Number(initial),
      })
      if (stockError) {
        setBusy(false)
        return setError(stockError.message)
      }
    }
    setBusy(false)
    onSaved(t("{name} added", { name: name.trim() }))
  }

  return (
    <Modal onClose={onClose}>
      <ModalHeader
        icon="post_add"
        title={t("Add New Inventory Item")}
        subtitle={t("Add an ingredient or raw material to track.")}
        onClose={onClose}
        actions={
          <>
            <button type="button" onClick={onClose} disabled={busy} className={sheetCancelBtn}>{t("Cancel")}</button>
            <button type="submit" form="inventory-add-form" disabled={busy} className={sheetSaveBtn}>{busy ? t("Saving...") : t("Save item")}</button>
          </>
        }
      />
      <form id="inventory-add-form" onSubmit={save} className="px-space-md sm:px-space-xl py-space-md flex flex-col gap-space-md">
        <div className="flex flex-col gap-1.5">
          <label className="font-label-lg text-label-lg text-on-surface flex items-center justify-between">
            <span>{t("Item name")}</span>
            <span className="text-primary text-[11px] font-bold uppercase tracking-wider">{t("Required")}</span>
          </label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("e.g. Paneer or Chicken Curry Cut")}
            className="w-full bg-surface-container-low rounded-lg px-space-md py-3 text-on-surface font-body-lg text-body-lg focus:bg-surface-container focus:outline-none" />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="font-label-lg text-label-lg text-on-surface">{t("Measurement unit")}</label>
          <div className="grid grid-cols-5 gap-space-xs">
            {ITEM_UNITS.map((u) => (
              <button key={u.code} type="button" onClick={() => setUnit(u.code)}
                className={`py-2.5 rounded-lg font-label-lg text-label-lg transition-all ${unit === u.code ? 'bg-primary text-on-primary' : 'bg-surface-container-low text-on-surface hover:bg-surface-container'}`}>
                {t(u.label)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
          <div className="flex flex-col gap-1.5">
            <label className="font-label-lg text-label-lg text-on-surface">Initial stock ({unit})</label>
            <input type="number" min="0" step="0.001" value={initial} onChange={(e) => setInitial(e.target.value)} placeholder="0"
              className="w-full bg-surface-container-low rounded-lg px-space-md py-3 text-on-surface font-numeric-pos-md text-numeric-pos-md focus:bg-surface-container focus:outline-none" />
            <span className="font-body-sm text-body-sm text-on-surface-variant">{t("Opening balance you have in the dhaba")}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="font-label-lg text-label-lg text-on-surface">Low stock alert at ({unit})</label>
            <input type="number" min="0" step="0.001" value={alert} onChange={(e) => setAlert(e.target.value)} placeholder="0"
              className="w-full bg-surface-container-low rounded-lg px-space-md py-3 text-on-surface font-numeric-pos-md text-numeric-pos-md focus:bg-surface-container focus:outline-none text-primary" />
            <span className="font-body-sm text-body-sm text-primary">{t("You get a low-stock alert below this")}</span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="font-label-lg text-label-lg text-on-surface">{t("Cost per {unit} (₹)", { unit })}</label>
          <input type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0"
            className="w-full bg-surface-container-low rounded-lg px-space-md py-3 text-on-surface font-numeric-pos-md text-numeric-pos-md focus:bg-surface-container focus:outline-none" />
          <span className="font-body-sm text-body-sm text-on-surface-variant">{t("Used to work out food cost and profit in Reports")}</span>
        </div>

        <div className="flex justify-end gap-space-sm max-sm:hidden sticky bottom-0 z-10 -mx-space-md sm:-mx-space-xl px-space-md sm:px-space-xl pt-space-sm pb-[max(env(safe-area-inset-bottom),0.75rem)] bg-surface-container-lowest border-t border-outline-variant/60 shadow-[0_-10px_16px_-8px_rgba(0,0,0,0.18)]">
          <button type="button" onClick={onClose} className="px-space-md py-2.5 rounded-lg text-on-surface-variant hover:bg-surface-container font-label-lg text-label-lg">{t("Cancel")}</button>
          <button type="submit" disabled={busy} className="inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg shadow-md hover:bg-primary-container disabled:opacity-60">
            {busy && <Spinner />}
            {busy ? t("Saving...") : t("Save item")}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function AdjustModal({ item, initialType, onClose, onSaved, tenantId, lastPrice }) {
  const [type, setType] = useState(initialType)
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [cost, setCost] = useState('')
  const [, setError] = useToastError()
  const [busy, setBusy] = useState(false)

  const current = Number(item.current_qty)
  const value = Number(amount || 0)
  const delta = type === 'purchase' ? value : type === 'wastage' ? -value : value - current
  const next = current + delta

  async function save(e) {
    e.preventDefault()
    setError('')
    if (type !== 'adjustment' && !(value > 0)) return setError(t("Enter a quantity above zero."))
    if (delta === 0) return setError(t("Nothing to change."))
    if (type !== 'purchase' && !reason.trim()) return setError(t("Enter a reason."))
    if (next < 0) return setError(t("Not enough stock. Only {qty} {unit} left.", { qty: fmtQty(current), unit: item.unit }))
    const hasCost = type === 'purchase' && cost !== ''
    if (hasCost && Number(cost) < 0) return setError(t("Cost cannot be negative."))
    setBusy(true)
    const { error } = await supabase.from('stock_movements').insert({
      tenant_id: tenantId,
      ingredient_id: item.id,
      movement_type: type,
      qty: delta,
      unit_cost: hasCost ? Number(cost) : null,
      reason: reason.trim() || null,
    })
    if (error) {
      setBusy(false)
      return setError(error.message)
    }
    if (hasCost) {
      const { error: costError } = await supabase.from('ingredients').update({ unit_cost: Number(cost) }).eq('id', item.id)
      if (costError) {
        setBusy(false)
        return setError(costError.message)
      }
    }
    setBusy(false)
    onSaved(`${item.name} stock updated`)
  }

  return (
    <Modal onClose={onClose}>
      <ModalHeader
        icon="inventory_2"
        title={t("Update Stock: {name}", { name: item.name })}
        subtitle={t("Current: {qty} {unit}", { qty: fmtQty(current), unit: item.unit })}
        onClose={onClose}
        actions={
          <>
            <button type="button" onClick={onClose} disabled={busy} className={sheetCancelBtn}>{t("Cancel")}</button>
            <button type="button" onClick={save} disabled={busy} className={sheetSaveBtn}>{busy ? t("Saving...") : t("Save stock update")}</button>
          </>
        }
      />
      <form onSubmit={save} className="flex flex-col gap-space-md px-space-md sm:px-space-xl py-space-sm sm:py-space-md">
        <div className="flex flex-col gap-2">
          <span className="font-label-lg text-label-lg text-on-surface">{t("Action")}</span>
          <div className="grid grid-cols-3 gap-2">
            {MOVE_TYPES.map((m) => (
              <button key={m.id} type="button" onClick={() => { setType(m.id); setAmount('') }}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 min-h-[56px] px-1 py-2 rounded-xl text-center font-label-md text-label-md leading-tight transition-all ${type === m.id ? 'bg-primary text-on-primary shadow-md' : 'bg-surface-container-low text-on-surface hover:bg-surface-container'}`}>
                <Icon name={m.icon} className="text-[22px] sm:text-[18px]" />
                <span>{t(m.label)}</span>
              </button>
            ))}
          </div>
        </div>

        <label className="flex flex-col gap-2">
          <span className="font-label-lg text-label-lg text-on-surface">
            {type === 'adjustment' ? t("Counted quantity ({unit})", { unit: item.unit }) : t(type === 'purchase' ? "Quantity to add ({unit})" : "Quantity to remove ({unit})", { unit: item.unit })}
          </span>
          <input type="number" inputMode="decimal" min="0" step="0.001" value={amount} onChange={(e) => setAmount(e.target.value)}
            className="w-full bg-surface-container-low rounded-xl px-space-md py-3.5 text-on-surface font-numeric-pos-md text-numeric-pos-md focus:bg-surface-container focus:outline-none" />
          {type === 'purchase' && (
            <span className="flex flex-wrap gap-2 pt-1">
              {[5, 10, 20, 30].map((n) => (
                <button key={n} type="button" onClick={() => setAmount(String(n))}
                  className="px-3 py-1.5 rounded-lg bg-primary-fixed/60 text-primary font-label-sm text-label-sm hover:bg-primary hover:text-on-primary">+{n} {item.unit}</button>
              ))}
            </span>
          )}
        </label>

        {type === 'purchase' && (
          <label className="flex flex-col gap-2">
            <span className="font-label-lg text-label-lg text-on-surface">{t("Cost per {unit} (₹, optional)", { unit: item.unit })}</span>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              {t("Last price")}: {lastPrice != null ? `${rupees(lastPrice)} / ${item.unit}` : t("No purchase price yet")}
            </span>
            <input type="number" inputMode="decimal" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} placeholder={String(item.unit_cost ?? 0)}
              className="w-full bg-surface-container-low rounded-xl px-space-md py-3.5 text-on-surface font-numeric-pos-md text-numeric-pos-md focus:bg-surface-container focus:outline-none" />
            <span className="font-body-sm text-body-sm text-on-surface-variant">{t("Saves as this ingredient's cost for food cost in Reports")}</span>
          </label>
        )}

        <label className="flex flex-col gap-2">
          <span className="font-label-lg text-label-lg text-on-surface">
            {type === 'purchase' ? t("Supplier or reference (optional)") : t("Reason (required)")}
          </span>
          <input value={reason} onChange={(e) => setReason(e.target.value)}
            className="w-full bg-surface-container-low rounded-xl px-space-md py-3.5 text-on-surface font-body-lg text-body-lg focus:bg-surface-container focus:outline-none" />
        </label>

        <div className="bg-surface-container-low p-space-md rounded-xl grid grid-cols-3 gap-2 text-center">
          <div className="min-w-0"><div className="font-label-sm text-label-sm text-secondary uppercase">{t("Current")}</div><div className="font-label-lg text-label-lg sm:font-numeric-pos-md sm:text-numeric-pos-md text-on-surface break-words">{fmtQty(current)} {item.unit}</div></div>
          <div className="min-w-0"><div className="font-label-sm text-label-sm text-secondary uppercase">{t("Change")}</div><div className={`font-label-lg text-label-lg sm:font-numeric-pos-md sm:text-numeric-pos-md break-words ${delta < 0 ? 'text-error' : 'text-tertiary'}`}>{delta > 0 ? '+' : ''}{fmtQty(delta)} {item.unit}</div></div>
          <div className="min-w-0"><div className="font-label-sm text-label-sm text-secondary uppercase">{t("New balance")}</div><div className={`font-label-lg text-label-lg sm:font-numeric-pos-md sm:text-numeric-pos-md break-words ${next < 0 ? 'text-error' : 'text-on-surface'}`}>{fmtQty(next)} {item.unit}</div></div>
        </div>
      </form>

      <div className="max-sm:hidden sticky bottom-0 mt-auto flex gap-space-sm px-space-md sm:px-space-xl py-space-md bg-surface-container-lowest border-t border-surface-container">
        <button type="button" onClick={onClose} className="flex-1 sm:flex-none px-space-md py-3 sm:py-2.5 rounded-xl bg-surface-container-low sm:bg-transparent text-on-surface-variant hover:bg-surface-container font-label-lg text-label-lg">{t("Cancel")}</button>
        <button type="button" onClick={save} disabled={busy} className="flex-[2] sm:flex-none inline-flex items-center justify-center gap-2 px-space-lg py-3 sm:py-2.5 rounded-xl bg-primary text-on-primary font-label-lg text-label-lg shadow-md hover:bg-primary-container disabled:opacity-60">
          {busy && <Spinner />}
          {busy ? t("Saving...") : t("Save stock update")}
        </button>
      </div>
    </Modal>
  )
}
