import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { usePending } from '../lib/usePending'
import Spinner from '../components/Spinner'
import { canManageMenu } from '../lib/permissions'
import { rupees } from '../lib/format'
import Icon from '../components/Icon'
import { PageSkeleton } from '../components/Skeleton'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'

const emptyItem = { id: null, category_id: '', name: '', price: '', tax_percent: '0', unit: 'plate', is_active: true }

const fieldClass =
  'bg-surface-container-low rounded-lg px-space-md py-space-sm font-body-md text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 w-full'
const labelClass = 'flex flex-col gap-1 font-label-md text-label-md text-on-surface-variant'
const btnPrimary =
  'inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container transition-colors disabled:opacity-50'
const btnSecondary =
  'inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-surface-container text-on-surface font-label-lg text-label-lg hover:bg-surface-container-high transition-colors'

export default function Menu({ me, tenant }) {
  const editable = canManageMenu(me.role)
  const [categories, setCategories] = useState([])
  const [items, setItems] = useState([])
  const [units, setUnits] = useState([])
  const [filter, setFilter] = useState('all')
  const [form, setForm] = useState(null) // null = closed, object = open (new or edit)
  const [showImport, setShowImport] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [csv, setCsv] = useState('')
  const [message, setMessage] = useState('')
  const [, setError] = useToastError()
  const [pending, run] = usePending()

  const [ready, setReady] = useState(false)

  async function load() {
    const [cats, its, uns] = await Promise.all([
      supabase.from('categories').select('id, name, sort_order, is_active').eq('tenant_id', tenant.id).order('sort_order').order('name'),
      supabase.from('menu_items').select('id, category_id, name, price, tax_percent, unit, is_active').eq('tenant_id', tenant.id).order('name'),
      supabase.from('units').select('code, label, family').order('family').order('code'),
    ])
    if (cats.error || its.error || uns.error) return fail(cats.error || its.error || uns.error)
    setCategories(cats.data)
    setItems(its.data)
    setUnits(uns.data)
  }

  useEffect(() => {
    load().finally(() => setReady(true))
  }, [])

  const categoryName = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c.name])), [categories])
  const countByCategory = useMemo(() => {
    const counts = {}
    items.forEach((i) => {
      counts[i.category_id] = (counts[i.category_id] || 0) + 1
    })
    return counts
  }, [items])
  const visibleItems = items.filter((i) => filter === 'all' || i.category_id === filter)

  function flash(text) {
    setMessage(text)
    setError('')
  }

  function fail(err) {
    setError(err.message)
    setMessage('')
  }

  async function addCategory(e) {
    e.preventDefault()
    const name = newCategory.trim()
    if (!name) return
    const { error } = await supabase.from('categories').insert({ tenant_id: tenant.id, name, sort_order: categories.length + 1 })
    if (error) return fail(error)
    setNewCategory('')
    flash(t("Category added"))
    load()
  }

  async function toggleCategory(c) {
    const { error } = await supabase.from('categories').update({ is_active: !c.is_active }).eq('id', c.id)
    if (error) return fail(error)
    load()
  }

  async function saveItem(e) {
    e.preventDefault()
    const payload = {
      tenant_id: tenant.id,
      category_id: form.category_id,
      name: form.name.trim(),
      price: Number(form.price),
      tax_percent: Number(form.tax_percent || 0),
      unit: form.unit.trim() || 'plate',
      is_active: form.is_active,
    }
    const request = form.id
      ? supabase.from('menu_items').update(payload).eq('id', form.id)
      : supabase.from('menu_items').insert(payload)
    const { error } = await request
    if (error) return fail(error)
    setForm(null)
    flash(form.id ? t("Item updated") : t("Item added"))
    load()
  }

  function openEdit(i) {
    setForm({
      id: i.id,
      category_id: i.category_id,
      name: i.name,
      price: String(i.price),
      tax_percent: String(i.tax_percent),
      unit: i.unit,
      is_active: i.is_active,
    })
  }

  function openNew() {
    setForm({ ...emptyItem, category_id: filter !== 'all' ? filter : categories[0]?.id || '' })
  }

  async function toggleItem(i) {
    const { error } = await supabase.from('menu_items').update({ is_active: !i.is_active }).eq('id', i.id)
    if (error) return fail(error)
    load()
  }

  // One item per line: category,item name,price,tax percent,unit (tax and unit optional)
  async function importCsv() {
    const rows = csv
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l, idx) => !(idx === 0 && l.toLowerCase().startsWith('category')))
      .map((l) => l.split(',').map((p) => p.trim()))

    if (rows.length === 0) return fail(new Error(t("Paste at least one line.")))
    const bad = rows.find((r) => r.length < 3 || !r[0] || !r[1] || Number.isNaN(Number(r[2])))
    if (bad) return fail(new Error(t("Check this line: {lines}", { lines: bad.join(', ') })))

    const idByName = Object.fromEntries(categories.map((c) => [c.name.toLowerCase(), c.id]))
    const newNames = [...new Set(rows.map((r) => r[0]).filter((n) => !idByName[n.toLowerCase()]))]
    if (newNames.length) {
      const { data, error } = await supabase
        .from('categories')
        .insert(newNames.map((name, k) => ({ tenant_id: tenant.id, name, sort_order: categories.length + k + 1 })))
        .select('id, name')
      if (error) return fail(error)
      data.forEach((c) => {
        idByName[c.name.toLowerCase()] = c.id
      })
    }

    // Keep the last line if the same item appears twice in the paste
    const unique = new Map()
    rows.forEach(([cat, name, price, tax, unit]) => {
      const category_id = idByName[cat.toLowerCase()]
      unique.set(`${category_id}|${name}`, {
        tenant_id: tenant.id,
        category_id,
        name,
        price: Number(price),
        tax_percent: Number(tax || 0),
        unit: unit || 'plate',
        is_active: true,
      })
    })

    const { error } = await supabase.from('menu_items').upsert([...unique.values()], { onConflict: 'category_id,name' })
    if (error) return fail(error)
    setCsv('')
    setShowImport(false)
    flash(t("Imported {n} items", { n: unique.size }))
    load()
  }

  if (!ready) return <PageSkeleton variant="cards" />

  return (
    <section className="flex flex-col gap-space-lg">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-space-md">
        <div>
          <h2 className="font-headline-lg text-headline-lg text-on-surface">{t("Menu")}</h2>
          <p className="font-body-md text-body-md text-on-surface-variant">
            {t("{n} dishes and drinks in {c} categories", { n: items.length, c: categories.length })}
          </p>
        </div>
        {editable && (
          <div className="flex gap-space-sm">
            <button onClick={() => setShowImport(true)} className={btnSecondary}>
              <Icon name="upload_file" className="text-[20px]" /> Import CSV
            </button>
            <button onClick={openNew} className={btnPrimary}>
              <Icon name="add" className="text-[20px]" /> Add item
            </button>
          </div>
        )}
      </div>

      {!editable && (
        <p className="font-body-sm text-body-sm text-on-surface-variant bg-surface-container-low rounded-lg px-space-md py-space-sm">
          {t("You can view the menu. Only Managers and above can change it.")}
        </p>
      )}
      {message && <p className="font-body-sm text-body-sm text-success">{message}</p>}

      {/* Categories */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg flex flex-col gap-space-md">
        <div className="flex flex-wrap items-center gap-space-sm">
          <CategoryPill active={filter === 'all'} onClick={() => setFilter('all')} label={t("All")} count={items.length} />
          {categories.map((c) => (
            <div key={c.id} className="flex items-center gap-1">
              <CategoryPill
                active={filter === c.id}
                onClick={() => setFilter(c.id)}
                label={c.name}
                count={countByCategory[c.id] || 0}
                muted={!c.is_active}
              />
              {editable && (
                <button
                  onClick={() => run(`cat-${c.id}`, () => toggleCategory(c))}
                  disabled={!!pending}
                  title={c.is_active ? t("Hide category") : t("Show category")}
                  className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container disabled:opacity-50"
                >
                  {pending === `cat-${c.id}` ? <Spinner /> : <Icon name={c.is_active ? 'visibility' : 'visibility_off'} className="text-[18px]" />}
                </button>
              )}
            </div>
          ))}
        </div>
        {editable && (
          <form onSubmit={(e) => run('add-cat', () => addCategory(e))} className="flex flex-wrap gap-space-sm">
            <input
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder={t("New category name")}
              className={`${fieldClass} max-w-xs`}
            />
            <button disabled={!!pending} className={btnSecondary}>
              {pending === 'add-cat' ? <Spinner /> : <Icon name="create_new_folder" className="text-[20px]" />} Add category
            </button>
          </form>
        )}
      </div>

      {/* Dish cards */}
      {visibleItems.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-xl text-center font-body-md text-body-md text-on-surface-variant">
          No items here yet.{editable && ' Use "Add item" to create one.'}
        </div>
      ) : (
        <div className="grid gap-space-md sm:grid-cols-2 xl:grid-cols-3">
          {visibleItems.map((i) => (
            <article
              key={i.id}
              className={`bg-surface-container-lowest rounded-xl shadow-sm p-space-lg flex flex-col gap-space-md border border-outline-variant/30 ${
                i.is_active ? '' : 'opacity-60'
              }`}
            >
              <div className="flex items-start justify-between gap-space-sm">
                <div className="min-w-0">
                  <span className="font-label-sm text-label-sm uppercase tracking-wide text-primary">
                    {categoryName[i.category_id]}
                  </span>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface truncate">{i.name}</h3>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded font-label-sm text-label-sm font-bold ${
                    i.is_active ? 'bg-tertiary-fixed text-on-tertiary-fixed' : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {i.is_active ? t("Active") : t("Hidden")}
                </span>
              </div>

              <div className="flex items-end justify-between">
                <div className="flex flex-col">
                  <span className="font-numeric-pos-lg text-numeric-pos-lg text-on-surface">{rupees(i.price)}</span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    {t("per {unit} · tax {tax}%", { unit: i.unit, tax: Number(i.tax_percent) })}
                  </span>
                </div>
                {editable && (
                  <div className="flex gap-1">
                    <button
                      onClick={() => openEdit(i)}
                      title={t("Edit")}
                      className="p-2 rounded-lg text-primary hover:bg-primary-fixed/40"
                    >
                      <Icon name="edit" className="text-[20px]" />
                    </button>
                    <button
                      onClick={() => run(`item-${i.id}`, () => toggleItem(i))}
                      disabled={!!pending}
                      title={i.is_active ? t("Hide from billing") : t("Show on billing")}
                      className="p-2 rounded-lg text-on-surface-variant hover:bg-surface-container disabled:opacity-50"
                    >
                      {pending === `item-${i.id}` ? <Spinner className="text-[20px]" /> : <Icon name={i.is_active ? 'visibility_off' : 'visibility'} className="text-[20px]" />}
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add / edit item dialog */}
      {form && (
        <Dialog title={form.id ? t("Edit item") : t("Add item")} onClose={() => setForm(null)}>
          <form onSubmit={(e) => run('save-item', () => saveItem(e))} className="grid gap-space-md sm:grid-cols-2">
            <label className={`${labelClass} sm:col-span-2`}>
              {t("Item name")}
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={fieldClass} />
            </label>
            <label className={labelClass}>
              {t("Category")}
              <select required value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className={fieldClass}>
                <option value="">{t("Choose")}</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className={labelClass}>
              Price (₹)
              <input required type="number" min="0" step="0.01" value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })} className={fieldClass} />
            </label>
            <label className={labelClass}>
              {t("Tax %")}
              <input type="number" min="0" max="100" step="0.01" value={form.tax_percent}
                onChange={(e) => setForm({ ...form, tax_percent: e.target.value })} className={fieldClass} />
            </label>
            <label className={labelClass}>
              {t("Unit")}
              <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={fieldClass}>
                {units.map((u) => <option key={u.code} value={u.code}>{u.label}</option>)}
                {form.unit && !units.some((u) => u.code === form.unit) && <option value={form.unit}>{form.unit}</option>}
              </select>
            </label>
            <label className="flex items-center gap-2 font-body-md text-body-md text-on-surface sm:col-span-2">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              {t("Show on billing screen")}
            </label>
            <div className="flex justify-end gap-space-sm sm:col-span-2">
              <button type="button" onClick={() => setForm(null)} className={btnSecondary}>{t("Cancel")}</button>
              <button disabled={!!pending} className={btnPrimary}>
                {pending === 'save-item' && <Spinner />}
                {form.id ? t("Save changes") : t("Add item")}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {/* CSV import dialog */}
      {showImport && (
        <Dialog title={t("Import many items")} onClose={() => setShowImport(false)}>
          <div className="flex flex-col gap-space-md">
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              One item per line: category, item, price, tax percent, unit. Missing categories are created automatically.
            </p>
            <code className="block bg-surface-container-low rounded-lg px-space-md py-space-sm font-body-sm text-body-sm">
              Cold drinks,Thums Up 300 ml,40,5,bottle
            </code>
            <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={8} className={`${fieldClass} font-mono`} />
            <div className="flex justify-end gap-space-sm">
              <button type="button" onClick={() => setShowImport(false)} className={btnSecondary}>{t("Cancel")}</button>
              <button type="button" onClick={() => run('import', importCsv)} disabled={!!pending} className={btnPrimary}>
                {pending === 'import' && <Spinner />}
                Import
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  )
}

function CategoryPill({ active, onClick, label, count, muted }) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-2 px-space-md py-2 rounded-full font-label-lg text-label-lg transition-colors ${
        active
          ? 'bg-primary text-on-primary'
          : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
      } ${muted ? 'line-through opacity-60' : ''}`}
    >
      {label}
      <span className={`px-1.5 rounded-full text-[11px] ${active ? 'bg-on-primary/20' : 'bg-surface-container-high'}`}>{count}</span>
    </button>
  )
}

function Dialog({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-space-md" onClick={onClose}>
      <div
        className="bg-surface-container-lowest rounded-xl shadow-xl w-full max-w-2xl p-space-md sm:p-space-xl flex flex-col gap-space-lg max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-headline-md text-headline-md text-on-surface">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant" title={t("Close")}>
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
