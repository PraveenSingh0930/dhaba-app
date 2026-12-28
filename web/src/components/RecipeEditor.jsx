import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from './Icon'
import Spinner from './Spinner'
import { usePending } from '../lib/usePending'
import { canManageMenu } from '../lib/permissions'
import { PageSkeleton } from './Skeleton'
import { useToastError } from '../lib/toast'
import { rupees } from '../lib/format'
import { t } from '../lib/i18n'
import { useConfirm } from '../lib/confirm'

const field = 'w-full bg-surface-container-lowest rounded-lg px-space-sm py-2.5 font-body-md text-body-md text-on-surface border border-outline-variant/40 focus:outline-none focus:border-primary disabled:bg-transparent disabled:border-transparent disabled:text-on-surface'

// Comparable form of a recipe, to tell whether the editor has unsaved changes
const clean = (list) =>
  list
    .filter((r) => r.ingredient_id)
    .map((r) => ({ ingredient_id: r.ingredient_id, qty: Number(r.qty) || 0, unit: r.unit || '' }))

// Links each menu item to the ingredients it uses. Billing uses these to reduce stock.
export default function RecipeEditor({ me, tenant }) {
  const confirm = useConfirm()
  const canEdit = canManageMenu(me.role)
  const [menuItems, setMenuItems] = useState([])
  const [ingredients, setIngredients] = useState([])
  const [units, setUnits] = useState([])
  const [recipes, setRecipes] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [rows, setRows] = useState([])
  const [search, setSearch] = useState('')
  const [message, setMessage] = useState('')
  const [, setError] = useToastError()
  const [pending, run] = usePending()
  const [ready, setReady] = useState(false)

  async function load() {
    const [m, i, u, r] = await Promise.all([
      supabase.from('menu_items').select('id, name').eq('tenant_id', tenant.id).order('name'),
      supabase.from('ingredients').select('id, name, unit, unit_cost').eq('tenant_id', tenant.id).eq('is_active', true).order('name'),
      supabase.from('units').select('code, label, family, factor').order('family').order('code'),
      supabase.from('recipes').select('menu_item_id, ingredient_id, qty, unit').eq('tenant_id', tenant.id),
    ])
    const err = m.error || i.error || u.error || r.error
    if (err) return setError(err.message)
    setMenuItems(m.data)
    setIngredients(i.data)
    setUnits(u.data)
    setRecipes(r.data)
  }

  useEffect(() => {
    load().finally(() => setReady(true))
  }, [])

  const ingById = useMemo(() => Object.fromEntries(ingredients.map((i) => [i.id, i])), [ingredients])
  const unitById = useMemo(() => Object.fromEntries(units.map((u) => [u.code, u])), [units])

  // Recipes saved for each dish
  const linesByItem = useMemo(() => {
    const map = {}
    recipes.forEach((r) => (map[r.menu_item_id] ||= []).push(r))
    return map
  }, [recipes])

  const savedLines = selectedId ? linesByItem[selectedId] || [] : []
  const dirty = JSON.stringify(clean(rows)) !== JSON.stringify(clean(savedLines.map((r) => ({ ...r, qty: String(Number(r.qty)) }))))

  // Only units from the same family can be used (grams for paneer, not millilitres)
  function unitsFor(ingredientId) {
    const ing = ingById[ingredientId]
    if (!ing) return []
    const family = unitById[ing.unit]?.family
    return units.filter((u) => u.family === family)
  }

  // Cost of one plate for one row, in rupees (null if the cost is not known yet)
  function rowCost(row) {
    const ing = ingById[row.ingredient_id]
    const qty = Number(row.qty)
    if (!ing || !(qty > 0) || !row.unit || ing.unit_cost == null) return null
    const from = Number(unitById[row.unit]?.factor)
    const to = Number(unitById[ing.unit]?.factor)
    if (!from || !to) return null
    return (qty * from) / to * Number(ing.unit_cost)
  }

  const plateCost = rows.reduce((sum, r) => sum + (rowCost(r) ?? 0), 0)
  const costKnown = rows.filter((r) => r.ingredient_id && Number(r.qty) > 0).every((r) => rowCost(r) !== null)

  function choose(id) {
    if (dirty && !window.confirm(t('You have unsaved changes to this recipe. Leave without saving?'))) return
    setMessage('')
    setError('')
    setSelectedId(id)
    setRows((linesByItem[id] || []).map((r) => ({ ingredient_id: r.ingredient_id, qty: String(Number(r.qty)), unit: r.unit })))
  }

  function update(index, changes) {
    setRows((list) => list.map((r, k) => (k === index ? { ...r, ...changes } : r)))
  }

  async function save() {
    setError('')
    setMessage('')
    if (!selectedId) return setError(t('Choose a menu item first.'))
    const toSave = rows.filter((r) => r.ingredient_id && Number(r.qty) > 0 && r.unit)
    if (rows.some((r) => r.ingredient_id && !(Number(r.qty) > 0))) return setError(t('Enter an amount above zero for every ingredient.'))
    const { error: delError } = await supabase.from('recipes').delete().eq('menu_item_id', selectedId)
    if (delError) return setError(delError.message)
    if (toSave.length) {
      const { error } = await supabase.from('recipes').insert(
        toSave.map((r) => ({ tenant_id: tenant.id, menu_item_id: selectedId, ingredient_id: r.ingredient_id, qty: Number(r.qty), unit: r.unit })),
      )
      if (error) return setError(error.message)
    }
    setMessage(toSave.length ? t('Recipe saved') : t('Recipe cleared'))
    await load()
  }

  async function clearRecipe() {
    const name = menuItems.find((m) => m.id === selectedId)?.name ?? ''
    const ok = await confirm({ title: t('Delete recipe?'), message: t('Delete the recipe for {name}? The dish will stop reducing stock.', { name }), confirmLabel: t('Delete recipe') })
    if (!ok) return
    const { error } = await supabase.from('recipes').delete().eq('menu_item_id', selectedId)
    if (error) return setError(error.message)
    setMessage(t('Deleted recipe for {name}', { name }))
    setRows([])
    await load()
  }

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return menuItems.filter((m) => !q || m.name.toLowerCase().includes(q))
  }, [menuItems, search])

  const withRecipe = menuItems.filter((m) => (linesByItem[m.id] || []).length > 0).length
  const selected = menuItems.find((m) => m.id === selectedId) || null

  if (!ready) return <PageSkeleton variant="form" />

  return (
    <section className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg flex flex-col gap-space-md">
      <header className="flex flex-col gap-1">
        <h3 className="font-headline-md text-headline-md text-on-surface">{t('Recipes')}</h3>
        <p className="font-body-md text-body-md text-on-surface-variant">
          {t('For each dish, enter how much of each ingredient one plate uses. Every bill then takes those amounts out of stock automatically.')}
        </p>
      </header>

      {message && <p className="text-sm text-success">{message}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-space-lg items-start">
        {/* Dish list */}
        <aside className="flex flex-col gap-space-sm bg-surface-container-low rounded-xl p-space-sm">
          <div className="relative">
            <Icon name="search" className="absolute left-space-sm top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Find a dish')}
              className="w-full bg-surface-container-lowest rounded-lg pl-9 pr-space-sm py-2 font-body-md text-body-md focus:outline-none"
            />
          </div>
          <p className="font-label-sm text-label-sm text-on-surface-variant px-1">
            {t('{n} of {total} dishes have a recipe', { n: withRecipe, total: menuItems.length })}
          </p>
          <div className="flex flex-col gap-1 max-h-[460px] overflow-y-auto pr-1">
            {shown.length === 0 && <p className="px-2 py-space-sm text-on-surface-variant text-sm">{t('No dishes found.')}</p>}
            {shown.map((m) => {
              const count = (linesByItem[m.id] || []).length
              const active = m.id === selectedId
              return (
                <button
                  key={m.id}
                  onClick={() => choose(m.id)}
                  className={`flex items-center justify-between gap-2 text-left px-space-sm py-2.5 rounded-lg transition-colors ${active ? 'bg-primary text-on-primary shadow-sm' : 'bg-surface-container-lowest hover:bg-surface-container-high text-on-surface'}`}
                >
                  <span className="font-label-lg text-label-lg truncate">{m.name}</span>
                  {count > 0 ? (
                    <span className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full ${active ? 'bg-on-primary/20' : 'bg-tertiary-fixed text-on-tertiary-fixed'}`}>
                      {count} {t('items')}
                    </span>
                  ) : (
                    <span className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full ${active ? 'bg-on-primary/20' : 'bg-error-container text-error'}`}>
                      {t('No recipe')}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </aside>

        {/* Editor */}
        <div className="min-w-0">
          {!selected ? (
            <div className="flex flex-col items-center justify-center text-center gap-space-sm py-space-xl px-space-md border-2 border-dashed border-outline-variant/50 rounded-xl">
              <Icon name="restaurant_menu" className="text-primary text-[40px]" />
              <p className="font-headline-sm text-headline-sm text-on-surface">{t('Pick a dish to set its recipe')}</p>
              <p className="font-body-sm text-body-sm text-on-surface-variant max-w-sm">
                {t('Dishes without a recipe do not reduce stock when they are billed.')}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-space-md">
              <div className="flex flex-wrap items-start justify-between gap-space-sm">
                <div className="min-w-0">
                  <h4 className="font-headline-md text-headline-md text-on-surface truncate">{selected.name}</h4>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">{t('Amounts are for one plate or one serving.')}</p>
                </div>
                <div className="text-right">
                  <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">{t('Food cost per plate')}</span>
                  <p className="font-numeric-pos-md text-numeric-pos-md text-on-surface">
                    {rows.length === 0 ? '—' : costKnown ? rupees(plateCost) : t('Add costs in Inventory')}
                  </p>
                </div>
              </div>

              {rows.length === 0 && (
                <div className="bg-surface-container-low rounded-lg p-space-md text-on-surface-variant text-sm">
                  {t('No ingredients yet. Add the first one below.')}
                </div>
              )}

              <div className="flex flex-col gap-space-sm">
                {rows.map((row, index) => {
                  const ing = ingById[row.ingredient_id]
                  const cost = rowCost(row)
                  return (
                    <div key={index} className="bg-surface-container-low rounded-xl p-space-sm md:p-space-md flex flex-col gap-space-xs">
                      <div className="flex items-center gap-space-sm">
                        <span className="font-label-sm text-label-sm text-on-surface-variant w-6 shrink-0 text-center">{index + 1}</span>
                        <select
                          disabled={!canEdit}
                          value={row.ingredient_id}
                          onChange={(e) => {
                            const next = ingById[e.target.value]
                            update(index, { ingredient_id: e.target.value, unit: next?.unit ?? '' })
                          }}
                          className={`${field} min-w-0 flex-1`}
                        >
                          <option value="">{t('Choose an ingredient')}</option>
                          {ingredients.map((i) => (
                            <option key={i.id} value={i.id}>{i.name}</option>
                          ))}
                        </select>
                        {canEdit && (
                          <button
                            onClick={() => setRows((list) => list.filter((_, k) => k !== index))}
                            aria-label={t('Remove')}
                            title={t('Remove')}
                            className="shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-error hover:bg-error-container"
                          >
                            <Icon name="close" className="text-[18px]" />
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-space-sm pl-7">
                        <span className="font-body-sm text-body-sm text-on-surface-variant">{t('Uses')}</span>
                        <input
                          disabled={!canEdit}
                          type="number"
                          min="0"
                          step="0.001"
                          placeholder="0"
                          value={row.qty}
                          onChange={(e) => update(index, { qty: e.target.value })}
                          className={`${field} w-28`}
                        />
                        <select
                          disabled={!canEdit || !row.ingredient_id}
                          value={row.unit}
                          onChange={(e) => update(index, { unit: e.target.value })}
                          className={`${field} w-36`}
                        >
                          {!row.ingredient_id && <option value="">{t('Unit')}</option>}
                          {row.ingredient_id && unitsFor(row.ingredient_id).map((u) => (
                            <option key={u.code} value={u.code}>{u.label}</option>
                          ))}
                        </select>
                        <span className="font-body-sm text-body-sm text-on-surface-variant">
                          {ing ? `${t('stock unit')}: ${unitById[ing.unit]?.label ?? ing.unit}` : ''}
                          {cost !== null ? ` · ${rupees(cost)} ${t('per plate')}` : ''}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>

              {canEdit && (
                <button
                  onClick={() => setRows((list) => [...list, { ingredient_id: '', qty: '', unit: '' }])}
                  className="self-start inline-flex items-center gap-1 px-space-md py-2 rounded-lg border border-dashed border-primary text-primary font-label-md text-label-md hover:bg-primary-fixed/40"
                >
                  <Icon name="add" className="text-[18px]" /> {t('Add ingredient')}
                </button>
              )}

              {canEdit && (
                <div className="sticky bottom-0 -mx-space-sm md:-mx-space-md bg-surface-container-lowest/95 backdrop-blur border-t border-surface-container px-space-sm md:px-space-md py-space-sm flex flex-wrap items-center justify-between gap-space-sm">
                  <span className={`font-label-md text-label-md ${dirty ? 'text-primary' : 'text-on-surface-variant'}`}>
                    {dirty ? t('Unsaved changes') : savedLines.length ? t('All changes saved') : t('No recipe saved yet')}
                  </span>
                  <div className="flex flex-wrap gap-space-sm">
                    {savedLines.length > 0 && (
                      <button
                        onClick={() => run('clear', clearRecipe)}
                        disabled={!!pending}
                        className="inline-flex items-center gap-1 px-space-md py-2 rounded-lg text-error font-label-md text-label-md hover:bg-error-container disabled:opacity-50"
                      >
                        {pending === 'clear' && <Spinner className="text-[16px]" />}
                        {t('Delete recipe')}
                      </button>
                    )}
                    {dirty && (
                      <button
                        onClick={() => setRows(savedLines.map((r) => ({ ingredient_id: r.ingredient_id, qty: String(Number(r.qty)), unit: r.unit })))}
                        className="px-space-md py-2 rounded-lg bg-surface-container text-on-surface font-label-md text-label-md hover:bg-surface-container-high"
                      >
                        {t('Undo changes')}
                      </button>
                    )}
                    <button
                      onClick={() => run('save', save)}
                      disabled={!!pending || !dirty}
                      className="inline-flex items-center gap-2 px-space-lg py-2 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container disabled:opacity-50"
                    >
                      {pending === 'save' && <Spinner />}
                      {t('Save recipe')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
