import { getAuthedUser } from './auth-server.js'
import { supabaseServer } from './supabase-server.js'
import { FEATURES, needsMonthlyReset } from './features.js'

// Server-side freemium gate. Call at the top of an API route.
//
// Returns:
//   { ok: false, status: 401, error }   — not signed in
//   { ok: false, status: 403, error }   — free limit reached (upgrade)
//   { ok: false, status: 500, error }   — unexpected / account load failed
//   { ok: true,  userId, feature, uses } — allowed; call commitUsage() on success
//
// Counters are only ever written here (service-role key), never from the client.
export async function enforceUsage(featureKey) {
  const feature = FEATURES[featureKey]
  if (!feature) return { ok: false, status: 500, error: 'Unknown feature.' }

  const user = await getAuthedUser()
  if (!user) {
    return { ok: false, status: 401, error: 'Please sign in to use AI features.' }
  }

  let { data: profile } = await supabaseServer
    .from('profiles')
    .select(`plan, ${feature.field}, uses_reset_at`)
    .eq('id', user.id)
    .maybeSingle()

  // Self-heal: if the signup trigger didn't create the row, create it now.
  // (service-role insert bypasses RLS)
  if (!profile) {
    const { data: created } = await supabaseServer
      .from('profiles')
      .insert({
        id: user.id,
        email: user.email,
        full_name: user.user_metadata?.full_name ?? null,
        avatar_url: user.user_metadata?.avatar_url ?? null,
      })
      .select(`plan, ${feature.field}, uses_reset_at`)
      .single()
    profile = created
  }

  if (!profile) {
    return { ok: false, status: 500, error: 'Could not load your account. Please try again.' }
  }

  let uses = profile[feature.field] ?? 0

  // Reset every counter when the calendar month has rolled over.
  if (needsMonthlyReset(profile)) {
    const now = new Date().toISOString()
    await supabaseServer
      .from('profiles')
      .update({
        ai_match_uses: 0,
        cover_letter_uses: 0,
        contact_finder_uses: 0,
        find_contact_uses: 0,
        uses_reset_at: now,
      })
      .eq('id', user.id)
    uses = 0
  }

  if (profile.plan !== 'pro' && uses >= feature.limit) {
    return { ok: false, status: 403, error: feature.upgradeMessage }
  }

  return { ok: true, userId: user.id, feature, uses }
}

// Increment a feature's counter after a successful AI call.
export async function commitUsage(userId, feature, currentUses) {
  await supabaseServer
    .from('profiles')
    .update({ [feature.field]: (currentUses ?? 0) + 1 })
    .eq('id', userId)
}
