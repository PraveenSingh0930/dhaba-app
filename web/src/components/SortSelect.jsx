import Icon from './Icon'
import { t } from '../lib/i18n'

// Dropdown for choosing how a list is ordered. options: [{ id, label }]
// The pill is the only border and focus ring. The select inside is stripped of the page-wide
// select styling (border, glow) and keeps its built-in arrow.
export default function SortSelect({ value, onChange, options }) {
  return (
    <label className="inline-flex max-w-full items-center gap-2 rounded-full border border-outline-variant/40 bg-surface-container-lowest py-1.5 pl-3.5 text-primary transition-colors hover:bg-surface-container-low focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25">
      <Icon name="swap_vert" className="shrink-0 text-[18px]" />
      <span className="sr-only">{t('Sort')}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 cursor-pointer border-0 bg-transparent font-label-md text-label-md text-on-surface shadow-none focus:shadow-none focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>{t(o.label)}</option>
        ))}
      </select>
    </label>
  )
}
