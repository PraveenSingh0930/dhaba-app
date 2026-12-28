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

// Shop colours drive the app's primary colour through CSS variables
export function applyTheme(color) {
  if (!color) return
  const style = document.documentElement.style
  style.setProperty('--color-primary', color)
  style.setProperty('--color-brand', color)
}

export function resetTheme() {
  const style = document.documentElement.style
  style.removeProperty('--color-primary')
  style.removeProperty('--color-brand')
}
