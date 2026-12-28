import { useState } from 'react'
import { supabase } from '../lib/supabase'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import SmartImage from '../components/SmartImage'
import { useToastError } from '../lib/toast'
import { t } from '../lib/i18n'
import { MyTelegramAlerts, ShopTelegramChats } from '../components/TelegramSettings'

const field = 'bg-surface-container-low rounded-lg px-space-md py-space-sm font-body-md text-body-md text-on-surface focus:outline-none w-full'
const label = 'flex flex-col gap-1 font-label-md text-label-md text-on-surface-variant'

// Shop Admins set their shop's name, logo, colours and receipt details
export default function Settings({ tenant, onSaved }) {
  const [form, setForm] = useState({
    name: tenant.name ?? '',
    tagline: tenant.tagline ?? '',
    address: tenant.address ?? '',
    gstin: tenant.gstin ?? '',
    primary_color: tenant.primary_color ?? '#8d4b00',
    logo_url: tenant.logo_url ?? '',
  })
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState('')
  const [, setError] = useToastError()

  async function uploadLogo(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return setError(t("Use a PNG, JPG or WebP image."))
    if (file.size > 300 * 1024) return setError(t("The logo must be under 300 KB."))
    setBusy(true)
    setError('')
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${tenant.id}/logo-${Date.now()}.${ext}`
    setUploading(true)
    const { error: upError } = await supabase.storage.from('logos').upload(path, file, { contentType: file.type, upsert: false })
    setUploading(false)
    setBusy(false)
    if (upError) return setError(upError.message)
    const { data } = supabase.storage.from('logos').getPublicUrl(path)
    setForm((f) => ({ ...f, logo_url: data.publicUrl }))
    setMessage(t("Logo uploaded. Click Save to apply it."))
  }

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    const { error: saveError } = await supabase.rpc('update_tenant_branding', {
      p_tenant: tenant.id,
      p_name: form.name,
      p_tagline: form.tagline,
      p_logo_url: form.logo_url,
      p_primary_color: form.primary_color,
      p_address: form.address,
      p_gstin: form.gstin,
    })
    setBusy(false)
    if (saveError) return setError(saveError.message)
    onSaved({
      ...tenant,
      name: form.name.trim(),
      tagline: form.tagline.trim(),
      logo_url: form.logo_url || null,
      primary_color: form.primary_color,
      address: form.address.trim(),
      gstin: form.gstin.trim(),
    })
    setMessage(t("Saved. The new details now show across the app."))
  }

  return (
    <div className="flex flex-col gap-space-lg max-w-3xl">
    <section className="flex flex-col gap-space-lg">
      <div>
        <h2 className="font-headline-lg text-headline-lg text-on-surface">{t("Shop settings")}</h2>
        <p className="font-body-md text-body-md text-on-surface-variant">Name, logo, colours and receipt details for /{tenant.slug}.</p>
      </div>
      {message && <p className="text-sm text-success">{message}</p>}

      <form onSubmit={save} className="bg-surface-container-lowest rounded-xl shadow-sm p-space-lg grid gap-space-md sm:grid-cols-2">
        <label className={`${label} sm:col-span-2`}>
          {t("Shop name")}
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          {t("Tagline")}
          <input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className={field} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Address (printed on receipts)
          <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={field} />
        </label>
        <label className={label}>
          GSTIN (leave blank to hide)
          <input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} className={field} />
        </label>
        <label className={label}>
          {t("Brand colour")}
          <input type="color" value={form.primary_color} onChange={(e) => setForm({ ...form, primary_color: e.target.value })}
            className="h-11 w-full rounded-lg bg-surface-container-low p-1" />
        </label>

        <div className="sm:col-span-2 flex items-center gap-space-md">
          {form.logo_url ? (
            <SmartImage src={form.logo_url} alt={t("Shop logo")} className="h-16 w-16 bg-surface-container" />
          ) : (
            <div className="h-16 w-16 rounded-xl bg-surface-container flex items-center justify-center text-on-surface-variant">
              <Icon name="image" />
            </div>
          )}
          <div className="flex flex-col gap-1">
            <label className={`inline-flex items-center gap-2 px-space-md py-2 rounded-lg bg-surface-container text-on-surface font-label-lg text-label-lg cursor-pointer hover:bg-surface-container-high ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
              {uploading ? <Spinner /> : <Icon name="upload" className="text-[18px]" />}
              Upload logo
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadLogo} className="hidden" />
            </label>
            <span className="font-body-sm text-body-sm text-on-surface-variant">{t("PNG, JPG or WebP, under 300 KB")}</span>
          </div>
        </div>

        <div className="sm:col-span-2 flex justify-end">
          <button disabled={busy || uploading} className="inline-flex items-center gap-2 px-space-lg py-2.5 rounded-lg bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container disabled:opacity-50">
            {busy && <Spinner />}
            {busy ? t("Saving...") : t("Save settings")}
          </button>
        </div>
      </form>
    </section>
    <MyTelegramAlerts tenant={tenant} isAdmin />
    <ShopTelegramChats tenant={tenant} />
    </div>
  )
}
