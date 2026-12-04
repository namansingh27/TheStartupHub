// Server-only: loads the job list from Supabase, keeps it in memory, and answers
// filtered + paginated queries so the browser only ever receives one page of jobs.
import { supabase } from './supabase'
import { isUSOrRemoteJob } from './job-filters'

export const PER_PAGE = 20

const BATCH = 1000
const CONCURRENCY = 6
const CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour, matches the pipeline cadence closely enough

// Only the columns JobBoard and its modals read.
const JOB_COLUMNS = 'id, title, company_name, location, remote, category, job_type, description, apply_url, source, posted_at, companies(name, stage, logo_url, batch)'

function baseQuery(columns, options) {
  return supabase.from('jobs').select(columns, options).neq('title', 'General Application')
}

async function fetchAllJobs() {
  const { count, error: countError } = await baseQuery('id', { count: 'exact', head: true })
  if (countError) throw new Error(`Failed to count jobs: ${countError.message}`)

  const offsets = []
  for (let from = 0; from < (count ?? 0); from += BATCH) offsets.push(from)

  const batches = new Array(offsets.length)
  let next = 0
  async function worker() {
    while (next < offsets.length) {
      const i = next++
      const from = offsets[i]
      const { data, error } = await baseQuery(JOB_COLUMNS)
        .order('posted_at', { ascending: false })
        .order('id', { ascending: true }) // stable order so ranges don't overlap or skip
        .range(from, from + BATCH - 1)
      // Throw rather than return a partial list, so an outage never looks like "no jobs".
      if (error) throw new Error(`Failed to fetch jobs (from=${from}): ${error.message}`)
      batches[i] = data
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, offsets.length) }, worker))

  const all = batches.flat().filter(job => isUSOrRemoteJob(job.location))
  console.log(`[jobs] loaded ${all.length} US/remote jobs (db count ${count})`)
  return all
}

// Per-instance cache. Concurrent callers share one in-flight load; a failed load
// keeps serving the previous list if there is one.
let cache = { jobs: null, loadedAt: 0 }
let inflight = null

async function getAllJobs() {
  const fresh = cache.jobs && Date.now() - cache.loadedAt < CACHE_TTL_MS
  if (fresh) return cache.jobs

  if (!inflight) {
    inflight = fetchAllJobs()
      .then(jobs => { cache = { jobs, loadedAt: Date.now() }; return jobs })
      .finally(() => { inflight = null })
  }

  if (cache.jobs) {
    // Stale: refresh in the background, answer from the old list now.
    inflight.catch(err => console.error('[jobs] background refresh failed:', err.message))
    return cache.jobs
  }
  return inflight
}

const SOURCE_ORDER = ['greenhouse', 'ashby', 'yc', 'ai_generated']

const time = job => (job.posted_at ? new Date(job.posted_at).getTime() : 0)

// Newest-first, but never more than MAX_STREAK jobs in a row from the same source.
function interleaveBySource(jobs) {
  const sorted = [...jobs].sort((a, b) => time(b) - time(a))

  const buckets = new Map(SOURCE_ORDER.map(src => [src, []]))
  for (const job of sorted) {
    const key = SOURCE_ORDER.includes(job.source) ? job.source : SOURCE_ORDER[0]
    buckets.get(key).push(job)
  }

  const queues = SOURCE_ORDER.map(src => buckets.get(src)).filter(q => q.length > 0)
  const ptrs   = new Array(queues.length).fill(0)
  const result = []
  let lastQ = -1, streak = 0
  const MAX_STREAK = 2

  const newest = (skipQ) => {
    let pick = -1, best = -1
    for (let i = 0; i < queues.length; i++) {
      if (ptrs[i] >= queues[i].length || i === skipQ) continue
      const t = time(queues[i][ptrs[i]])
      if (t > best) { best = t; pick = i }
    }
    return pick
  }

  while (result.length < sorted.length) {
    let pick = newest(streak >= MAX_STREAK ? lastQ : -1)
    if (pick === -1) pick = newest(-1) // every other source is exhausted
    if (pick === -1) break
    result.push(queues[pick][ptrs[pick]++])
    streak = pick === lastQ ? streak + 1 : 1
    lastQ  = pick
  }
  return result
}

// The interleaved order depends only on which jobs match, so cache it per filter
// combination; paging through results is then just a slice.
const resultCache = new Map()
const RESULT_CACHE_MAX = 200

function filterJobs(jobs, f) {
  const q = (f.search || '').trim().toLowerCase()
  const now = Date.now()
  const cutoff     = f.days ? now - f.days * 86400_000 : null
  const customFrom = f.from ? new Date(f.from).getTime() : null
  const customTo   = f.to   ? new Date(f.to + 'T23:59:59').getTime() : null
  const useCustom  = customFrom !== null && customTo !== null

  return jobs.filter(job => {
    const posted = time(job)
    if (useCustom) {
      if (posted < customFrom || posted > customTo) return false
    } else if (cutoff) {
      if (posted < cutoff) return false
    }
    if (q) {
      const title   = job.title?.toLowerCase() || ''
      const company = (job.company_name || job.companies?.name || '').toLowerCase()
      if (!title.includes(q) && !company.includes(q)) return false
    }
    if (f.category && job.category !== f.category) return false
    if (f.type     && job.job_type !== f.type)     return false
    if (f.location === 'remote') {
      if (!job.remote) return false
    } else if (f.location) {
      if (!job.location?.toLowerCase().includes(f.location)) return false
    }
    if (f.stage && job.companies?.stage?.toLowerCase() !== f.stage) return false
    return true
  })
}

const FILTER_KEYS = ['search', 'category', 'type', 'location', 'stage', 'days', 'from', 'to']

// Turns URLSearchParams (or a plain object) into a clean filter object.
export function parseFilters(params) {
  const get = k => (typeof params.get === 'function' ? params.get(k) : params[k]) || null
  const f = {}
  for (const k of FILTER_KEYS) {
    const v = get(k)
    if (v) f[k] = k === 'search' ? v.slice(0, 100) : v
  }
  if (f.days) {
    const days = Number(f.days)
    if (Number.isFinite(days) && days > 0) f.days = days
    else delete f.days
  }
  if (f.search) f.search = f.search.trim().toLowerCase()
  if (!f.search) delete f.search
  // A custom range only applies when both ends are set.
  if (!(f.from && f.to)) { delete f.from; delete f.to }
  const page = Math.max(1, parseInt(get('page'), 10) || 1)
  return { filters: f, page }
}

export async function queryJobs({ filters = {}, page = 1 } = {}) {
  const jobs = await getAllJobs()

  // "Last N days" moves with the clock, so bucket the key by hour.
  const key = JSON.stringify([cache.loadedAt, Math.floor(Date.now() / 3600_000), filters])
  let matches = resultCache.get(key)
  if (!matches) {
    matches = interleaveBySource(filterJobs(jobs, filters))
    if (resultCache.size >= RESULT_CACHE_MAX) resultCache.delete(resultCache.keys().next().value)
    resultCache.set(key, matches)
  }

  const total = matches.length
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE))
  const current = Math.min(page, totalPages)
  return {
    jobs: matches.slice((current - 1) * PER_PAGE, current * PER_PAGE),
    total,
    totalAll: jobs.length,
    page: current,
    totalPages,
  }
}
