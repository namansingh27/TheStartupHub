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

    const { data } = await supabaseServer
      .from('profiles')
      .select('email')
      .eq('email', email.toLowerCase().trim())
      .maybeSingle()

    return NextResponse.json({ exists: !!data })
  } catch (err) {
    console.error('[check-email] Error:', err)
    return NextResponse.json({ error: 'Could not verify email.' }, { status: 500 })
  }
}
