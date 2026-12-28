import { supabase } from './supabase'

// Public branding for the login screen. Returns only display fields.
export async function fetchBranding(slug) {
  const { data, error } = await supabase.rpc('get_tenant_branding', { p_slug: slug })
  if (error) throw error
  const row = data?.[0]
  if (!row) return null
  return {
    slug: row.tenant_slug,
    name: row.tenant_name,
    tagline: row.tenant_tagline,
    logo_url: row.tenant_logo_url,
    primary_color: row.tenant_primary_color,
    is_active: row.tenant_is_active,
  }
}

// Shop colours drive the app's primary colour through CSS variables.
// Every shade used by buttons, active tabs and the header is derived from the one brand colour.
const THEME_VARS = [
  '--color-primary', '--color-primary-container', '--color-primary-fixed', '--color-primary-fixed-dim',
  '--color-on-primary', '--color-on-primary-container', '--color-surface-tint',
  '--color-brand', '--color-brand-strong', '--color-brand-soft', '--color-brand-tint', '--color-brand-accent',
]

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const mix = (hex, target, weight) => {
  const a = toRgb(hex)
  const b = toRgb(target)
  return toHex(a.map((v, i) => v + (b[i] - v) * weight))
}
const isDark = (hex) => {
  const [r, g, b] = toRgb(hex)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.6
}
const readable = (hex) => (isDark(hex) ? '#ffffff' : '#1f1400')

export function applyTheme(color) {
  if (!color || !/^#[0-9a-fA-F]{6}$/.test(color)) return
  const container = mix(color, '#000000', 0.2)
  const values = {
    '--color-primary': color,
    '--color-primary-container': container,
    '--color-primary-fixed': mix(color, '#ffffff', 0.8),
    '--color-primary-fixed-dim': mix(color, '#ffffff', 0.55),
    '--color-on-primary': readable(color),
    '--color-on-primary-container': readable(container),
    '--color-surface-tint': color,
    '--color-brand': color,
    '--color-brand-strong': mix(color, '#000000', 0.35),
    '--color-brand-soft': mix(color, '#ffffff', 0.8),
    '--color-brand-tint': mix(color, '#ffffff', 0.93),
    '--color-brand-accent': color,
  }
  const style = document.documentElement.style
  Object.entries(values).forEach(([name, value]) => style.setProperty(name, value))
}

export function resetTheme() {
  const style = document.documentElement.style
  THEME_VARS.forEach((name) => style.removeProperty(name))
}

// Browser tab icon: the shop's logo, or the DhabaPOS icon when the shop has none
export function setTabIcon(href = '/favicon.svg') {
  let link = document.querySelector("link[rel~='icon']")
  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.appendChild(link)
  }
  if (href.endsWith('.svg')) link.type = 'image/svg+xml'
  else link.removeAttribute('type') // png, jpg or webp: let the browser detect it
  link.href = href
}
