import Anthropic from '@anthropic-ai/sdk'
import { NextResponse } from 'next/server'
import { applyRateLimit, withTimeout, logRateLimitViolation, getClientIP } from '@/lib/ratelimit'
import { enforceUsage, commitUsage } from '@/lib/usage'

function cleanCoverLetter(text) {
  return text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*_]{2,}\s*$/gm, '')
    .replace(/^\s*-\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/^-+$/gm, '')
    .replace(/\[.*?\]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function POST(request) {
  try {
    // ── RATE LIMITING & BOT PROTECTION ──────────────────────────────────────
    const rateLimitResult = await applyRateLimit(request, 'cover-letter')

    if (!rateLimitResult.allowed) {
      await logRateLimitViolation(
        'cover-letter',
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
    const gate = await enforceUsage('cover_letter')
    if (!gate.ok) {
      return new Response(gate.error, {
        status: gate.status,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    }

    // ── INPUT VALIDATION ────────────────────────────────────────────────────
    const formData    = await request.formData()
    const pdfFile     = formData.get('pdf')
    const textInput   = formData.get('text')
    const title       = formData.get('title')       || 'this role'
    const companyName = formData.get('company_name') || 'the company'
    const description = formData.get('description')  || ''

    // Validate PDF size
    if (pdfFile && pdfFile.size > 10 * 1024 * 1024) {
      return new Response(
        'PDF file too large. Maximum size is 10MB.',
        { status: 400, headers: { 'Content-Type': 'text/plain' } }
      )
    }

    // Validate text length
    if (textInput && textInput.length > 5000) {
      return new Response(
        'Text description too long. Maximum 5000 characters.',
        { status: 400, headers: { 'Content-Type': 'text/plain' } }
      )
    }

    // Validate inputs exist
    if ((!pdfFile || pdfFile.size === 0) && !textInput?.trim()) {
      return new Response(
        'No resume or background provided.',
        { status: 400, headers: { 'Content-Type': 'text/plain' } }
      )
    }

    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

  const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

  const instructions = `Format as a proper business cover letter in plain text only.

IMPORTANT: Return plain text only. Absolutely no markdown formatting. No dashes (- or --), no hashtags (#), no asterisks (*), no underscores (_), no bullet points, no horizontal rules. Just clean plain text in proper business letter format.

Use exactly this structure:
${today}

Hiring Manager
${companyName}

Dear Hiring Manager,

[Paragraph 1: Why this specific company and role genuinely excites you — reference specifics from the job description]

[Paragraph 2: Your most relevant experience and concrete achievements from the resume/background]

[Paragraph 3: Confident, forward-looking call to action]

Sincerely,
[Candidate Name]

Additional requirements:
Under 250 words in the body paragraphs.
Do NOT start paragraph 1 with I am writing to apply.
Sound genuine and enthusiastic, not corporate or generic.
Pull specific achievements and skills from the resume.`

  let messageContent

  if (pdfFile && pdfFile.size > 0) {
    const base64 = Buffer.from(await pdfFile.arrayBuffer()).toString('base64')
    messageContent = [
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } },
      {
        type: 'text',
        text: `Write a cover letter for this role:\nCompany: ${companyName}\nRole: ${title}\nJob Description: ${description || 'Not provided'}\n\nUse the resume above to personalise the letter.\n\n${instructions}`,
      },
    ]
  } else {
    messageContent = `Write a cover letter for this role:\nCompany: ${companyName}\nRole: ${title}\nJob Description: ${description || 'Not provided'}\n\nCandidate background: ${textInput?.trim() || 'Not provided'}\n\n${instructions}`
  }

    // Wrap AI call with timeout (30 seconds)
    const response = await withTimeout(
      () => client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 1024,
        stream: false,
        system: 'You are an expert cover letter writer specialising in startup job applications. Write compelling, authentic cover letters that sound human and genuinely enthusiastic about the specific startup. IMPORTANT: Use plain text only — absolutely no markdown, no dashes, no asterisks, no hashtags, no bullet points.',
        messages: [{ role: 'user', content: messageContent }],
      }),
      30000,
      'Cover letter generation timed out. Please try again.'
    )

    const cleaned = cleanCoverLetter(response.content[0].text)

    // Count this successful generation against the user's monthly quota.
    await commitUsage(gate.userId, gate.feature, gate.uses)

    return new Response(cleaned, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  } catch (err) {
    console.error('[cover-letter] Error:', err)

    if (err.message.includes('timed out')) {
      return new Response(
        'Request timed out. Please try with a shorter resume.',
        { status: 504, headers: { 'Content-Type': 'text/plain' } }
      )
    }

    return new Response(
      'Failed to generate cover letter. Please try again.',
      { status: 500, headers: { 'Content-Type': 'text/plain' } }
    )
  }
}
