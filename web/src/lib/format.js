// Shared helpers for money, dates and CSV export
import { dateLocale } from './i18n'

const pad = (n) => String(n).padStart(2, '0')

export const rupees = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const dateTime = (value) =>
  new Date(value).toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' })

// Local calendar date as yyyy-mm-dd, daysAgo days before today
export function localDate(daysAgo = 0) {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Start of a local day as an ISO timestamp, for database filters
export function startOfLocalDay(dateString) {
  return new Date(`${dateString}T00:00:00`).toISOString()
}

export function endOfLocalDay(dateString) {
  return new Date(`${dateString}T23:59:59.999`).toISOString()
}

export function downloadCsv(filename, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const text = rows.map((r) => r.map(esc).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// Whole rupees print without decimals, as in the design (₹260, not ₹260.00)
export const rupeesShort = (n) =>
  Number.isInteger(Number(n)) ? '₹' + Number(n).toLocaleString('en-IN') : rupees(n)

export const qty = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 })
