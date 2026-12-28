// How many dishes can still be made from the ingredients in stock.
// units: { [code]: factor }  e.g. { g: 1, kg: 1000 }
// Returns { [menuItemId]: number } and omits items with no recipe (they are always ready).
export function buildItemStock(recipes, ingredients, units) {
  const ingById = Object.fromEntries(ingredients.map((i) => [i.id, i]))
  const byItem = {}
  for (const r of recipes) (byItem[r.menu_item_id] ||= []).push(r)

  const result = {}
  for (const [itemId, rows] of Object.entries(byItem)) {
    let dishes = Infinity
    for (const r of rows) {
      const ing = ingById[r.ingredient_id]
      if (!ing) { dishes = 0; continue }
      const perDish = (Number(r.qty) * (units[r.unit] ?? 1)) / (units[ing.unit] ?? 1)
      const have = Math.max(0, Number(ing.current_qty))
      dishes = Math.min(dishes, perDish > 0 ? Math.floor(have / perDish) : Infinity)
    }
    result[itemId] = Number.isFinite(dishes) ? dishes : 0
  }
  return result
}
