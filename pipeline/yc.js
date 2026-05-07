import 'dotenv/config'
import axios from 'axios'
import { supabaseServer } from '../lib/supabase-server.js'

const YC_API = 'https://api.ycombinator.com/v0.1'
const MAX_PAGES = 5

async function fetchYCCompanies() {
  console.log('Fetching YC companies...')

  const companies = []
  let page = 1

  while (page <= MAX_PAGES) {
    console.log(`Fetching page ${page}...`)
    const response = await axios.get(`${YC_API}/companies`, {
      params: { page, per_page: 100 }
    })
    const batch = response.data.companies || []
    if (batch.length === 0) break
    companies.push(...batch)
    page++
  }

  return companies
}

function determineStage(company) {
  const batch    = company.batch    || ''
  const teamSize = company.teamSize || 0
  if (batch.startsWith('P'))  return 'pre_seed'
  if (teamSize <= 5)           return 'pre_seed'
  if (teamSize <= 15)          return 'seed'
  if (teamSize <= 50)          return 'series_a'
  if (teamSize <= 150)         return 'series_b'
  if (teamSize > 150)          return 'series_c'
  return 'seed'
}

async function saveCompany(company) {
  const { data, error } = await supabaseServer
    .from('companies')
    .upsert({
      name: company.name,
      slug: company.slug,
      website: company.website,
      description: company.one_liner || company.long_description,
      logo_url: company.smallLogoUrl,
      location: company.location,
      batch: company.batch,
      is_yc: true,
      stage: determineStage(company),
      startup_score: 80,
      verified: true,
    }, { onConflict: 'name' })
    .select()
    .single()

  if (error) {
    console.error(`Error saving company ${company.name}:`, error.message)
    return null
  }
  return data
}

async function saveGeneralApplicationJob(company, companyId) {
  const applyUrl = `https://www.ycombinator.com/companies/${company.slug}`
  const { error } = await supabaseServer
    .from('jobs')
    .upsert({
      company_id: companyId,
      company_name: company.name,
      title: 'General Application',
      description: company.one_liner || company.long_description,
      location: company.location,
      remote: false,
      apply_url: applyUrl,
      source: 'yc',
      source_id: `yc-general-${company.id}`,
      category: 'other',
      posted_at: new Date().toISOString(),
    }, { onConflict: 'source,source_id' })

  if (error) {
    console.error(`Error saving job for ${company.name}:`, error.message)
  }
}

async function runYCPipeline() {
  console.log('Starting YC pipeline...')

  try {
    const companies = await fetchYCCompanies()
    const active = companies.filter(c => c.status === 'Active')
    console.log(`Found ${companies.length} companies, ${active.length} active`)

    let count = 0
    for (const company of active) {
      const saved = await saveCompany(company)
      if (!saved) continue

      await saveGeneralApplicationJob(company, saved.id)

      count++
      if (count % 50 === 0) {
        console.log(`Progress: ${count}/${active.length} companies saved`)
      }
    }

    console.log(`YC pipeline complete! Saved ${count} companies.`)
  } catch (err) {
    console.error('Pipeline error:', err.message)
    console.error(err.response?.data)
  }
}

runYCPipeline()
