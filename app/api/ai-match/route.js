import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'

const INTL = [
  'brazil', 'canada', 'india', ' uk', 'united kingdom', 'israel',
  'british columbia', 'ontario', 'são paulo', 'sao paulo',
  'vancouver', 'toronto', 'philippines', 'japan', 'germany',
  'france', 'singapore', 'australia',
]
function isUSOrRemote(loc) {
  if (!loc || loc.trim() === '') return true
  const l = loc.toLowerCase()
  return !INTL.some(kw => l.includes(kw))
}

function capByCompany(jobs, max = 3) {
  const counts = {}
  return jobs.filter(j => {
    const key = j.company_name || 'unknown'
    counts[key] = (counts[key] || 0) + 1
    return counts[key] <= max
  })
}

export async function POST(request) {
  try {
    const formData  = await request.formData()
    const pdfFile   = formData.get('pdf')
    const textInput = formData.get('text')

    if ((!pdfFile || pdfFile.size === 0) && !textInput?.trim()) {
      return NextResponse.json({ error: 'No resume or description provided' }, { status: 400 })
    }

    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

    // ── Step 1: extract candidate profile (including primary category) ──────
    const profilePrompt = `Extract a structured candidate profile from the background below.
Return ONLY raw JSON — no markdown, no code fences:
{
  "top_skills": ["skill1", "skill2", "skill3", "skill4", "skill5"],
  "years_of_experience": <number>,
  "seniority_level": "junior|mid|senior|lead|executive",
  "location_preference": "remote|hybrid|onsite|flexible",
  "preferred_stage": "seed|series_a|series_b|growth|any",
  "target_roles": ["role type 1", "role type 2"],
  "primary_category": "engineering|design|product|growth|operations|sales|other"
}`

    let profileContent
    if (pdfFile && pdfFile.size > 0) {
      const base64 = Buffer.from(await pdfFile.arrayBuffer()).toString('base64')
      profileContent = [
        { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } },
        { type: 'text', text: profilePrompt },
      ]
    } else {
      profileContent = `Background:\n${textInput.trim()}\n\n${profilePrompt}`
    }

    const profileResponse = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 512,
      messages: [{ role: 'user', content: profileContent }],
    })

    const profileRaw  = profileResponse.content[0].text.trim()
    const profileJson = profileRaw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim()
    const profile     = JSON.parse(profileJson)
    const category    = profile.primary_category || 'other'

    // ── Step 2: fetch jobs intelligently based on extracted category ────────
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SECRET_KEY
    )

    const FIELDS = 'id, title, company_name, location, remote, category, apply_url, description'

    const [{ data: categoryRaw }, { data: otherRaw }] = await Promise.all([
      supabase
        .from('jobs')
        .select(FIELDS)
        .neq('title', 'General Application')
        .eq('category', category)
        .limit(400),
      supabase
        .from('jobs')
        .select(FIELDS)
        .neq('title', 'General Application')
        .neq('category', category)
        .limit(200),
    ])

    const filterAndCap = (rows) =>
      capByCompany(
        (rows || []).filter(j => isUSOrRemote(j.location)).sort(() => Math.random() - 0.5)
      )

    const categoryPool = filterAndCap(categoryRaw).slice(0, 150)
    const otherPool    = filterAndCap(otherRaw).slice(0, 50)
    const pool         = [...categoryPool, ...otherPool].sort(() => Math.random() - 0.5)

    console.log(`[ai-match] category=${category} pool=${pool.length} (${categoryPool.length} category + ${otherPool.length} other)`)

    // ── Step 3: match profile against jobs ──────────────────────────────────
    const jobsList = pool.map(j => {
      const desc = j.description
        ? j.description.replace(/\s+/g, ' ').slice(0, 300)
        : ''
      return `${j.id}|${j.title}|${j.company_name || 'Unknown'}|${j.location || 'Remote'}|${j.category}|${desc}`
    }).join('\n')

    const matchPrompt = `You are an expert technical recruiter. Using the candidate profile below, find the 5 best-matching jobs from the list.

CANDIDATE PROFILE:
${JSON.stringify(profile, null, 2)}

JOBS (format: ID|Title|Company|Location|Category|Description snippet):
${jobsList}

Score each job 0-100 using this exact rubric:
- Skills match (0-40 pts): How well do the candidate's skills match the job requirements?
- Seniority match (0-20 pts): Does their experience level match the role level?
- Location match (0-20 pts): Does location/remote preference match?
- Company stage match (0-20 pts): Does the company stage match their preference?

Be strict — only give 90+ if it is truly an excellent match across all dimensions.

Return ONLY a raw JSON array — no markdown, no code fences:
[
  {
    "job_id": "<exact ID from above>",
    "title": "<job title>",
    "company_name": "<company>",
    "location": "<location>",
    "match_score": <integer 0-100>,
    "match_reason": "<2-3 sentences referencing the candidate's specific skills and how they map to this role's requirements>"
  }
]`

    const matchResponse = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      messages: [{ role: 'user', content: matchPrompt }],
    })

    const matchRaw  = matchResponse.content[0].text.trim()
    const matchJson = matchRaw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim()
    const matches   = JSON.parse(matchJson)

    const jobsMap  = Object.fromEntries(pool.map(j => [String(j.id), j]))
    const enriched = matches.map(m => ({
      ...m,
      apply_url: jobsMap[String(m.job_id)]?.apply_url || '#',
    }))

    return NextResponse.json({ matches: enriched, profile })
  } catch (err) {
    console.error('[ai-match]', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
