import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// Reads the Supabase session from the request cookies (set by the browser
// client) and returns the authenticated user, or null. Token refresh is
// handled by middleware.js, so we only read cookies here.
export async function getAuthedUser() {
  const cookieStore = await cookies()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll() {
          // No-op: route handlers can't reliably set cookies here; the
          // middleware refreshes the session on every request instead.
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  return user
}
