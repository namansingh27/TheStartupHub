import 'dotenv/config'
import axios from 'axios'
import { supabaseServer } from '../lib/supabase-server.js'

const GREENHOUSE_API = 'https://boards-api.greenhouse.io/v1/boards'
const LEVER_API = 'https://api.lever.co/v0/postings'

const COMPANIES = [
  'vercel',
  'brex',
  'planetscale',
  'figma',
  'airtable',
  'webflow',
  'mercury',
  'gusto',
  'lattice',
  'greenhouse',
  'mixpanel',
  'stripe',
  'coinbase',
  'robinhood',
  'instacart',
  'chime',
  'asana',
  'dropbox',
  'intercom',
  'amplitude',
  'scaleai',
  'hubspotjobs',
  'squarespace',
  'cloudflare',
  'datadog',
  'fastly',
  'twilio',
  'okta',
  'pagerduty',
  'doordashusa',
  'reddit',
  'airbnb',
  'pinterest',
  'lyft',
  'duolingo',
  'gitlab',
  'mongodb',
  'databricks',
  'snowflakecomputing',
]

const ASHBY_COMPANIES = [
  'linear',
  'notion',
  'rippling',
  'deel',
  'discord',
  'canva',
  'loom',
  'superhuman',
  'replit',
  'hex',
  'coda',
  'descript',
  'mercury',
  'ramp',
  'brex',
  'arc',
  'openai',
  'anthropic',
  'mistral',
  'perplexity',
]

const LEVER_COMPANIES = [
  'airbnb',
  'notion',
  'linear',
  'discord',
  'canva',
  'reddit',
  'lyft',
  'figma',
  'robinhood',
  'coinbase',
  'stripe',
  'rippling',
  'deel',
  'remote',
  'descript',
  'loom',
  'superhuman',
  'coda',
  'hex',
  'replit',
]

const NAME_OVERRIDES = {
  scaleai:     'Scale AI',
  openai:      'OpenAI',
  pagerduty:   'PagerDuty',
  planetscale: 'PlanetScale',
  hubspotjobs: 'HubSpot',
  squarespace: 'Squarespace',
  doordashusa: 'DoorDash',
  mongodb:     'MongoDB',
  gitlab:      'GitLab',
  datadog:     'Datadog',
  cloudflare:  'Cloudflare',
  mixpanel:    'Mixpanel',
  webflow:     'Webflow',
  airtable:    'Airtable',
  intercom:    'Intercom',
  amplitude:   'Amplitude',
  instacart:   'Instacart',
  robinhood:   'Robinhood',
  coinbase:    'Coinbase',
  dropbox:     'Dropbox',
  perplexity:  'Perplexity',
  mistral:     'Mistral AI',
  replit:      'Replit',
}

function slugToName(slug) {
  if (NAME_OVERRIDES[slug]) return NAME_OVERRIDES[slug]
  return slug
    .replace(/-\d+$/, '')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase())
}

function getJobType(title) {
  const t = title.toLowerCase()
  if (t.includes('internship') || t.includes('intern')) return 'internship'
  if (t.includes('contract') || t.includes('contractor')) return 'contract'
  if (t.includes('part-time') || t.includes('part time')) return 'part_time'
  if (t.includes('co-founder') || t.includes('cofounder')) return 'cofounder'
  return 'full_time'
}

function categoriseJob(title) {
  const t = title.toLowerCase()
  if (t.includes('engineer') || t.includes('developer') || t.includes('backend') || t.includes('frontend')) return 'engineering'
  if (t.includes('design') || t.includes('ux') || t.includes('ui')) return 'design'
  if (t.includes('product') || t.includes('pm')) return 'product'
  if (t.includes('growth') || t.includes('marketing') || t.includes('seo')) return 'growth'
  if (t.includes('operations') || t.includes('ops') || t.includes('finance')) return 'operations'
  return 'other'
}

async function fetchGreenhouseJobs(company) {
  const response = await axios.get(`${GREENHOUSE_API}/${company}/jobs`, {
    params: { content: true }
  })
  return response.data.jobs || []
}

async function fetchLeverJobs(company) {
  const slugVariations = [company, `${company}-2`, `${company}-inc`, `${company}-hq`]

  for (const slug of slugVariations) {
    try {
      const response = await axios.get(`${LEVER_API}/${slug}`, {
        params: { mode: 'json' }
      })
      const jobs = response.data || []
      if (jobs.length > 0) {
        console.log(`  ${company}: matched slug "${slug}" (${jobs.length} jobs)`)
        return jobs
      }
    } catch (err) {
      if (err.response?.status !== 404) throw err
    }
  }

  console.log(`  ${company}: no working slug found`)
  return []
}

async function saveGreenhouseJob(job, company) {
  const location = job.location?.name || ''
  const { error } = await supabaseServer
    .from('jobs')
    .upsert({
      title: job.title,
      company_name: slugToName(company),
      location,
      remote: location.toLowerCase().includes('remote'),
      apply_url: job.absolute_url,
      source: 'greenhouse',
      source_id: String(job.id),
      category: categoriseJob(job.title),
      job_type: getJobType(job.title),
      posted_at: job.updated_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'source,source_id' })

  if (error) {
    console.error(`  Error saving job "${job.title}" (${company}):`, error.message)
  }
}

async function saveLeverJob(job, company) {
  const location = job.categories?.location || job.workplaceType || ''
  const { error } = await supabaseServer
    .from('jobs')
    .upsert({
      title: job.text,
      company_name: slugToName(company),
      location,
      remote: location.toLowerCase().includes('remote'),
      apply_url: job.hostedUrl,
      source: 'lever',
      source_id: job.id,
      category: categoriseJob(job.text),
      job_type: getJobType(job.text),
      posted_at: job.createdAt ? new Date(job.createdAt).toISOString() : null,
    }, { onConflict: 'source,source_id' })

  if (error) {
    console.error(`  Error saving job "${job.text}" (${company}):`, error.message)
  }
}

function extractJSON(str, start) {
  let depth = 0, i = start, inString = false, escape = false
  for (; i < str.length; i++) {
    const ch = str[i]
    if (escape) { escape = false; continue }
    if (ch === '\\' && inString) { escape = true; continue }
    if (ch === '"') { inString = !inString; continue }
    if (!inString) {
      if (ch === '{' || ch === '[') depth++
      else if (ch === '}' || ch === ']') { if (--depth === 0) break }
    }
  }
  try { return JSON.parse(str.slice(start, i + 1)) } catch { return null }
}

async function fetchAshbyJobs(slug) {
  const response = await axios.get(`https://jobs.ashbyhq.com/${slug}`)
  const html = response.data
  const marker = 'window.__appData = '
  const markerIdx = html.indexOf(marker)
  if (markerIdx === -1) return { jobs: [], companyName: slugToName(slug) }
  const appData = extractJSON(html, markerIdx + marker.length)
  return {
    jobs: appData?.jobBoard?.jobPostings || [],
    companyName: appData?.organization?.name || slugToName(slug),
  }
}

async function saveAshbyJob(job, slug, companyName) {
  const location = job.locationName || ''
  const { error } = await supabaseServer
    .from('jobs')
    .upsert({
      title: job.title,
      company_name: companyName,
      location,
      remote: job.isRemote === true,
      apply_url: `https://jobs.ashbyhq.com/${slug}/${job.id}`,
      source: 'ashby',
      source_id: job.id,
      category: categoriseJob(job.title),
      job_type: getJobType(job.title),
      posted_at: job.publishedDate || null,
    }, { onConflict: 'source,source_id' })

  if (error) {
    console.error(`  Error saving job "${job.title}" (${slug}):`, error.message)
  }
}

async function runAshbyPipeline() {
  console.log('Starting Ashby pipeline...')
  let total = 0

  for (const slug of ASHBY_COMPANIES) {
    try {
      const { jobs, companyName } = await fetchAshbyJobs(slug)
      if (jobs.length > 0) {
        console.log(`  ${slug} (${companyName}): ${jobs.length} jobs`)
        for (const job of jobs) await saveAshbyJob(job, slug, companyName)
        total += jobs.length
      } else {
        console.log(`  ${slug}: 0 jobs (slug may be wrong)`)
      }
    } catch (err) {
      console.error(`  ${slug}: failed — ${err.message}`)
    }
  }

  console.log(`Ashby done: ${total} jobs from ${ASHBY_COMPANIES.length} companies.\n`)
  return total
}

async function runGreenhousePipeline() {
  console.log('Starting Greenhouse pipeline...')
  let total = 0

  for (const company of COMPANIES) {
    try {
      const jobs = await fetchGreenhouseJobs(company)
      console.log(`  ${company}: ${jobs.length} jobs`)
      for (const job of jobs) await saveGreenhouseJob(job, company)
      total += jobs.length
    } catch (err) {
      if (err.response?.status === 404) {
        console.log(`  ${company}: 404, retrying in 2s...`)
        await new Promise(resolve => setTimeout(resolve, 2000))
        try {
          const jobs = await fetchGreenhouseJobs(company)
          console.log(`  ${company}: ${jobs.length} jobs (retry succeeded)`)
          for (const job of jobs) await saveGreenhouseJob(job, company)
          total += jobs.length
        } catch (retryErr) {
          console.error(`  ${company}: failed — ${retryErr.message}`)
        }
      } else {
        console.error(`  ${company}: failed — ${err.message}`)
      }
    }
  }

  console.log(`Greenhouse done: ${total} jobs from ${COMPANIES.length} companies.\n`)
  return total
}

async function runLeverPipeline() {
  console.log('Starting Lever pipeline...')
  let total = 0

  for (const company of LEVER_COMPANIES) {
    try {
      const jobs = await fetchLeverJobs(company)
      console.log(`  ${company}: ${jobs.length} jobs`)
      for (const job of jobs) await saveLeverJob(job, company)
      total += jobs.length
    } catch (err) {
      console.error(`  ${company}: failed — ${err.message}`)
    }
  }

  console.log(`Lever done: ${total} jobs from ${LEVER_COMPANIES.length} companies.\n`)
  return total
}

async function main() {
  const ghTotal = await runGreenhousePipeline()
  const leverTotal = await runLeverPipeline()
  const ashbyTotal = await runAshbyPipeline()
  console.log(`All pipelines complete! Total jobs saved: ${ghTotal + leverTotal + ashbyTotal}`)
}

main()
