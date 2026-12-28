import { supabase } from './supabase'

// Bills taken while the internet is down are kept on this phone and sent when it is back.
// Every bill carries a client ref, so a bill that is sent twice is still saved only once.
const keyFor = (tenantId) => `dhaba-offline-bills-${tenantId}`

export function loadQueue(tenantId) {
  try {
    return JSON.parse(localStorage.getItem(keyFor(tenantId))) ?? []
  } catch {
    return []
  }
}

function saveQueue(tenantId, queue) {
  localStorage.setItem(keyFor(tenantId), JSON.stringify(queue))
}

export function queueBill(tenantId, bill) {
  const entry = { createdAt: new Date().toISOString(), error: null, ...bill }
  saveQueue(tenantId, [...loadQueue(tenantId), entry])
  return entry
}

export function removeQueued(tenantId, ref) {
  saveQueue(tenantId, loadQueue(tenantId).filter((b) => b.ref !== ref))
}

function updateQueued(tenantId, ref, patch) {
  saveQueue(tenantId, loadQueue(tenantId).map((b) => (b.ref === ref ? { ...b, ...patch } : b)))
}

// A dropped connection means "try again later". A shop rule (stock, sold out) means a person must act.
export function isNetworkError(error) {
  return !navigator.onLine || /fetch|network|load failed|timeout/i.test(error?.message ?? '')
}

// Sends queued bills in the order they were taken. Bills marked with an error wait for a person.
export async function syncQueue(tenantId) {
  const sent = []
  let failed = 0
  for (const bill of loadQueue(tenantId)) {
    if (bill.error) {
      failed++
      continue
    }
    const { data, error } = await supabase.rpc('create_bill', {
      p_tenant_id: tenantId,
      p_lines: bill.lines,
      p_order_type: bill.orderType,
      p_table: bill.table ?? '',
      p_payment: bill.payment,
      p_deduct: bill.deduct,
      p_customer_id: bill.customerId ?? null,
      p_client_ref: bill.ref,
      p_discount_pct: bill.discountPct ?? 0,
    })
    if (error) {
      if (isNetworkError(error)) break
      updateQueued(tenantId, bill.ref, { error: error.message })
      failed++
      continue
    }
    sent.push(data[0].out_bill_no)
    removeQueued(tenantId, bill.ref)
  }
  return { sent, failed }
}
