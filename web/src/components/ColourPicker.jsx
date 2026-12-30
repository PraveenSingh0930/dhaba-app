import Icon from './Icon'
import { t } from '../lib/i18n'

export const LIGHT_PRESETS = ['#8d4b00', '#b3261e', '#1d6f42', '#0b57d0', '#6750a4', '#c2410c', '#0f766e', '#be185d', '#334155']
export const DARK_PRESETS = ['#ffb77d', '#ffb4ab', '#85f8c4', '#a8c8ff', '#d0bcff', '#ffd599', '#7fd6cc', '#f8a8c8', '#cbd5e1']

// Black or white, whichever reads better on the swatch colour
function inkFor(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.55 ? '#1f1400' : '#ffffff'
}

// Lighter version of a colour, used as the automatic dark-mode colour
export function lighten(hex, weight = 0.3) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return '#' + rgb.map((v) => Math.round(v + (255 - v) * weight).toString(16).padStart(2, '0')).join('')
}

// One brand colour: picker, presets and, for dark mode, an option to go back to automatic
export default function ColourPicker({ label, value, fallback, presets, onChange, allowAuto = false }) {
  const shown = value || fallback
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label-md text-label-md text-on-surface-variant">{label}</span>
        {allowAuto && value && (
          <button type="button" onClick={() => onChange('')} className="font-label-sm text-label-sm text-primary hover:underline">
            {t('Use automatic')}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="color"
          value={shown}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className="h-10 w-14 rounded-lg bg-surface-container-low p-1"
        />
        <span className="font-body-md text-body-md text-on-surface">
          {shown}
          {allowAuto && !value ? ` · ${t('automatic')}` : ''}
        </span>
        {presets.map((c) => (
          <button
            key={c}
            type="button"
            title={c}
            aria-label={t('Use colour {c}', { c })}
            onClick={() => onChange(c)}
            aria-pressed={shown === c}
            style={{ backgroundColor: c }}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition-transform ${
              shown === c
                ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-surface-container-lowest'
                : 'ring-1 ring-black/15 dark:ring-white/25'
            }`}
          >
            {shown === c && (
              <span style={{ color: inkFor(c) }} className="flex">
                <Icon name="check" className="text-[16px]" />
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}
