import axios from 'axios'
import Anthropic from '@anthropic-ai/sdk'
import { NextResponse } from 'next/server'
import { applyRateLimit, withTimeout, logRateLimitViolation, getClientIP } from '@/lib/ratelimit'
import { enforceUsage, commitUsage } from '@/lib/usage'

function getCompanyDomain(company) {
  if (company.includes('.')) {
    try {
      const url = new URL(company.startsWith('http') ? company : 'https://' + company)
      return url.hostname.replace('www.', '')
    } catch {}
  }
  return company.toLowerCase().replace(/[^a-z0-9]/g, '') + '.com'
}

function getCompanyName(company) {
  if (company.includes('.')) {
    const host = getCompanyDomain(company).split('.')[0]
    return host.charAt(0).toUpperCase() + host.slice(1)
  }
  return company
}

function predictEmails(fullName, domain) {
  const parts = fullName.toLowerCase().trim().split(/\s+/)
  const first = parts[0] || ''
  const last  = parts[parts.length - 1] || ''
  const fi    = first[0] || ''
  if (!first || !domain) return []
  return [...new Set([
    `${first}@${domain}`,
    `${first}.${last}@${domain}`,
    `${fi}${last}@${domain}`,
  ])]
}

function cleanMessage(text) {
  if (!text) return ''
  return text
    .replace(/—/g, ' ')
    .replace(/–/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .trim()
}

export async function POST(request) {
  try {
    // ── RATE LIMITING & BOT PROTECTION ──────────────────────────────────────
    const rateLimitResult = await applyRateLimit(request, 'contact-finder')

    if (!rateLimitResult.allowed) {
      await logRateLimitViolation(
        'contact-finder',
        getClientIP(request),
        request.headers.get('user-agent')
      )

      return NextResponse.json(
        {
          error: rateLimitResult.error || 'Rate limit exceeded. Try again later.',
          limit: rateLimitResult.limit,
          remaining: 0,
          resetAt: rateLimitResult.reset,
        },
        { status: 429 }
      )
    }

    // ── FREEMIUM GATE (auth + monthly usage) ────────────────────────────────
    const gate = await enforceUsage('contact_finder')
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error }, { status: gate.status })
    }

    // ── INPUT VALIDATION ────────────────────────────────────────────────────
    const formData   = await request.formData()
    const company    = formData.get('company')    || ''
    const role       = formData.get('role')       || ''
    const background = formData.get('background') || ''
    const resumeFile = formData.get('resume')

    // Validate required fields
    if (!company?.trim()) {
      return NextResponse.json(
        { error: 'Company name is required.' },
        { status: 400 }
      )
    }

    // Validate PDF size
    if (resumeFile && resumeFile.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'Resume file too large. Maximum size is 10MB.' },
        { status: 400 }
      )
    }

    // Validate text lengths
    if (background && background.length > 5000) {
      return NextResponse.json(
        { error: 'Background text too long. Maximum 5000 characters.' },
        { status: 400 }
      )
    }

    const client   = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    const SERP_KEY = process.env.SERPAPI_KEY

    const domain      = getCompanyDomain(company)
    const companyName = getCompanyName(company)
    const searchRole  = role || 'hiring manager'

    // ── Step 1: Extract background from PDF ───────────────────────────────
    let userBackground = background

    if (resumeFile && resumeFile.size > 0) {
      const buffer = await resumeFile.arrayBuffer()
      const base64 = Buffer.from(buffer).toString('base64')
      // Wrap AI call with timeout (20 seconds)
      const bgResp = await withTimeout(
        () => client.messages.create({
          model: 'claude-sonnet-4-6',
          max_tokens: 400,
          messages: [{
            role: 'user',
            content: [
              { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } },
              { type: 'text', text: 'Extract the most relevant professional background from this resume in 3-4 sentences. Focus on: current/most recent job title, years of experience, 2-3 key skills, and the single most impressive achievement. Be specific and concise.' },
            ],
          }],
        }),
        20000,
        'Resume processing timed out.'
      )
      userBackground = bgResp.content[0].text
    }

    // ── Step 2: SERP searches ──────────────────────────────────────────────
    const queries = [
      `${companyName} ${searchRole} recruiter site:linkedin.com`,
      `${companyName} hiring engineering recruiting contact`,
    ]

    const serpResults = await Promise.all(
      queries.map(q =>
        axios.get('https://serpapi.com/search.json', {
          params: { q, api_key: SERP_KEY, num: 5 },
        }).then(r => r.data.organic_results || [])
          .catch(() => [])
      )
    )

    const allResults = serpResults.flat()
      .map(r => ({ title: r.title, link: r.link, snippet: r.snippet }))
      .filter(r => r.title || r.snippet)

    // ── Step 3: Claude extracts contacts ───────────────────────────────────
    // Wrap AI call with timeout (30 seconds)
    const extractResp = await withTimeout(
      () => client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 1024,
        messages: [{
        role: 'user',
        content: `From these Google search results for "${companyName}", extract up to 3 hiring contacts relevant to a ${searchRole} position. Focus on: recruiters, hiring managers, engineering managers, founders, CTOs, VPs of Engineering.

Search results:
${JSON.stringify(allResults, null, 2)}

Return ONLY a raw JSON array, no markdown:
[
  {
    "name": "Full Name",
    "title": "Job Title",
    "linkedin_url": "https://linkedin.com/in/... or null",
    "confidence": "high|medium|low"
  }
]

If no contacts found, return: []`,
        }],
      }),
      30000,
      'Contact extraction timed out.'
    )

    const extractRaw = extractResp.content[0].text.trim()
      .replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim()

    let contacts = []
    try { contacts = JSON.parse(extractRaw) } catch { contacts = [] }

    if (!Array.isArray(contacts) || contacts.length === 0) {
      return NextResponse.json({ company: companyName, domain, contacts: [] })
    }

    // ── Step 4: Verify LinkedIn URLs ───────────────────────────────────────
    const verifiedContacts = await Promise.all(
      contacts.map(async (contact) => {
        if (!contact.linkedin_url) return { ...contact, linkedin_verified: false }

        const verifyResults = await axios.get('https://serpapi.com/search.json', {
          params: {
            q: `"${contact.name}" "${companyName}" site:linkedin.com/in`,
            api_key: SERP_KEY,
            num: 5,
          },
        }).then(r => r.data.organic_results || [])
          .catch(() => [])

        if (verifyResults.length === 0) {
          return { ...contact, linkedin_url: null, linkedin_verified: false }
        }

        // Wrap AI call with timeout (15 seconds)
        const verifyResp = await withTimeout(
          () => client.messages.create({
            model: 'claude-sonnet-4-6',
            max_tokens: 100,
            messages: [{
            role: 'user',
            content: `Verify a LinkedIn profile for: ${contact.name}, ${contact.title} at ${companyName}.

Search results:
${JSON.stringify(verifyResults.map(r => ({ title: r.title, link: r.link, snippet: r.snippet })), null, 2)}

Rules:
- URL must be linkedin.com/in/username format
- Person must currently work at ${companyName}
- If you cannot confirm they work at ${companyName}, return null
- Do not return profiles from other companies

Return ONLY the verified URL or the word null.`,
            }],
          }),
          15000,
          'LinkedIn verification timed out.'
        ).catch(() => null)

        const raw = verifyResp?.content[0]?.text?.trim()
          .replace(/^"|"$/g, '').replace(/\.$/, '') || 'null'
        const isValid = raw !== 'null' && raw.includes('linkedin.com/in/')

        return {
          ...contact,
          linkedin_url:      isValid ? raw  : null,
          linkedin_verified: isValid,
        }
      })
    )
    contacts = verifiedContacts

    // ── Step 5: Generate messages for each contact ─────────────────────────
    const bgBlock = userBackground
      ? `Candidate background: ${userBackground}\n\nUse this to craft ONE punchy line about their strongest relevant skill or achievement only.`
      : ''

    const messagesResults = await Promise.all(
      contacts.map(contact =>
        withTimeout(
          () => client.messages.create({
          model: 'claude-sonnet-4-6',
          max_tokens: 800,
          system: 'You write brutally concise cold outreach messages. No em dashes, no hyphens as punctuation, no markdown, no corporate language, no filler phrases.',
          messages: [{
            role: 'user',
            content: `Write two outreach messages. Be brutally concise.

Contact: ${contact.name}, ${contact.title} at ${companyName}
Role I am interested in: ${role || 'open roles'}
${bgBlock}

Cold Email rules:
- Subject: under 8 words, specific, not clickbaity
- Body: max 60 words, 3 short paragraphs
- Paragraph 1: one sharp observation about the company
- Paragraph 2: one punchy line about the candidate (what they DO, not who they ARE)
- Paragraph 3: simple ask — quick chat or referral
- No full name introduction
- No sign off like Best or Regards
- No em dashes or hyphens as punctuation

LinkedIn Message rules:
- Under 250 characters
- Casual and direct
- Do not start with Hi or Hello
- Sound like a real person, not a recruiter

NEVER: full name in opening, phrases like I would love to, words like genuinely/truly/really, em dashes

Return as JSON only, no markdown:
{
  "cold_email": { "subject": "...", "body": "..." },
  "linkedin_message": "..."
}`,
          }],
          }),
          25000,
          'Message generation timed out.'
        )
        .then(r => {
            const raw = r.content[0].text.trim()
              .replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim()
            const parsed = JSON.parse(raw)
            return {
              cold_email: {
                subject: parsed.cold_email?.subject || '',
                body: cleanMessage(parsed.cold_email?.body || ''),
              },
              linkedin_message: cleanMessage(parsed.linkedin_message || ''),
            }
          })
          .catch(() => ({
            cold_email: {
              subject: `Quick question about ${companyName}`,
              body: `Came across ${companyName} and was impressed by what you're building.\n\nI work in ${role || 'tech'} and think there could be a great fit.\n\nWorth a quick chat?`,
            },
            linkedin_message: `Admire what ${companyName} is building. Interested in ${role || 'roles'} there. Open to connecting?`,
          }))
      )
    )

    const result = contacts.map((contact, i) => ({
      ...contact,
      predicted_emails: predictEmails(contact.name, domain),
      cold_email:       messagesResults[i].cold_email,
      linkedin_message: messagesResults[i].linkedin_message,
    }))

    // Count this successful search against the user's monthly quota.
    await commitUsage(gate.userId, gate.feature, gate.uses)

    return NextResponse.json({
      company: companyName,
      domain,
      contacts: result,
      personalised: !!userBackground,
    })
  } catch (err) {
    console.error('[contact-finder] Error:', err)

    if (err.message.includes('timed out')) {
      return NextResponse.json(
        { error: 'Request timed out. Please try again.' },
        { status: 504 }
      )
    }

    if (err.message.includes('SERP') || err.message.includes('search')) {
      return NextResponse.json(
        { error: 'Search service temporarily unavailable. Please try again.' },
        { status: 503 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to find contacts. Please try again.' },
      { status: 500 }
    )
  }
}
