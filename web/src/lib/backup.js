import { supabase } from './supabase'

// Tables that belong to one shop, with the columns used to page through them in a fixed order.
// Telegram chat links are left out on purpose: they are connection details, not shop data.
const TABLES = [
  ['categories', ['id']],
  ['menu_items', ['id']],
  ['recipes', ['menu_item_id', 'ingredient_id']],
  ['ingredients', ['id']],
  ['stock_movements', ['id']],
  ['orders', ['id']],
  ['order_items', ['id']],
  ['customers', ['id']],
  ['credit_ledger', ['id']],
  ['cash_closings', ['id']],
  ['profiles', ['id']],
]

// Reads every row of one shop's table, 1000 at a time (the API returns at most 1000 per call)
async function fetchAll(table, orderBy, tenantId) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    let query = supabase.from(table).select('*').eq('tenant_id', tenantId)
    for (const col of orderBy) query = query.order(col)
    const { data, error } = await query.range(from, from + 999)
    if (error) throw new Error(`${table}: ${error.message}`)
    rows.push(...data)
    if (data.length < 1000) break
  }
  return rows
}

// Downloads one shop's data as a JSON file. Returns how many rows were saved per table.
export async function exportShopBackup(shop) {
  const { data: tenant, error } = await supabase.from('tenants').select('*').eq('id', shop.id).single()
  if (error) throw new Error(error.message)

  const backup = { exported_at: new Date().toISOString(), shop: tenant, tables: {} }
  const counts = {}
  for (const [table, orderBy] of TABLES) {
    backup.tables[table] = await fetchAll(table, orderBy, shop.id)
    counts[table] = backup.tables[table].length
  }

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${shop.slug}-backup-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
  return counts
}
