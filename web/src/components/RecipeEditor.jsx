import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from './Icon'
import Spinner from './Spinner'
import { usePending } from '../lib/usePending'
import { canManageMenu } from '../lib/permissions'
import { PageSkeleton } from './Skeleton'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'

// Links each menu item to the ingredients it uses. Billing uses these to reduce stock.
export default function RecipeEditor({ me, tenant }) {
  const canEdit = canManageMenu(me.role)
  const [menuItems, setMenuItems] = useState([])
  const [ingredients, setIngredients] = useState([])
  const [units, setUnits] = useState([])
  const [recipes, setRecipes] = useState([])
  const [itemId, setItemId] = useState('')
  const [rows, setRows] = useState([])
  const [message, setMessage] = useState('')
  const [, setError] = useToastError()
  const [pending, run] = usePending()

  const [ready, setReady] = useState(false)

  async function load() {
    const [m, i, u, r] = await Promise.all([
      supabase.from('menu_items').select('id, name').eq('tenant_id', tenant.id).order('name'),
      supabase.from('ingredients').select('id, name, unit').eq('tenant_id', tenant.id).eq('is_active', true).order('name'),
      supabase.from('units').select('code, label, family').order('family').order('code'),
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

  // Show the saved recipe when a menu item is chosen
  useEffect(() => {
    setRows(
      recipes
        .filter((r) => r.menu_item_id === itemId)
        .map((r) => ({ ingredient_id: r.ingredient_id, qty: String(Number(r.qty)), unit: r.unit })),
    )
  }, [itemId, recipes])

  const ingById = useMemo(() => Object.fromEntries(ingredients.map((i) => [i.id, i])), [ingredients])
  const unitById = useMemo(() => Object.fromEntries(units.map((u) => [u.code, u])), [units])

  // Only units from the same family can be used (grams for paneer, not millilitres)
  function unitsFor(ingredientId) {
    const ing = ingById[ingredientId]
    if (!ing) return []
    const family = unitById[ing.unit]?.family
    return units.filter((u) => u.family === family)
  }

  async function save() {
    setError('')
    setMessage('')
    if (!itemId) return setError(t("Choose a menu item first."))
    const clean = rows.filter((r) => r.ingredient_id && Number(r.qty) > 0 && r.unit)
    const { error: delError } = await supabase.from('recipes').delete().eq('menu_item_id', itemId)
    if (delError) return setError(delError.message)
    if (clean.length) {
      const { error } = await supabase.from('recipes').insert(
        clean.map((r) => ({ tenant_id: tenant.id, menu_item_id: itemId, ingredient_id: r.ingredient_id, qty: Number(r.qty), unit: r.unit })),
      )
      if (error) return setError(error.message)
    }
    setMessage(clean.length ? t("Recipe saved") : t("Recipe cleared"))
    load()
  }

  async function deleteRecipe(menuItemId, name) {
    if (!window.confirm(t("Delete the recipe for {name}? The dish will stop reducing stock.", { name }))) return
    const { error } = await supabase.from('recipes').delete().eq('menu_item_id', menuItemId)
    if (error) return setError(error.message)
    if (itemId === menuItemId) setItemId('')
    setMessage(t("Deleted recipe for {name}", { name }))
    setError('')
    load()
  }

  // Every dish that has a saved recipe, with its ingredients, for review
  const savedRecipes = useMemo(
    () =>
      menuItems
        .map((m) => ({
          id: m.id,
          name: m.name,
          lines: recipes.filter((r) => r.menu_item_id === m.id),
        }))
        .filter((r) => r.lines.length > 0),
    [menuItems, recipes],
  )

  const update = (index, changes) => setRows(rows.map((r, k) => (k === index ? { ...r, ...changes } : r)))

  if (!ready) return <PageSkeleton variant="form" />

  return (
    <div className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg flex flex-col gap-space-md">
      <div>
        <h3 className="font-headline-sm text-headline-sm text-on-surface">{t("Recipes")}</h3>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          Set what each dish uses. When a bill is saved, this amount is taken out of stock.
        </p>
      </div>
      {savedRecipes.length > 0 && (
        <div className="flex flex-col gap-space-sm">
          <h4 className="font-label-lg text-label-lg text-on-surface-variant">Saved recipes ({savedRecipes.length})</h4>
          {savedRecipes.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-space-sm bg-surface-container-low rounded-lg px-space-md py-space-sm">
              <div className="flex flex-col min-w-0">
                <span className="font-headline-sm text-headline-sm text-on-surface">{r.name}</span>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  {r.lines.map((l) => `${Number(l.qty)} ${l.unit} ${ingById[l.ingredient_id]?.name ?? t("removed ingredient")}`).join(' · ')}
                </span>
              </div>
              {canEdit && (
                <div className="flex gap-space-sm">
                  <button onClick={() => setItemId(r.id)}
                    className="px-space-md py-1.5 rounded-lg bg-surface-container text-on-surface font-label-sm text-label-sm hover:bg-surface-container-high">
                    {t("Edit")}
                  </button>
                  <button onClick={() => run(`del-${r.id}`, () => deleteRecipe(r.id, r.name))} disabled={!!pending}
                    className="inline-flex items-center gap-1 px-space-md py-1.5 rounded-lg text-error font-label-sm text-label-sm hover:bg-error-container disabled:opacity-50">
                    {pending === `del-${r.id}` && <Spinner className="text-[16px]" />}
                    Delete recipe
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {message && <p className="text-sm text-success">{message}</p>}

      <select value={itemId} onChange={(e) => setItemId(e.target.value)}
        className="bg-surface-container-low rounded-lg px-space-md py-space-sm font-body-md text-body-md self-start w-full sm:w-64 max-w-full">
        <option value="">{t("Choose a menu item")}</option>
        {menuItems.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>

      {itemId && (
        <>
          {rows.length === 0 && <p className="text-sm text-on-surface-variant">{t("No ingredients yet for this dish. Dishes without a recipe don't use stock.")}</p>}
          {rows.map((row, index) => (
            <div key={index} className="flex flex-wrap items-center gap-space-sm">
              <select disabled={!canEdit} value={row.ingredient_id}
                onChange={(e) => update(index, { ingredient_id: e.target.value, unit: ingById[e.target.value]?.unit ?? '' })}
                className="bg-surface-container-low rounded-lg px-space-sm py-space-xs font-body-md text-body-md w-full sm:w-48">
                <option value="">{t("Ingredient")}</option>
                {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
              <input disabled={!canEdit} type="number" min="0" step="0.001" placeholder={t("Amount")} value={row.qty}
                onChange={(e) => update(index, { qty: e.target.value })}
                className="bg-surface-container-low rounded-lg px-space-sm py-space-xs w-28 font-body-md text-body-md" />
              <select disabled={!canEdit || !row.ingredient_id} value={row.unit}
                onChange={(e) => update(index, { unit: e.target.value })}
                className="bg-surface-container-low rounded-lg px-space-sm py-space-xs font-body-md text-body-md">
                {row.ingredient_id && unitsFor(row.ingredient_id).map((u) => <option key={u.code} value={u.code}>{u.label}</option>)}
              </select>
              {canEdit && (
                <button onClick={() => setRows(rows.filter((_, k) => k !== index))}
                  className="text-error hover:bg-error-container rounded-lg p-1" title={t("Remove")}>
                  <Icon name="close" className="text-[18px]" />
                </button>
              )}
            </div>
          ))}
          {canEdit && (
            <div className="flex gap-space-sm">
              <button onClick={() => setRows([...rows, { ingredient_id: '', qty: '', unit: '' }])}
                className="px-space-md py-2 rounded-lg bg-surface-container text-on-surface font-label-md text-label-md hover:bg-surface-container-high">
                + Add ingredient
              </button>
              <button onClick={() => run('save', save)} disabled={!!pending}
                className="inline-flex items-center gap-2 px-space-md py-2 rounded-lg bg-primary text-on-primary font-label-md text-label-md hover:bg-primary-container disabled:opacity-60">
                {pending === 'save' && <Spinner />}
                Save recipe
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
