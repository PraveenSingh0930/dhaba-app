import Icon from './Icon'
import { BRAND } from '../brand'
import { rupees } from '../lib/format'

const PAY_LABEL = { upi: 'UPI / QR', cash: 'Cash', card: 'Card' }

// Thermal-style receipt (80 mm). Printed with the browser's print dialog.
export default function Receipt({ billNo, lines, subtotal, tax, roundOff, total, orderType, table, payment, deducted, when, cashier }) {
  const typeText = orderType === 'dine_in' ? `DINE-IN${table ? ` (TABLE ${table})` : ''}` : 'TAKEAWAY'
  return (
    <div id="receipt" className="bg-surface-container-lowest p-space-md rounded-xl shadow-md flex flex-col relative overflow-hidden text-neutral-900 font-mono text-[13px] leading-tight select-none">
      <div className="text-center pb-space-xs border-b border-dashed border-neutral-300">
        <div className="flex items-center justify-center gap-1 mb-1">
          <Icon name="restaurant" className="text-primary text-[18px]" />
          <span className="font-bold text-[15px] tracking-wider text-neutral-950 font-sans">DHABA POS</span>
        </div>
        <p className="font-sans text-[11px] font-semibold text-neutral-700">{BRAND.shop}</p>
        {BRAND.address && <p className="text-[10px] text-neutral-500">{BRAND.address}</p>}
        {BRAND.gstin && <p className="text-[10px] text-neutral-500">GSTIN: {BRAND.gstin}</p>}
      </div>

      <div className="py-space-xs border-b border-dashed border-neutral-300 text-[11px] flex flex-col gap-0.5">
        <div className="flex justify-between">
          <span className="font-bold">Bill #{billNo ?? 'DRAFT'}</span>
          <span className="font-bold">{typeText}</span>
        </div>
        <div className="flex justify-between text-neutral-600">
          <span>{when.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
          <span>{cashier ? `Cashier: ${cashier}` : ''}</span>
        </div>
      </div>

      <div className="py-1 border-b border-neutral-300 flex justify-between font-bold text-[11px]">
        <span className="w-1/2">ITEM</span>
        <span className="w-1/4 text-center">QTY</span>
        <span className="w-1/4 text-right">AMT</span>
      </div>
      <div className="py-space-xs flex flex-col gap-1.5">
        {lines.map((l) => (
          <div key={l.name} className="flex justify-between text-[11px] items-start">
            <span className="w-1/2 font-sans truncate font-medium text-neutral-800">{l.name}</span>
            <span className="w-1/4 text-center text-neutral-600">{l.qty} x {l.price}</span>
            <span className="w-1/4 text-right font-bold text-neutral-900">{rupees(l.amount)}</span>
          </div>
        ))}
      </div>

      <div className="my-1 py-1 px-1.5 bg-neutral-100 rounded text-[10px] flex items-center justify-between text-neutral-600">
        <span className="flex items-center gap-1">
          <Icon name={deducted ? 'check_circle' : 'help_outline'} className="text-[12px] text-tertiary" />
          Kitchen Stock: {deducted ? 'Deducted' : 'Not deducted'}
        </span>
      </div>

      <div className="py-space-xs border-t border-dashed border-neutral-300 flex flex-col gap-1 text-[11px]">
        <div className="flex justify-between"><span>Subtotal:</span><span>{rupees(subtotal)}</span></div>
        {tax > 0 && <div className="flex justify-between text-neutral-600"><span>Tax:</span><span>{rupees(tax)}</span></div>}
        {Math.abs(roundOff) >= 0.005 && <div className="flex justify-between text-neutral-600"><span>Round-off:</span><span>{rupees(roundOff)}</span></div>}
        <div className="flex justify-between font-extrabold text-[15px] pt-1 border-t border-neutral-400 text-neutral-950 font-sans">
          <span>TOTAL:</span><span>{rupees(total)}</span>
        </div>
        <div className="flex justify-between text-[11px] text-neutral-700">
          <span>Paid Via:</span><span className="font-bold">{PAY_LABEL[payment] ?? '-'}</span>
        </div>
      </div>

      <div className="pt-space-xs text-center border-t border-dashed border-neutral-300 flex flex-col items-center gap-1">
        <p className="font-sans text-[11px] font-bold text-neutral-800 mt-1">Thank you! Visit again.</p>
        <p className="text-[9px] text-neutral-400">Powered by DhabaPOS</p>
      </div>
    </div>
  )
}
