import { supabase } from './supabase'

// Creating users, changing roles, activating and resetting passwords run on the server (Edge Function).
export async function manageUsers(body) {
  const { data, error } = await supabase.functions.invoke('manage-users', { body })
  if (error) {
    let message = 'Something went wrong. Please try again.'
    try {
      const json = await error.context.json()
      if (json?.error) message = json.error
    } catch (_e) {
      // keep the generic message
    }
    throw new Error(message)
  }
  if (data?.error) throw new Error(data.error)
  return data
}
