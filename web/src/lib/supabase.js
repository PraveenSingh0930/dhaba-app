import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Only the public anon key is used in the frontend. Access control lives in Supabase RLS.
export const supabase = url && anonKey ? createClient(url, anonKey) : null
