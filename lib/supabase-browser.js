import { createBrowserClient } from '@supabase/ssr'

// Browser Supabase client. Stores the session in cookies (via @supabase/ssr)
// so it is also available to route handlers and middleware on the server.
let client

export function getSupabaseBrowser() {
  if (!client) {
    client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    )
  }
  return client
}
