// Shared freemium feature config — safe to import from both client and server.
// `key` is what the API route + client pass around; `field` is the DB column.

export const FEATURES = {
  ai_match: {
    key: 'ai_match',
    field: 'ai_match_uses',
    limit: 3,
    label: 'AI matches',
    upgradeMessage: "You've used all your free AI matches this month. Upgrade to Pro for unlimited access.",
  },
  cover_letter: {
    key: 'cover_letter',
    field: 'cover_letter_uses',
    limit: 5,
    label: 'cover letters',
    upgradeMessage: "You've used all your free cover letters this month. Upgrade to Pro for unlimited access.",
  },
  find_contact: {
    key: 'find_contact',
    field: 'find_contact_uses',
    limit: 2,
    label: 'contact lookups',
    upgradeMessage: "You've used all your free contact lookups this month. Upgrade to Pro for unlimited access.",
  },
  contact_finder: {
    key: 'contact_finder',
    field: 'contact_finder_uses',
    limit: 2,
    label: 'contact searches',
    upgradeMessage: "You've used all your free contact searches this month. Upgrade to Pro for unlimited access.",
  },
}

export const PRO_PRICE = '$9.99/month'

// True when the profile's monthly window has rolled over into a new calendar
// month (so counters should be treated as reset even before the server resets).
export function needsMonthlyReset(profile) {
  if (!profile?.uses_reset_at) return false
  const resetDate = new Date(profile.uses_reset_at)
  const now = new Date()
  return now.getFullYear() !== resetDate.getFullYear()
    || now.getMonth() !== resetDate.getMonth()
}

// Uses consumed for a feature, accounting for a pending monthly reset.
export function usesFor(profile, featureKey) {
  const feature = FEATURES[featureKey]
  if (!profile || !feature) return 0
  if (needsMonthlyReset(profile)) return 0
  return profile[feature.field] ?? 0
}

// Remaining uses for a feature. Returns Infinity for Pro plans.
export function remainingFor(profile, featureKey) {
  const feature = FEATURES[featureKey]
  if (!feature) return 0
  if (profile?.plan === 'pro') return Infinity
  return Math.max(0, feature.limit - usesFor(profile, featureKey))
}
