// Typo-tolerant search used by every search box in the app.
// Exact text always matches first (score 0); close spellings also match (score 1 and up).

// Typing mistakes that turn a into b: a missing, extra or wrong letter, or two neighbouring letters swapped (each counts as one)
export function editDistance(a, b) {
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev2 = null
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1)
    }
    prev2 = prev
    prev = cur
  }
  return prev[b.length]
}

// Lower score = better match. 0 = exact text, 1+ = close spelling, null = no match.
// Short words allow fewer typos than long ones, so "pnr" does not match everything.
export function fuzzyScore(text, query) {
  const q = String(query).trim().toLowerCase()
  if (!q) return 0
  const t = String(text ?? '').toLowerCase()
  if (t.includes(q)) return 0
  // Numbers (bill and phone numbers) must match exactly, so a typo cannot land on a different number
  if (/^\d+$/.test(q)) return null
  // Spaces and punctuation are ignored, so "softdrink" finds "Soft drink bottle" and "tor dal" finds "Toor dal"
  const squash = (x) => x.replace(/[\s()\-.,/&]+/g, '')
  const base = squash(q) || q
  const whole = squash(t)
  if (whole.includes(base)) return 0
  const allowed = base.length <= 5 ? 1 : base.length <= 8 ? 2 : 3
  const words = [...t.split(/[\s()\-.,/&]+/).filter(Boolean), whole]
  let best = Infinity
  for (const word of words) {
    for (let len = Math.max(1, base.length - 1); len <= base.length + 1; len++) {
      best = Math.min(best, editDistance(base, word.slice(0, len)))
    }
  }
  return best <= allowed ? best : null
}

// Best score across several fields (name, phone, ...), or null if none match
export function matchScore(fields, query) {
  let best = null
  for (const f of fields) {
    const s = fuzzyScore(f, query)
    if (s !== null && (best === null || s < best)) best = s
  }
  return best
}

// True when the query is empty or matches one of the fields
export function matchesSearch(fields, query) {
  return !String(query).trim() || matchScore(fields, query) !== null
}

// Keeps matching items, closest first; items with equal scores keep their current order
export function rankMatches(list, query, getFields) {
  if (!String(query).trim()) return list
  return list
    .map((item, index) => ({ item, index, score: matchScore(getFields(item), query) }))
    .filter((x) => x.score !== null)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map((x) => x.item)
}
