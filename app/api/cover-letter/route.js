import Anthropic from '@anthropic-ai/sdk'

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
  const formData    = await request.formData()
  const pdfFile     = formData.get('pdf')
  const textInput   = formData.get('text')
  const title       = formData.get('title')       || 'this role'
  const companyName = formData.get('company_name') || 'the company'
  const description = formData.get('description')  || ''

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

  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    stream: false,
    system: 'You are an expert cover letter writer specialising in startup job applications. Write compelling, authentic cover letters that sound human and genuinely enthusiastic about the specific startup. IMPORTANT: Use plain text only — absolutely no markdown, no dashes, no asterisks, no hashtags, no bullet points.',
    messages: [{ role: 'user', content: messageContent }],
  })

  const cleaned = cleanCoverLetter(response.content[0].text)

  return new Response(cleaned, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
