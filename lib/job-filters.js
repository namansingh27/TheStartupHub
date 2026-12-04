// Which job locations count as US or remote. Used by lib/jobs.js when loading the board.

export function isUSOrRemoteJob(location) {
  if (!location || location.trim() === '') return true

  const loc = location.toLowerCase()

  const internationalKeywords = [
    'india', 'bengaluru', 'mumbai', 'delhi', 'hyderabad', 'pune',
    'canada', 'toronto', 'vancouver', 'montreal', ' bc ', 'ontario',
    'british columbia', 'alberta', 'quebec', 'nova scotia', 'manitoba',
    'saskatchewan', 'newfoundland', 'prince edward island', 'new brunswick',
    'yukon', 'nunavut', 'northwest territories',
    'uk', 'united kingdom', 'london', 'manchester', 'edinburgh',
    'israel', 'tel aviv', 'philippines', 'manila',
    'japan', 'tokyo', 'singapore', 'australia', 'sydney', 'melbourne',
    'germany', 'berlin', 'munich', 'france', 'paris',
    'netherlands', 'amsterdam', 'ireland', 'dublin',
    'brazil', 'mexico', 'spain', 'madrid', 'barcelona',
    'poland', 'warsaw', 'czech', 'prague', 'romania',
    'sweden', 'stockholm', 'denmark', 'copenhagen',
    'norway', 'oslo', 'finland', 'helsinki', 'belgium',
    'portugal', 'lisbon', 'italy', 'rome', 'milan',
    'switzerland', 'zurich', 'austria', 'vienna',
    'turkey', 'istanbul', 'uae', 'dubai', 'egypt',
    'south africa', 'nigeria', 'kenya', 'pakistan',
    'emea', 'apac', 'latam', 'europe', 'worldwide', 'global',
  ]

  for (const keyword of internationalKeywords) {
    if (loc.includes(keyword)) return false
  }

  return true
}
