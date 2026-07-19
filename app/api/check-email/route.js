import { NextResponse } from 'next/server'
import { supabaseServer } from '@/lib/supabase-server'
import { applyRateLimit, getClientIP, logRateLimitViolation } from '@/lib/ratelimit'

// Checks whether an email is registered. This MUST run server-side with the
// service-role key: RLS on `profiles` only allows a user to read their own row,
// so an anonymous client query (the forgot-password caller is logged out) would
// always return nothing and wrongly report "no account found".
//
// NOTE: exposing whether an email exists enables account enumeration. It's
// rate-limited to blunt abuse; remove this endpoint if you'd rather not reveal it.
export async function POST(request) {
  try {
    const rateLimit = await applyRateLimit(request, 'check-email')
    if (!rateLimit.allowed) {
      await logRateLimitViolation('check-email', getClientIP(request), request.headers.get('user-agent'))
      return NextResponse.json(
        { error: rateLimit.error || 'Too many requests. Try again later.' },
        { status: 429 }
      )
    }

    const { email } = await request.json()
    if (!email || typeof email !== 'string') {
      return NextResponse.json({ error: 'Email is required.' }, { status: 400 })
    }

    const { data: profile } = await supabaseServer
      .from('profiles')
      .select('id, email')
      .eq('email', email.toLowerCase().trim())
      .maybeSingle()

    if (!profile) {
      return NextResponse.json({ exists: false })
    }

    // Determine the account's sign-in provider. profiles.id === auth.users.id,
    // so getUserById is exact (listUsers is paginated and can't reliably find
    // a user by email). If the user has an email/password identity, password
    // reset works; otherwise it's an OAuth-only account (e.g. Google).
    let provider = 'email'
    const { data: userData } = await supabaseServer.auth.admin.getUserById(profile.id)
    const identities = userData?.user?.identities || []
    const hasPassword = identities.some((i) => i.provider === 'email')
    if (!hasPassword) {
      const oauth = identities.find((i) => i.provider !== 'email')
      provider = oauth?.provider || userData?.user?.app_metadata?.provider || 'email'
    }

    return NextResponse.json({ exists: true, provider })
  } catch (err) {
    console.error('[check-email] Error:', err)
    return NextResponse.json({ error: 'Could not verify email.' }, { status: 500 })
  }
}
