import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { canManageMenu } from '../lib/permissions'

const emptyItem = { id: null, category_id: '', name: '', price: '', tax_percent: '0', unit: 'plate', is_active: true }

export default function Menu({ me }) {
  const editable = canManageMenu(me.role)
  const [categories, setCategories] = useState([])
  const [items, setItems] = useState([])
  const [filter, setFilter] = useState('all')
  const [form, setForm] = useState(emptyItem)
  const [newCategory, setNewCategory] = useState('')
  const [csv, setCsv] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function load() {
    const [cats, its] = await Promise.all([
      supabase.from('categories').select('id, name, sort_order, is_active').order('sort_order').order('name'),
      supabase.from('menu_items').select('id, category_id, name, price, tax_percent, unit, is_active').order('name'),
    ])
    if (cats.error || its.error) return fail(cats.error || its.error)
    setCategories(cats.data)
    setItems(its.data)
  }

  useEffect(() => {
    load()
  }, [])

  const categoryName = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c.name])), [categories])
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
    const { error } = await supabase.from('categories').insert({ name, sort_order: categories.length + 1 })
    if (error) return fail(error)
    setNewCategory('')
    flash('Category added')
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
    setForm(emptyItem)
    flash('Item saved')
    load()
  }

  function editItem(i) {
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

    if (rows.length === 0) return fail(new Error('Paste at least one line.'))
    const bad = rows.find((r) => r.length < 3 || !r[0] || !r[1] || Number.isNaN(Number(r[2])))
    if (bad) return fail(new Error(`Check this line: ${bad.join(', ')}`))

    const idByName = Object.fromEntries(categories.map((c) => [c.name.toLowerCase(), c.id]))
    const newNames = [...new Set(rows.map((r) => r[0]).filter((n) => !idByName[n.toLowerCase()]))]
    if (newNames.length) {
      const { data, error } = await supabase
        .from('categories')
        .insert(newNames.map((name, k) => ({ name, sort_order: categories.length + k + 1 })))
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
    flash(`Imported ${unique.size} items`)
    load()
  }

  return (
    <section className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold text-brand-strong">Menu</h2>
      {!editable && <p className="text-sm text-gray-600">You can view the menu. Only Managers and above can change it.</p>}
      {message && <p className="text-sm text-green-700">{message}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="grid gap-6 md:grid-cols-2">
        <div className="bg-white rounded-xl shadow-sm p-4 flex flex-col gap-3">
          <h3 className="font-semibold">Categories</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center justify-between">
                <span className={c.is_active ? '' : 'text-gray-400 line-through'}>{c.name}</span>
                {editable && (
                  <button onClick={() => toggleCategory(c)} className="border rounded px-2 py-0.5">
                    {c.is_active ? 'Hide' : 'Show'}
                  </button>
                )}
              </li>
            ))}
            {categories.length === 0 && <li className="text-gray-500">No categories yet.</li>}
          </ul>
          {editable && (
            <form onSubmit={addCategory} className="flex gap-2">
              <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="New category"
                className="border rounded px-3 py-1 flex-1" />
              <button className="bg-brand text-white rounded px-3 py-1">Add</button>
            </form>
          )}
        </div>

        {editable && (
          <div className="bg-white rounded-xl shadow-sm p-4 flex flex-col gap-3">
            <h3 className="font-semibold">Import many items</h3>
            <p className="text-xs text-gray-600">One item per line: category,item,price,tax percent,unit. Example: Cold drinks,Thums Up 300 ml,40,5,bottle</p>
            <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={6}
              className="border rounded px-3 py-2 text-sm font-mono" />
            <button onClick={importCsv} className="bg-brand text-white rounded px-3 py-1 self-start">Import</button>
          </div>
        )}
      </div>

      {editable && (
        <form onSubmit={saveItem} className="bg-white rounded-xl shadow-sm p-4 grid gap-3 md:grid-cols-6 items-end">
          <label className="flex flex-col text-sm md:col-span-2">Item name
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="border rounded px-3 py-1" />
          </label>
          <label className="flex flex-col text-sm">Category
            <select required value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              className="border rounded px-2 py-1">
              <option value="">Choose</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col text-sm">Price (₹)
            <input required type="number" min="0" step="0.01" value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })} className="border rounded px-3 py-1" />
          </label>
          <label className="flex flex-col text-sm">Tax %
            <input type="number" min="0" max="100" step="0.01" value={form.tax_percent}
              onChange={(e) => setForm({ ...form, tax_percent: e.target.value })} className="border rounded px-3 py-1" />
          </label>
          <label className="flex flex-col text-sm">Unit
            <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}
              className="border rounded px-3 py-1" />
          </label>
          <div className="flex gap-2 md:col-span-6">
            <button className="bg-brand text-white rounded px-4 py-1">{form.id ? 'Update item' : 'Add item'}</button>
            {form.id && <button type="button" onClick={() => setForm(emptyItem)} className="border rounded px-4 py-1">Cancel</button>}
          </div>
        </form>
      )}

      <div className="flex flex-col gap-2">
        <label className="text-sm">Show category
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="border rounded px-2 py-1 ml-2">
            <option value="all">All</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="overflow-x-auto bg-white rounded-xl shadow-sm">
          <table className="min-w-full text-sm">
            <thead className="bg-brand-tint text-left">
              <tr>
                <th className="px-4 py-2">Item</th>
                <th className="px-4 py-2">Category</th>
                <th className="px-4 py-2">Price</th>
                <th className="px-4 py-2">Tax %</th>
                <th className="px-4 py-2">Unit</th>
                <th className="px-4 py-2">Status</th>
                {editable && <th className="px-4 py-2">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((i) => (
                <tr key={i.id} className="border-t">
                  <td className="px-4 py-2">{i.name}</td>
                  <td className="px-4 py-2">{categoryName[i.category_id]}</td>
                  <td className="px-4 py-2">₹{Number(i.price).toFixed(2)}</td>
                  <td className="px-4 py-2">{Number(i.tax_percent)}%</td>
                  <td className="px-4 py-2">{i.unit}</td>
                  <td className="px-4 py-2">{i.is_active ? 'Active' : 'Hidden'}</td>
                  {editable && (
                    <td className="px-4 py-2 flex gap-2">
                      <button onClick={() => editItem(i)} className="border rounded px-2 py-0.5">Edit</button>
                      <button onClick={() => toggleItem(i)} className="border rounded px-2 py-0.5">
                        {i.is_active ? 'Hide' : 'Show'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {visibleItems.length === 0 && (
                <tr><td className="px-4 py-3 text-gray-500" colSpan={7}>No items yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
