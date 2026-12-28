import Icon from './Icon'
import { rupees } from '../lib/format'
import { t, dateLocale } from '../lib/i18n'

const PAY_LABEL = { upi: 'UPI / QR', cash: 'Cash', card: 'Card', udhaar: 'Udhaar' }

// Thermal-style bill (80 mm). Uses the app language, so the printout matches the screen.
export default function Receipt({ billNo, lines, subtotal, discount, discountPct, tax, roundOff, total, orderType, table, payment, deducted, when, cashier, shop, customerName, pending }) {
  const dine = orderType === 'dine_in'
  return (
    <div id="receipt" className="bg-white text-neutral-900 rounded-2xl shadow-md p-space-lg w-full max-w-[340px] mx-auto text-[12px] leading-snug">
      <div className="flex flex-col items-center text-center gap-1 pb-space-md border-b border-dashed border-neutral-300">
        <div className="w-11 h-11 rounded-full bg-neutral-900 text-white flex items-center justify-center mb-1">
          <Icon name="restaurant" filled className="text-[22px]" />
        </div>
        <p className="text-[16px] font-bold text-neutral-950">{shop?.name}</p>
        {shop?.tagline && <p className="text-[11px] text-neutral-600">{shop.tagline}</p>}
        {shop?.address && <p className="text-[10px] text-neutral-500 max-w-[260px]">{shop.address}</p>}
        {shop?.gstin && <p className="text-[10px] text-neutral-500">GSTIN: {shop.gstin}</p>}
      </div>

      <div className="grid grid-cols-2 gap-y-1 py-space-md border-b border-dashed border-neutral-300">
        <div className="flex flex-col">
          <span className="text-[10px] uppercase tracking-wider text-neutral-500">{t('Bill')}</span>
          <span className="text-[18px] font-extrabold">{billNo ? `#${billNo}` : pending ? t('OFFLINE') : `#${t('DRAFT')}`}</span>
        </div>
        <div className="flex flex-col items-end text-right">
          <span className="text-[10px] uppercase tracking-wider text-neutral-500">{dine ? t('Dine-in') : t('Takeaway')}</span>
          {dine && table && <span className="text-[14px] font-bold">{t('Table {table}', { table })}</span>}
        </div>
        <span className="text-[11px] text-neutral-600">{when.toLocaleString(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' })}</span>
        <span className="text-[11px] text-neutral-600 text-right">{cashier ? t('Cashier: {name}', { name: cashier }) : ''}</span>
      </div>

      <div className="py-space-sm">
        <div className="grid grid-cols-[1fr_auto] pb-1 border-b border-neutral-300 text-[10px] uppercase tracking-wider text-neutral-500">
          <span>{t('Item')}</span>
          <span className="text-right">{t('Amount')}</span>
        </div>
        <div className="flex flex-col divide-y divide-neutral-100">
          {lines.map((l) => (
            <div key={l.name} className="grid grid-cols-[1fr_auto] gap-x-2 py-1.5">
              <span className="font-semibold text-neutral-900 break-words">{l.name}</span>
              <span className="text-right font-bold">{rupees(l.amount)}</span>
              <span className="col-span-2 text-[11px] text-neutral-500">{l.qty} × {l.price}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-center">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-neutral-100 text-[10px] text-neutral-600">
          <Icon name={deducted ? 'check_circle' : 'help_outline'} className="text-[13px]" />
          {t('Kitchen stock')}: {deducted ? t('Deducted') : t('Not deducted')}
        </span>
      </div>

      <div className="mt-space-sm pt-space-sm border-t border-dashed border-neutral-300 flex flex-col gap-1">
        <div className="flex justify-between"><span className="text-neutral-600">{t('Subtotal')}</span><span>{rupees(subtotal)}</span></div>
        {discount > 0 && <div className="flex justify-between"><span className="text-neutral-600">{t('Discount')} ({discountPct}%)</span><span>-{rupees(discount)}</span></div>}
        {tax > 0 && <div className="flex justify-between"><span className="text-neutral-600">{t('Tax')}</span><span>{rupees(tax)}</span></div>}
        {Math.abs(roundOff) >= 0.005 && <div className="flex justify-between"><span className="text-neutral-600">{t('Round-off')}</span><span>{rupees(roundOff)}</span></div>}
        <div className="flex justify-between items-center mt-1 pt-2 border-t-2 border-double border-neutral-900">
          <span className="text-[13px] font-extrabold uppercase tracking-wide">{t('Grand Total')}</span>
          <span className="text-[18px] font-extrabold">{rupees(total)}</span>
        </div>
      </div>

      <div className="mt-space-md flex justify-center">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-neutral-300 text-[11px] font-semibold">
          <Icon name="payments" className="text-[14px]" />
          {t('Paid via')} {PAY_LABEL[payment] ? t(PAY_LABEL[payment]) : '-'}
        </span>
      </div>
      {customerName && <p className="mt-space-xs text-center text-[11px] text-neutral-600">{t('Customer')}: {customerName}</p>}
      {pending && <p className="mt-space-xs text-center text-[11px] text-neutral-600">{t('Saved offline. Bill number comes when it is sent.')}</p>}

      <div className="mt-space-md pt-space-md border-t border-dashed border-neutral-300 text-center flex flex-col gap-1">
        <p className="text-[13px] font-bold">{t('Thank you! Visit again.')}</p>
        <img src="/dhabapos-wordmark.svg" alt={t('Powered by DhabaPOS')} className="h-4 w-auto mx-auto opacity-70" />
      </div>
    </div>
  )
}
