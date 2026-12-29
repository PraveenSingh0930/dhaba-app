import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { usePending } from '../lib/usePending'
import Spinner from '../components/Spinner'
import { canManageMenu } from '../lib/permissions'
import { rupees } from '../lib/format'
import Icon from '../components/Icon'
import Sheet, { sheetCancelBtn, sheetSaveBtn } from '../components/Sheet'
import { PageSkeleton } from '../components/Skeleton'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'
import { useConfirm } from '../lib/confirm'
import SortSelect from '../components/SortSelect'

const emptyItem = { id: null, category_id: '', name: '', price: '', tax_percent: '0', unit: 'plate', is_active: true }

const fieldClass =
  'bg-surface-container-low rounded-lg px-space-md py-space-sm font-body-md text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 w-full'
const labelClass = 'flex flex-col gap-1 font-label-md text-label-md text-on-surface-variant'
const btnPrimary =
  'inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container transition-colors disabled:opacity-50'
const btnSecondary =
  'inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-surface-container text-on-surface font-label-lg text-label-lg hover:bg-surface-container-high transition-colors'

const ITEM_SORTS = [
  { id: 'name', label: 'Name A to Z' },
  { id: 'latest', label: 'Latest' },
  { id: 'low', label: 'Price: low to high' },
  { id: 'high', label: 'Price: high to low' },
]

function sortItems(list, sort) {
  const copy = [...list]
  if (sort === 'latest') return copy.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  if (sort === 'low') return copy.sort((a, b) => Number(a.price) - Number(b.price))
  if (sort === 'high') return copy.sort((a, b) => Number(b.price) - Number(a.price))
  return copy.sort((a, b) => a.name.localeCompare(b.name))
}

export default function Menu({ me, tenant }) {
  const confirm = useConfirm()
  const editable = canManageMenu(me.role)
  const [categories, setCategories] = useState([])
  const [items, setItems] = useState([])
  const [units, setUnits] = useState([])
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('name')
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
      supabase.from('menu_items').select('id, category_id, name, price, tax_percent, unit, is_active, created_at').eq('tenant_id', tenant.id).order('name'),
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
  const selectedCategory = categories.find((c) => c.id === filter)
  const sortedItems = sortItems(visibleItems, sort)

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

  async function deleteCategory(c) {
    const ok = await confirm({
      title: t('Delete category?'),
      message: t('Delete "{name}"? Only empty categories can be deleted. This cannot be undone.', { name: c.name }),
      confirmLabel: t('Delete'),
    })
    if (!ok) return
    const { error } = await supabase.rpc('delete_category', { p_category: c.id })
    if (error) return fail(error)
    if (filter === c.id) setFilter('all')
    flash(t("Category deleted"))
    load()
  }

  async function deleteItem(i) {
    const ok = await confirm({
      title: t('Delete dish?'),
      message: t('Delete "{name}" from the menu and its recipe? Dishes that were already sold cannot be deleted, turn them off instead.', { name: i.name }),
      confirmLabel: t('Delete'),
    })
    if (!ok) return
    const { error } = await supabase.rpc('delete_menu_item', { p_item: i.id })
    if (error) return fail(error)
    flash(t("Dish deleted"))
    load()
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
      {/* Categories: filter chips with edit and delete controls */}
      <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-md sm:p-space-lg flex flex-col gap-space-md">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-label-lg text-label-lg text-on-surface">{t("Categories")}</h2>
          <span className="font-label-sm text-label-sm text-on-surface-variant">{categories.length}</span>
        </div>

        {/* Category dropdown with the selected category's actions beside it */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t("Choose category")} className={`${fieldClass} sm:w-72`}>
            <option value="all">{t("All")} ({items.length})</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({countByCategory[c.id] || 0}){c.is_active ? '' : ` · ${t("Hidden")}`}
              </option>
            ))}
          </select>
          {editable && selectedCategory && (
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <button
                onClick={() => run(`cat-${selectedCategory.id}`, () => toggleCategory(selectedCategory))}
                disabled={!!pending}
                className={`${btnSecondary} justify-center disabled:opacity-50`}
              >
                {pending === `cat-${selectedCategory.id}` ? <Spinner /> : <Icon name={selectedCategory.is_active ? 'visibility' : 'visibility_off'} className="text-[20px]" />}
                {selectedCategory.is_active ? t("Hide category") : t("Show category")}
              </button>
              <button
                onClick={() => run(`del-cat-${selectedCategory.id}`, () => deleteCategory(selectedCategory))}
                disabled={!!pending}
                className="inline-flex items-center justify-center gap-2 px-space-lg py-2.5 rounded-lg text-error bg-error-container/40 hover:bg-error-container font-label-lg text-label-lg disabled:opacity-50"
              >
                {pending === `del-cat-${selectedCategory.id}` ? <Spinner /> : <Icon name="delete" className="text-[20px]" />}
                {t("Delete category")}
              </button>
            </div>
          )}
        </div>

        {editable && (
          <form onSubmit={(e) => run('add-cat', () => addCategory(e))} className="flex flex-col sm:flex-row gap-2 pt-space-sm border-t border-surface-container">
            <input
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder={t("New category name")}
              className={`${fieldClass} flex-1`}
            />
            <button disabled={!!pending} className={`${btnSecondary} justify-center`}>
              {pending === 'add-cat' ? <Spinner /> : <Icon name="create_new_folder" className="text-[20px]" />} {t("Add category")}
            </button>
          </form>
        )}
      </section>

      {/* Dish cards */}
      <div className="flex justify-end">
        <SortSelect value={sort} onChange={setSort} options={ITEM_SORTS} />
      </div>
      {visibleItems.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-xl text-center font-body-md text-body-md text-on-surface-variant">
          No items here yet.{editable && ' Use "Add item" to create one.'}
        </div>
      ) : (
        <div className="grid gap-space-md sm:grid-cols-2 xl:grid-cols-3">
          {sortedItems.map((i) => (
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
                    <button
                      onClick={() => run(`del-item-${i.id}`, () => deleteItem(i))}
                      disabled={!!pending}
                      title={t("Delete dish")}
                      aria-label={t("Delete dish")}
                      className="p-2 rounded-lg text-error hover:bg-error-container disabled:opacity-50"
                    >
                      {pending === `del-item-${i.id}` ? <Spinner className="text-[20px]" /> : <Icon name="delete" className="text-[20px]" />}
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
        <Dialog
          title={form.id ? t("Edit item") : t("Add item")}
          onClose={() => setForm(null)}
          actions={
            <>
              <button type="button" onClick={() => setForm(null)} className={sheetCancelBtn}>{t("Cancel")}</button>
              <button type="submit" form="menu-item-form" disabled={!!pending} className={sheetSaveBtn}>{form.id ? t("Save changes") : t("Add item")}</button>
            </>
          }
        >
          <form id="menu-item-form" onSubmit={(e) => run('save-item', () => saveItem(e))} className="grid gap-space-md sm:grid-cols-2">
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
            <div className="flex justify-end gap-space-sm sm:col-span-2 max-sm:hidden sticky bottom-0 z-10 -mx-space-md sm:-mx-space-lg px-space-md sm:px-space-lg pt-space-sm pb-[max(env(safe-area-inset-bottom),0.75rem)] bg-surface-container-lowest border-t border-outline-variant/60 shadow-[0_-10px_16px_-8px_rgba(0,0,0,0.18)]">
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
        <Dialog
          title={t("Import many items")}
          onClose={() => setShowImport(false)}
          actions={
            <>
              <button type="button" onClick={() => setShowImport(false)} className={sheetCancelBtn}>{t("Cancel")}</button>
              <button type="button" onClick={() => run('import', importCsv)} disabled={!!pending} className={sheetSaveBtn}>Import</button>
            </>
          }
        >
          <div className="flex flex-col gap-space-md">
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              One item per line: category, item, price, tax percent, unit. Missing categories are created automatically.
            </p>
            <code className="block bg-surface-container-low rounded-lg px-space-md py-space-sm font-body-sm text-body-sm">
              Cold drinks,Thums Up 300 ml,40,5,bottle
            </code>
            <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={8} className={`${fieldClass} font-mono`} />
            <div className="flex justify-end gap-space-sm max-sm:hidden sticky bottom-0 z-10 -mx-space-md sm:-mx-space-lg px-space-md sm:px-space-lg pt-space-sm pb-[max(env(safe-area-inset-bottom),0.75rem)] bg-surface-container-lowest border-t border-outline-variant/60 shadow-[0_-10px_16px_-8px_rgba(0,0,0,0.18)]">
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


function Dialog({ title, onClose, children, actions }) {
  return (
    <Sheet title={title} onClose={onClose} wide actions={actions}>
      {children}
    </Sheet>
  )
}
