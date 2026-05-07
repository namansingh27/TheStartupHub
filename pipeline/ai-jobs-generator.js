import 'dotenv/config'
import Anthropic from '@anthropic-ai/sdk'
import { supabaseServer } from '../lib/supabase-server.js'

const client = new Anthropic()

async function processCompany(company) {
  try {
    const { data: existingJobs } = await supabaseServer
      .from('jobs')
      .select('id')
      .eq('company_id', company.id)
      .neq('source', 'ai_generated')
      .limit(1)

    if (existingJobs && existingJobs.length > 0) {
      console.log(`Skipping ${company.name} - has real jobs`)
      return 0
    }

    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 800,
      messages: [{
        role: 'user',
        content: `You are a startup hiring expert.

This YC startup:
Name: ${company.name}
Description: ${company.description}

Generate exactly 4 realistic job openings this startup would likely be hiring for right now.

Return ONLY a raw JSON array, no markdown, no backticks, no explanation:
[
  {
    "title": "Senior Backend Engineer",
    "category": "engineering",
    "job_type": "full_time",
    "location": "San Francisco, CA",
    "remote": true,
    "description": "2 sentence description of the role"
  }
]

Rules:
- Mix of engineering, product, growth, sales roles
- Titles must be specific and realistic
- Location should be: Remote, San Francisco CA, New York NY, or Austin TX
- remote should be true for Remote locations
- Description should mention the company's specific product/domain
- Do NOT use General Application as a title`,
      }],
    })

    const jobs = JSON.parse(response.content[0].text)
    const applyUrl = company.slug
      ? `https://www.ycombinator.com/companies/${company.slug}`
      : 'https://www.workatastartup.com'

    for (const job of jobs) {
      const { error } = await supabaseServer
        .from('jobs')
        .upsert({
          company_id: company.id,
          company_name: company.name,
          title: job.title,
          description: job.description,
          location: job.location,
          remote: job.remote,
          category: job.category,
          job_type: job.job_type,
          apply_url: applyUrl,
          source: 'ai_generated',
          source_id: `ai-${company.id}-${job.title.toLowerCase().replace(/\s+/g, '-')}`,
          posted_at: new Date().toISOString(),
        }, { onConflict: 'source,source_id' })

      if (error) {
        console.error(`Error saving job "${job.title}" for ${company.name}:`, error.message)
      }
    }

    return jobs.length
  } catch (err) {
    console.error(`Failed for ${company.name}:`, err.message)
    return 0
  }
}

async function runAIJobGenerator() {
  console.log('Starting AI Job Generator...')

  // Delete General Application placeholders left by yc.js
  const { error: delError } = await supabaseServer
    .from('jobs')
    .delete()
    .eq('title', 'General Application')
  if (delError) {
    console.error('Error deleting General Application jobs:', delError.message)
  } else {
    console.log('Deleted all General Application placeholders')
  }

  const { data: companies, error } = await supabaseServer
    .from('companies')
    .select('id, name, description, website, location, slug')
    .eq('is_yc', true)

  if (error) {
    console.error('Error fetching YC companies:', error.message)
    return
  }

  console.log(`Found ${companies.length} YC companies`)

  let totalJobs = 0
  let processedCompanies = 0
  const batchSize = 5

  for (let i = 0; i < companies.length; i += batchSize) {
    const batch = companies.slice(i, i + batchSize)
    const counts = await Promise.all(batch.map(processCompany))
    totalJobs += counts.reduce((a, b) => a + b, 0)
    processedCompanies += batch.length
    console.log(`Processed ${Math.min(i + batchSize, companies.length)}/${companies.length} companies`)
    if (i + batchSize < companies.length) {
      await new Promise(r => setTimeout(r, 1000))
    }
  }

  console.log(`AI Job Generator complete! Generated ${totalJobs} jobs for ${processedCompanies} companies`)
}

runAIJobGenerator()
