import axios from 'axios'
import Anthropic from '@anthropic-ai/sdk'
import { NextResponse } from 'next/server'
import { applyRateLimit, withTimeout, logRateLimitViolation, getClientIP } from '@/lib/ratelimit'
import { enforceUsage, commitUsage } from '@/lib/usage'

export async function POST(request) {
  try {
    // ── RATE LIMITING & BOT PROTECTION ──────────────────────────────────────
    const rateLimitResult = await applyRateLimit(request, 'find-contact')

    if (!rateLimitResult.allowed) {
      await logRateLimitViolation(
        'find-contact',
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
    const gate = await enforceUsage('find_contact')
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error }, { status: gate.status })
    }

    // ── INPUT VALIDATION ────────────────────────────────────────────────────
    const formData       = await request.formData()
    const company_name   = formData.get('company_name')
    const job_title      = formData.get('job_title')
    const job_description = formData.get('job_description') || ''
    const user_background_text = formData.get('user_background') || ''
    const resumeFile     = formData.get('resume')
    const apply_url      = formData.get('apply_url') || ''

    // Validate required fields
    if (!company_name?.trim()) {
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
    if (user_background_text && user_background_text.length > 5000) {
      return NextResponse.json(
        { error: 'Background text too long. Maximum 5000 characters.' },
        { status: 400 }
      )
    }

    const client   = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    const SERP_KEY = process.env.SERPAPI_KEY

    // ── Step 1: Extract background from PDF if provided ────────────────────
    let userBackground = user_background_text

    if (resumeFile && resumeFile.size > 0) {
      const buffer = await resumeFile.arrayBuffer()
      const base64 = Buffer.from(buffer).toString('base64')

      // Wrap AI call with timeout (20 seconds)
      const bgResponse = await withTimeout(
        () => client.messages.create({
          model: 'claude-sonnet-4-6',
          max_tokens: 400,
          messages: [{
            role: 'user',
            content: [
              {
                type: 'document',
                source: { type: 'base64', media_type: 'application/pdf', data: base64 },
              },
              {
                type: 'text',
                text: 'Extract the most relevant professional background from this resume in 3-4 sentences. Focus on: current or most recent job title, years of experience, 2-3 key technical skills, and the single most impressive achievement. Be specific and concise.',
              },
            ],
          }],
        }),
        20000,
        'Resume processing timed out.'
      )
      userBackground = bgResponse.content[0].text
    }

    // ── Step 2: SERP searches ──────────────────────────────────────────────
    const queries = [
      `${company_name} recruiter OR "hiring manager" OR founder site:linkedin.com`,
      `${company_name} engineering hiring contact`,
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
    const extractResponse = await withTimeout(
      () => client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 1024,
        messages: [{
        role: 'user',
        content: `From these Google search results for "${company_name}", extract hiring contacts. Focus on: recruiters, hiring managers, engineering managers, founders, CTOs, VPs of Engineering.

Search results:
${JSON.stringify(allResults, null, 2)}

Return ONLY a JSON array, max 3 contacts, no markdown:
[
  {
    "name": "Full Name",
    "title": "Job Title",
    "linkedin_url": "https://linkedin.com/in/... or null",
    "email": "email@example.com or null",
    "confidence": "high|medium|low"
  }
]

If no relevant contacts found, return: []`,
        }],
      }),
      30000,
      'Contact extraction timed out.'
    )

    const extractRaw = extractResponse.content[0].text.trim()
      .replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim()

    let contacts = []
    try { contacts = JSON.parse(extractRaw) } catch { contacts = [] }

    if (!Array.isArray(contacts) || contacts.length === 0) {
      return NextResponse.json({ contacts: [], personalised: false })
    }

    // ── Step 4: Predict email formats ─────────────────────────────────────
    function getCompanyDomain(name, url) {
      if (url) {
        try { return new URL(url).hostname.replace('www.', '') } catch {}
      }
      return name.toLowerCase().replace(/[^a-z0-9]/g, '') + '.com'
    }

    function predictEmails(fullName, domain) {
      const parts = fullName.toLowerCase().trim().split(/\s+/)
      const first = parts[0] || ''
      const last  = parts[parts.length - 1] || ''
      const fi    = first[0] || ''
      if (!first || !domain) return []
      const candidates = [
        `${first}@${domain}`,
        `${first}.${last}@${domain}`,
        `${fi}${last}@${domain}`,
      ]
      return [...new Set(candidates)]
    }

    const domain = getCompanyDomain(company_name, apply_url)

    // ── Step 5: Generate messages for each contact ─────────────────────────
    function cleanMessage(text) {
      return text
        .replace(/—/g, ' ')
        .replace(/–/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .replace(/^\s*[-*]\s+/gm, '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/\*(.*?)\*/g, '$1')
        .trim()
    }

    const personalisationBlock = userBackground
      ? `Candidate background:
${userBackground}

Use this background to make the messages highly personalised:
- Reference 1-2 specific skills or experiences that directly match this role
- Make it clear why THIS candidate is a fit
- Pull out the most impressive or relevant achievement and lead with it
- Every sentence should feel written specifically for this person`
      : ''

    const messagesResults = await Promise.all(
      contacts.map(contact =>
        withTimeout(
          () => client.messages.create({
          model: 'claude-sonnet-4-6',
          max_tokens: 1024,
          system: 'You write brutally concise cold outreach messages. No em dashes, no hyphens as punctuation, no markdown, no corporate language, no filler phrases.',
          messages: [{
            role: 'user',
            content: `Write two outreach messages. Be brutally concise.

Contact: ${contact.name}, ${contact.title} at ${company_name}
Role I am interested in: ${job_title}
Company context: ${job_description.slice(0, 200)}
${personalisationBlock}

MESSAGE 1 - Cold Email:

Subject line rules:
- Under 8 words
- Specific and intriguing
- NOT just the job title
- Examples of good subjects:
  'Quick question about the ${job_title.split(' ').slice(-1)[0]} team'
  'Engineer who cut LLM costs by 40%'
  'Specific thing about their product'

Body rules:
- MAXIMUM 60 words total
- NO full name introduction
- NO resume dumping
- NO metrics unless they are extraordinary
- Structure:
  Line 1: One sharp observation about the company (something specific, not generic praise)
  Line 2: One sentence about yourself that creates curiosity — what you DO not who you ARE
  Line 3: One simple ask — 'Worth a quick chat?' or 'Open to connecting?'
- Sound like a smart person texting not writing a business letter
- NO sign off like 'Best' or 'Regards'
- Just end with the ask

MESSAGE 2 - LinkedIn Message:
- Maximum 200 characters
- Casual, direct
- One observation + one ask
- No Hi or Hello
- No full name
- Sound like a DM not a formal message

NEVER include:
- Full name in opening
- University name
- Specific metric percentages unless truly exceptional
- Phrases like 'I would love to'
- Words like 'genuinely', 'truly', 'really'
- Em dashes or hyphens as punctuation
- Multiple sentences about yourself

${userBackground ? 'Use the candidate background to craft ONE punchy line about their strongest relevant skill or achievement only.' : ''}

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
              subject: `${job_title} at ${company_name}`,
              body: `Hi ${contact.name},\n\nI came across the ${job_title} role at ${company_name} and it caught my attention.\n\nWould you have 15 minutes for a quick call?\n\nBest,\n[Your Name]`,
            },
            linkedin_message: `Saw the ${job_title} opening at ${company_name} and it looks like a great fit for my background. Would love to connect and hear more about the team.`,
          }))
      )
    )

    const result = contacts.map((contact, i) => ({
      ...contact,
      predicted_emails: predictEmails(contact.name, domain),
      messages: messagesResults[i],
    }))

    // Count this successful lookup against the user's monthly quota.
    await commitUsage(gate.userId, gate.feature, gate.uses)

    return NextResponse.json({ contacts: result, personalised: !!userBackground })
  } catch (err) {
    console.error('[find-contact] Error:', err)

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
