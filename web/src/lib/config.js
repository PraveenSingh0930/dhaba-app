// App-wide settings. Change here, or set VITE_TOAST_DURATION_MS in Cloudflare build env vars (milliseconds).
export const TOAST_DURATION_MS = Number(import.meta.env.VITE_TOAST_DURATION_MS) || 3000
