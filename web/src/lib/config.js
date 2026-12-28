// App-wide settings. Change here, or set VITE_TOAST_DURATION_MS in Cloudflare build env vars (milliseconds).
export const TOAST_DURATION_MS = Number(import.meta.env.VITE_TOAST_DURATION_MS) || 3000

// Staff (Manager and Employee) are signed out after this many hours without any activity.
// Change with VITE_STAFF_IDLE_HOURS in the build env vars.
export const STAFF_IDLE_HOURS = Number(import.meta.env.VITE_STAFF_IDLE_HOURS) || 12
