import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { canManageMenu } from '../lib/permissions'

const MOVE_TYPES = [
  { value: 'purchase', label: 'Purchase (stock in)' },
  { value: 'wastage', label: 'Wastage (spoiled or lost)' },
  { value: 'adjustment', label: 'Adjustment (count correction)' },
]

const emptyIngredient = { name: '', unit: 'g', low_threshold: '0' }
const emptyMove = { movement_type: 'purchase', ingredient_id: '', qty: '', reason: '', supplier: '', unit_cost: '' }

export default function Inventory({ me }) {
  const editable = canManageMenu(me.role)
  const [units, setUnits] = useState([])
  const [ingredients, setIngredients] = useState([])
  const [menuItems, setMenuItems] = useState([])
  const [recipes, setRecipes] = useState([])
  const [newIngredient, setNewIngredient] = useState(emptyIngredient)
  const [move, setMove] = useState(emptyMove)
  const [recipeItem, setRecipeItem] = useState('')
  const [recipeRows, setRecipeRows] = useState([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const unitById = useMemo(() => Object.fromEntries(units.map((u) => [u.code, u])), [units])
  const ingredientById = useMemo(() => Object.fromEntries(ingredients.map((i) => [i.id, i])), [ingredients])

  function fail(err) {
    setError(err.message)
    setMessage('')
  }

  function ok(text) {
    setMessage(text)
    setError('')
  }

  // Units that can be used for an ingredient: same family only (e.g. g and kg, but not g and ml)
  function unitsFor(ingredientUnit) {
    const family = unitById[ingredientUnit]?.family
    return units.filter((u) => u.family === family)
  }

  async function load() {
    const [u, i, m, r] = await Promise.all([
      supabase.from('units').select('code, label, family').order('family').order('code'),
      supabase.from('ingredients').select('id, name, unit, current_qty, low_threshold, is_active').order('name'),
      supabase.from('menu_items').select('id, name').eq('is_active', true).order('name'),
      supabase.from('recipes').select('menu_item_id, ingredient_id, qty, unit'),
    ])
    const err = u.error || i.error || m.error || r.error
    if (err) return fail(err)
    setUnits(u.data)
    setIngredients(i.data)
    setMenuItems(m.data)
    setRecipes(r.data)
  }

  useEffect(() => {
    load()
  }, [])

  // Load the chosen menu item's recipe into the editor
  useEffect(() => {
    setRecipeRows(
      recipes
        .filter((r) => r.menu_item_id === recipeItem)
        .map((r) => ({ ingredient_id: r.ingredient_id, qty: String(r.qty), unit: r.unit })),
    )
  }, [recipeItem, recipes])

  async function addIngredient(e) {
    e.preventDefault()
    const { error } = await supabase.from('ingredients').insert({
      name: newIngredient.name.trim(),
      unit: newIngredient.unit,
      low_threshold: Number(newIngredient.low_threshold || 0),
    })
    if (error) return fail(error)
    setNewIngredient(emptyIngredient)
    ok('Ingredient added')
    load()
  }

  async function setThreshold(ing, value) {
    const { error } = await supabase.from('ingredients').update({ low_threshold: Number(value) }).eq('id', ing.id)
    if (error) return fail(error)
    load()
  }

  async function toggleIngredient(ing) {
    const { error } = await supabase.from('ingredients').update({ is_active: !ing.is_active }).eq('id', ing.id)
    if (error) return fail(error)
    load()
  }

  async function recordMovement(e) {
    e.preventDefault()
    const amount = Math.abs(Number(move.qty))
    if (!amount && move.movement_type !== 'adjustment') return fail(new Error('Enter a quantity.'))
    if (!move.ingredient_id) return fail(new Error('Choose an ingredient.'))
    const qty =
      move.movement_type === 'purchase' ? amount
      : move.movement_type === 'wastage' ? -amount
      : Number(move.qty) // adjustment: negative removes stock, positive adds
    if (!qty) return fail(new Error('Enter a non-zero adjustment.'))

    const { error } = await supabase.from('stock_movements').insert({
      ingredient_id: move.ingredient_id,
      movement_type: move.movement_type,
      qty,
      unit: ingredientById[move.ingredient_id]?.unit,
      unit_cost: move.unit_cost ? Number(move.unit_cost) : null,
      supplier: move.supplier.trim() || null,
      reason: move.reason.trim() || null,
    })
    if (error) return fail(error)
    setMove(emptyMove)
    ok('Stock updated')
    load()
  }

  function addRecipeRow() {
    setRecipeRows([...recipeRows, { ingredient_id: '', qty: '', unit: '' }])
  }

  function updateRecipeRow(index, changes) {
    setRecipeRows(recipeRows.map((row, k) => (k === index ? { ...row, ...changes } : row)))
  }

  async function saveRecipe() {
    if (!recipeItem) return fail(new Error('Choose a menu item.'))
    const rows = recipeRows.filter((r) => r.ingredient_id && Number(r.qty) > 0 && r.unit)
    const { error: deleteError } = await supabase.from('recipes').delete().eq('menu_item_id', recipeItem)
    if (deleteError) return fail(deleteError)
    if (rows.length) {
      const { error } = await supabase.from('recipes').insert(
        rows.map((r) => ({ menu_item_id: recipeItem, ingredient_id: r.ingredient_id, qty: Number(r.qty), unit: r.unit })),
      )
      if (error) return fail(error)
    }
    ok('Recipe saved')
    load()
  }

  return (
    <section className="flex flex-col gap-6">
      <h2 className="font-display text-xl font-bold text-brand-strong">Inventory</h2>
      {!editable && <p className="text-sm text-muted">You can view stock. Only Managers and above can change it.</p>}
      {message && <p className="text-sm text-success">{message}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {/* Stock list */}
      <div className="overflow-x-auto bg-white rounded-xl shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-brand-tint text-left">
            <tr>
              <th className="px-4 py-2">Ingredient</th>
              <th className="px-4 py-2">Current stock</th>
              <th className="px-4 py-2">Low at</th>
              <th className="px-4 py-2">Status</th>
              {editable && <th className="px-4 py-2">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {ingredients.map((i) => {
              const low = Number(i.current_qty) <= Number(i.low_threshold)
              return (
                <tr key={i.id} className={`border-t ${i.is_active ? '' : 'text-gray-400'}`}>
                  <td className="px-4 py-2">{i.name}</td>
                  <td className="px-4 py-2">{Number(i.current_qty)} {unitById[i.unit]?.label ?? i.unit}</td>
                  <td className="px-4 py-2">
                    {editable ? (
                      <input type="number" min="0" step="0.001" defaultValue={Number(i.low_threshold)}
                        onBlur={(e) => e.target.value !== String(Number(i.low_threshold)) && setThreshold(i, e.target.value)}
                        className="border rounded px-2 py-0.5 w-24" />
                    ) : Number(i.low_threshold)}
                  </td>
                  <td className="px-4 py-2">
                    {!i.is_active ? 'Inactive' : low ? <span className="text-red-600 font-semibold">Low</span> : 'OK'}
                  </td>
                  {editable && (
                    <td className="px-4 py-2">
                      <button onClick={() => toggleIngredient(i)} className="border rounded px-2 py-0.5">
                        {i.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  )}
                </tr>
              )
            })}
            {ingredients.length === 0 && (
              <tr><td className="px-4 py-3 text-gray-500" colSpan={5}>No ingredients yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {editable && (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Add ingredient */}
          <form onSubmit={addIngredient} className="bg-white rounded-xl shadow-sm p-4 flex flex-col gap-3">
            <h3 className="font-semibold">Add ingredient</h3>
            <input required placeholder="Name, e.g. Paneer" value={newIngredient.name}
              onChange={(e) => setNewIngredient({ ...newIngredient, name: e.target.value })}
              className="border rounded px-3 py-1" />
            <select value={newIngredient.unit} onChange={(e) => setNewIngredient({ ...newIngredient, unit: e.target.value })}
              className="border rounded px-2 py-1">
              {units.map((u) => <option key={u.code} value={u.code}>{u.label}</option>)}
            </select>
            <label className="text-sm">Low stock alert at
              <input type="number" min="0" step="0.001" value={newIngredient.low_threshold}
                onChange={(e) => setNewIngredient({ ...newIngredient, low_threshold: e.target.value })}
                className="border rounded px-3 py-1 ml-2 w-28" />
            </label>
            <button className="bg-brand text-white rounded px-4 py-1 self-start">Add ingredient</button>
          </form>

          {/* Record stock */}
          <form onSubmit={recordMovement} className="bg-white rounded-xl shadow-sm p-4 flex flex-col gap-3">
            <h3 className="font-semibold">Record stock</h3>
            <select value={move.movement_type} onChange={(e) => setMove({ ...move, movement_type: e.target.value })}
              className="border rounded px-2 py-1">
              {MOVE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <select required value={move.ingredient_id} onChange={(e) => setMove({ ...move, ingredient_id: e.target.value })}
              className="border rounded px-2 py-1">
              <option value="">Choose ingredient</option>
              {ingredients.filter((i) => i.is_active).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
            <input type="number" step="0.001" placeholder={move.movement_type === 'adjustment' ? 'Change (use minus to remove)' : 'Quantity'}
              value={move.qty} onChange={(e) => setMove({ ...move, qty: e.target.value })}
              className="border rounded px-3 py-1" />
            {move.movement_type === 'purchase' && (
              <div className="grid grid-cols-2 gap-2">
                <input placeholder="Supplier" value={move.supplier} onChange={(e) => setMove({ ...move, supplier: e.target.value })}
                  className="border rounded px-3 py-1" />
                <input type="number" min="0" step="0.01" placeholder="Cost per unit (₹)" value={move.unit_cost}
                  onChange={(e) => setMove({ ...move, unit_cost: e.target.value })} className="border rounded px-3 py-1" />
              </div>
            )}
            {move.movement_type !== 'purchase' && (
              <input required placeholder="Reason (required)" value={move.reason}
                onChange={(e) => setMove({ ...move, reason: e.target.value })} className="border rounded px-3 py-1" />
            )}
            <button className="bg-brand text-white rounded px-4 py-1 self-start">Save</button>
          </form>
        </div>
      )}

      {/* Recipes */}
      <div className="bg-white rounded-xl shadow-sm p-4 flex flex-col gap-3">
        <h3 className="font-semibold">Recipes (what each dish uses)</h3>
        <select value={recipeItem} onChange={(e) => setRecipeItem(e.target.value)} className="border rounded px-2 py-1 self-start">
          <option value="">Choose a menu item</option>
          {menuItems.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>

        {recipeItem && (
          <>
            {recipeRows.map((row, index) => {
              const ing = ingredientById[row.ingredient_id]
              return (
                <div key={index} className="flex flex-wrap gap-2 items-center">
                  <select value={row.ingredient_id} disabled={!editable}
                    onChange={(e) => {
                      const picked = ingredientById[e.target.value]
                      updateRecipeRow(index, { ingredient_id: e.target.value, unit: picked?.unit ?? '' })
                    }}
                    className="border rounded px-2 py-1">
                    <option value="">Ingredient</option>
                    {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                  </select>
                  <input type="number" min="0" step="0.001" placeholder="Qty" value={row.qty} disabled={!editable}
                    onChange={(e) => updateRecipeRow(index, { qty: e.target.value })} className="border rounded px-2 py-1 w-28" />
                  <select value={row.unit} disabled={!editable || !ing}
                    onChange={(e) => updateRecipeRow(index, { unit: e.target.value })} className="border rounded px-2 py-1">
                    {ing && unitsFor(ing.unit).map((u) => <option key={u.code} value={u.code}>{u.label}</option>)}
                  </select>
                  {editable && (
                    <button onClick={() => setRecipeRows(recipeRows.filter((_, k) => k !== index))}
                      className="border rounded px-2 py-0.5">Remove</button>
                  )}
                </div>
              )
            })}
            {editable && (
              <div className="flex gap-2">
                <button onClick={addRecipeRow} className="border rounded px-3 py-1">Add ingredient</button>
                <button onClick={saveRecipe} className="bg-brand text-white rounded px-4 py-1">Save recipe</button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
