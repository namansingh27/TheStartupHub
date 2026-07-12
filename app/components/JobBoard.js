'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import CoverLetterModal from './CoverLetterModal'
import FindContactModal from './FindContactModal'
import UserMenu from './UserMenu'
import { useAuth } from './AuthProvider'
import { remainingFor } from '@/lib/features'

const CATEGORIES = [
  { label: 'All', value: null },
  { label: 'Engineering', value: 'engineering' },
  { label: 'Design', value: 'design' },
  { label: 'Product', value: 'product' },
  { label: 'Sales', value: 'sales' },
  { label: 'Data & Analytics', value: 'data' },
  { label: 'Growth', value: 'growth' },
  { label: 'People & HR', value: 'people' },
  { label: 'Customer Success', value: 'customer_success' },
  { label: 'Finance', value: 'finance' },
  { label: 'Legal', value: 'legal' },
  { label: 'Operations', value: 'operations' },
  { label: 'Other', value: 'other' },
]

const JOB_TYPES = [
  { label: 'All', value: null },
  { label: 'Full-time', value: 'full_time' },
  { label: 'Internship', value: 'internship' },
  { label: 'Contract', value: 'contract' },
  { label: 'Part-time', value: 'part_time' },
]

const LOCATIONS = [
  { label: 'All', value: null },
  { label: 'Remote Only', value: 'remote' },
  { label: 'San Francisco', value: 'san francisco' },
  { label: 'New York', value: 'new york' },
  { label: 'Seattle', value: 'seattle' },
  { label: 'Los Angeles', value: 'los angeles' },
  { label: 'Austin', value: 'austin' },
]

const STAGES = [
  { label: 'All',      value: null },
  { label: 'Pre-seed', value: 'pre_seed' },
  { label: 'Seed',     value: 'seed' },
  { label: 'Series A', value: 'series_a' },
  { label: 'Series B', value: 'series_b' },
  { label: 'Series C', value: 'series_c' },
]

const DATE_FILTERS = [
  { label: 'Any time',     value: null },
  { label: 'Last 24 hours', value: 1 },
  { label: 'Last 3 days',  value: 3 },
  { label: 'Last 7 days',  value: 7 },
  { label: 'Last 14 days', value: 14 },
  { label: 'Last 30 days', value: 30 },
]

const CATEGORY_COLORS = {
  engineering: 'bg-blue-100 text-blue-700',
  design: 'bg-purple-100 text-purple-700',
  product: 'bg-green-100 text-green-700',
  growth: 'bg-amber-100 text-amber-700',
  operations: 'bg-slate-100 text-slate-600',
  sales: 'bg-cyan-100 text-cyan-700',
  other: 'bg-zinc-100 text-zinc-600',
}

const SOURCE_INFO = {
  yc:           { label: 'YC',    cls: 'bg-orange-100 text-orange-700' },
  greenhouse:   { label: 'GH',    cls: 'bg-emerald-100 text-emerald-700' },
  ashby:        { label: 'Ashby', cls: 'bg-indigo-100 text-indigo-700' },
  ai_generated: { label: null,    cls: '' },
}

const PER_PAGE = 20

function isUSOrRemoteJob(location) {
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

const SOURCE_ORDER = ['greenhouse', 'ashby', 'yc', 'ai_generated']

function interleaveBySource(jobs) {
  // Sort all jobs globally newest-first
  const sorted = [...jobs].sort((a, b) => {
    const da = a.posted_at ? new Date(a.posted_at).getTime() : 0
    const db = b.posted_at ? new Date(b.posted_at).getTime() : 0
    return db - da
  })

  // Build per-source queues (inherit global date order)
  const buckets = new Map()
  for (const src of SOURCE_ORDER) buckets.set(src, [])
  for (const job of sorted) {
    const key = SOURCE_ORDER.includes(job.source) ? job.source : SOURCE_ORDER[0]
    buckets.get(key).push(job)
  }

  const queues = SOURCE_ORDER.map(src => buckets.get(src)).filter(q => q.length > 0)
  const ptrs   = new Array(queues.length).fill(0)
  const result = []
  let lastQ = -1, streak = 0
  const MAX_STREAK = 2  // max consecutive picks from the same source

  while (result.length < sorted.length) {
    let pick = -1, bestTime = -1

    // Pick the queue with the newest available job, skipping lastQ if streak limit hit
    for (let i = 0; i < queues.length; i++) {
      if (ptrs[i] >= queues[i].length) continue
      if (i === lastQ && streak >= MAX_STREAK) continue
      const t = queues[i][ptrs[i]].posted_at
        ? new Date(queues[i][ptrs[i]].posted_at).getTime() : 0
      if (t > bestTime) { bestTime = t; pick = i }
    }

    // All other sources exhausted — allow lastQ to continue
    if (pick === -1) {
      bestTime = -1
      for (let i = 0; i < queues.length; i++) {
        if (ptrs[i] >= queues[i].length) continue
        const t = queues[i][ptrs[i]].posted_at
          ? new Date(queues[i][ptrs[i]].posted_at).getTime() : 0
        if (t > bestTime) { bestTime = t; pick = i }
      }
    }

    if (pick === -1) break
    result.push(queues[pick][ptrs[pick]])
    ptrs[pick]++
    streak = pick === lastQ ? streak + 1 : 1
    lastQ  = pick
  }

  return result
}

export default function JobBoard({ jobs }) {
  const [search,     setSearch]     = useState('')
  const [category,   setCategory]   = useState(null)
  const [jobType,    setJobType]    = useState(null)
  const [location,   setLocation]   = useState(null)
  const [stage,      setStage]      = useState(null)
  const [dateFilter, setDateFilter] = useState(null)
  const [fromDate,   setFromDate]   = useState('')
  const [toDate,     setToDate]     = useState('')
  const [page,           setPage]           = useState(1)
  const [coverLetterJob,  setCoverLetterJob]  = useState(null)
  const [findContactJob,  setFindContactJob]  = useState(null)

  const { gate } = useAuth()

  function handleCoverLetter(job) { if (gate('cover_letter')) setCoverLetterJob(job) }
  function handleFindContact(job) { if (gate('find_contact')) setFindContactJob(job) }

  const usJobs = useMemo(() => {
    const base = jobs.filter(job => isUSOrRemoteJob(job.location))
    console.log('[StartupHub] Total jobs received:', jobs.length)
    console.log('[StartupHub] After removing international:', base.length)
    return base
  }, [jobs])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const cutoff     = dateFilter ? Date.now() - dateFilter * 86400_000 : null
    const customFrom = fromDate ? new Date(fromDate).getTime() : null
    const customTo   = toDate   ? new Date(toDate + 'T23:59:59').getTime() : null
    const useCustom  = customFrom !== null && customTo !== null

    const result = usJobs.filter(job => {
      const posted = job.posted_at ? new Date(job.posted_at).getTime() : 0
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
      if (category && job.category !== category) return false
      if (jobType  && job.job_type  !== jobType)  return false
      if (location === 'remote') {
        if (!job.remote) return false
      } else if (location) {
        if (!job.location?.toLowerCase().includes(location)) return false
      }
      if (stage && job.companies?.stage?.toLowerCase() !== stage) return false
      return true
    })
    console.log('[StartupHub] After all filters / pool before interleave:', result.length)
    return interleaveBySource(result)
  }, [usJobs, search, category, jobType, location, stage, dateFilter, fromDate, toDate])

  const totalPages = Math.ceil(filtered.length / PER_PAGE)
  const paginated  = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  function resetPage() { setPage(1) }
  function clearAll() {
    setSearch(''); setCategory(null); setJobType(null)
    setLocation(null); setStage(null); setDateFilter(null)
    setFromDate(''); setToDate(''); resetPage()
  }

  const customRangeActive = fromDate && toDate
  const hasFilters = search || category || jobType || location || stage || dateFilter !== null || customRangeActive

  return (
    <div className="min-h-screen bg-zinc-50">

      {/* ── Header ── */}
      <header className="bg-black border-b border-[#FF4D00]" style={{ borderBottomWidth: 1 }}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 flex justify-end items-center gap-2">
          <Link href="/ai-match"
            className="flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 rounded-lg text-white transition-colors hover:bg-orange-600"
            style={{ backgroundColor: '#FF4D00' }}>
            🤖 AI Match
          </Link>
          <Link href="/contact-finder"
            className="flex items-center gap-1.5 text-sm font-bold px-3 py-1.5 rounded-lg text-white transition-colors hover:bg-orange-600"
            style={{ backgroundColor: '#FF4D00' }}>
            🔍 Contact Finder
          </Link>
          <div className="w-px h-6 bg-white/15 mx-1" />
          <UserMenu />
        </div>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 text-center sm:text-left">

          {/* Logo */}
          <div className="inline-flex items-center gap-3 relative">
            {/* glow behind rocket */}
            <div
              className="absolute -inset-3 rounded-2xl pointer-events-none"
              style={{ background: 'radial-gradient(ellipse at 30% 50%, rgba(255,77,0,0.18) 0%, transparent 70%)' }}
            />

            {/* Rocket SVG */}
            <svg width="42" height="42" viewBox="0 0 42 42" fill="none" xmlns="http://www.w3.org/2000/svg" className="relative shrink-0">
              {/* exhaust flame */}
              <ellipse cx="21" cy="36" rx="4" ry="5" fill="#FF4D00" opacity="0.35"/>
              <ellipse cx="21" cy="35" rx="2.5" ry="3.5" fill="#FF4D00" opacity="0.6"/>
              {/* body */}
              <path d="M21 6 C21 6 12 14 12 24 L21 28 L30 24 C30 14 21 6 21 6Z" fill="#FF4D00"/>
              {/* window */}
              <circle cx="21" cy="19" r="3.5" fill="black" opacity="0.5"/>
              <circle cx="21" cy="19" r="2" fill="white" opacity="0.9"/>
              {/* left fin */}
              <path d="M12 24 L8 30 L14 28 Z" fill="#FF4D00" opacity="0.75"/>
              {/* right fin */}
              <path d="M30 24 L34 30 L28 28 Z" fill="#FF4D00" opacity="0.75"/>
            </svg>

            {/* Wordmark */}
            <h1 className="relative text-4xl sm:text-5xl font-black tracking-tight leading-none">
              <span className="text-white">Startup</span>
              <span style={{ color: '#FF4D00' }}>Hub</span>
            </h1>
          </div>

          {/* Tagline */}
          <p className="mt-5 text-lg sm:text-xl font-semibold text-zinc-200 max-w-xl leading-snug mx-auto sm:mx-0">
            Where the next generation of tech talent meets the{' '}
            <span style={{ color: '#FF4D00' }}>world's most ambitious startups</span>
          </p>

          {/* Subtext */}
          <p className="mt-2 text-sm text-zinc-500">
            <span className="font-bold text-zinc-400">{usJobs.length.toLocaleString()}</span>
            {' '}US &amp; Remote roles across YC, Series A &amp; top-tier startups
          </p>

        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Search ── */}
        <div className="relative mb-6">
          <svg
            className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-400 pointer-events-none"
            fill="none" stroke="currentColor" viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search by job title or company..."
            value={search}
            onChange={e => { setSearch(e.target.value); resetPage() }}
            className="w-full pl-12 pr-5 py-4 text-base text-black border-2 border-zinc-200 rounded-xl
              focus:outline-none focus:border-[#FF4D00] bg-white shadow-sm
              placeholder-zinc-400 transition-colors"
          />
        </div>

        {/* ── Filter panel ── */}
        <div className="bg-white rounded-xl border-2 border-zinc-100 p-5 mb-6 space-y-4">
          <FilterRow label="Category" options={CATEGORIES} value={category}
            onChange={v => { setCategory(v); resetPage() }} />
          <FilterRow label="Type"     options={JOB_TYPES}  value={jobType}
            onChange={v => { setJobType(v);  resetPage() }} />
          <FilterRow label="Location" options={LOCATIONS}  value={location}
            onChange={v => { setLocation(v); resetPage() }} />
          <FilterRow label="Stage"    options={STAGES}       value={stage}
            onChange={v => { setStage(v);      resetPage() }} />
          <FilterRow label="Posted"   options={DATE_FILTERS} value={customRangeActive ? null : dateFilter}
            onChange={v => { setDateFilter(v); setFromDate(''); setToDate(''); resetPage() }} />

          {/* ── Custom date range ── */}
          <div className="flex items-center gap-4">
            <span className="text-xs font-black text-zinc-400 uppercase tracking-widest w-20 shrink-0">
              Range
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={e => { setFromDate(e.target.value); setDateFilter(null); resetPage() }}
                className="text-xs text-black bg-white border border-zinc-200 rounded-lg px-3 py-1.5
                  focus:outline-none focus:border-[#FF4D00] transition-colors [color-scheme:light]"
              />
              <span className="text-zinc-400 font-bold text-xs">—</span>
              <input
                type="date"
                value={toDate}
                onChange={e => { setToDate(e.target.value); setDateFilter(null); resetPage() }}
                className="text-xs text-black bg-white border border-zinc-200 rounded-lg px-3 py-1.5
                  focus:outline-none focus:border-[#FF4D00] transition-colors [color-scheme:light]"
              />
              {customRangeActive && (
                <button
                  onClick={() => { setFromDate(''); setToDate(''); setDateFilter(30); resetPage() }}
                  className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-[#FF4D00] text-white hover:bg-orange-600 transition-colors"
                >
                  Custom range
                  <span className="text-white/80 font-black">×</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── Results bar ── */}
        <div className="flex items-center justify-between mb-5">
          <p className="text-sm font-medium text-zinc-500">
            <span className="font-black text-zinc-900">{filtered.length.toLocaleString()}</span>
            {' '}jobs found
            {customRangeActive ? (
              <span className="text-zinc-400"> from {fromDate} to {toDate}</span>
            ) : dateFilter ? (
              <span className="text-zinc-400">
                {dateFilter === 1 ? ' in the last 24 hours' : ` in the last ${dateFilter} days`}
              </span>
            ) : null}
            {search.trim() && (
              <span className="text-zinc-400"> for &ldquo;{search.trim()}&rdquo;</span>
            )}
          </p>
          {hasFilters && (
            <button onClick={clearAll}
              className="text-xs font-bold text-[#FF4D00] hover:underline">
              Clear all filters
            </button>
          )}
        </div>

        {/* ── Job grid ── */}
        {paginated.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
            {paginated.map(job => <JobCard key={job.id} job={job} onCoverLetter={() => handleCoverLetter(job)} onFindContact={() => handleFindContact(job)} />)}
          </div>
        ) : (
          <div className="text-center py-24">
            <p className="text-5xl mb-4">🔍</p>
            <p className="text-lg font-black text-zinc-700">No jobs found</p>
            <p className="text-sm text-zinc-400 mt-1">Try adjusting your search or filters</p>
          </div>
        )}

        {/* ── Pagination ── */}
        {totalPages > 1 && (
          <div className="mt-4 mb-8 flex flex-col items-center gap-4">

            {/* Range summary */}
            <p className="text-xs font-medium text-zinc-400">
              Showing{' '}
              <span className="text-zinc-600 font-bold">
                {((page - 1) * PER_PAGE + 1).toLocaleString()}–{Math.min(page * PER_PAGE, filtered.length).toLocaleString()}
              </span>
              {' '}of{' '}
              <span className="text-zinc-600 font-bold">{filtered.length.toLocaleString()}</span>
              {' '}results
            </p>

            {/* Controls */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-5 py-2.5 rounded-lg font-bold text-sm text-white transition-colors
                  disabled:bg-zinc-300 disabled:cursor-not-allowed
                  enabled:hover:bg-orange-600"
                style={{ backgroundColor: page === 1 ? undefined : '#FF4D00' }}
              >
                ← Prev
              </button>

              <span className="px-5 py-2.5 rounded-lg bg-black text-xs font-bold text-white whitespace-nowrap">
                Page <span className="text-[#FF4D00]">{page}</span> of {totalPages}
              </span>

              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-5 py-2.5 rounded-lg font-bold text-sm text-white transition-colors
                  disabled:bg-zinc-300 disabled:cursor-not-allowed
                  enabled:hover:bg-orange-600"
                style={{ backgroundColor: page === totalPages ? undefined : '#FF4D00' }}
              >
                Next →
              </button>
            </div>

          </div>
        )}
      </div>

      {coverLetterJob && (
        <CoverLetterModal job={coverLetterJob} onClose={() => setCoverLetterJob(null)} />
      )}
      {findContactJob && (
        <FindContactModal job={findContactJob} onClose={() => setFindContactJob(null)} />
      )}
    </div>
  )
}

function FilterRow({ label, options, value, onChange }) {
  return (
    <div className="flex items-start gap-4">
      <span className="text-xs font-black text-zinc-400 uppercase tracking-widest pt-1.5 w-20 shrink-0">
        {label}
      </span>
      <div className="flex flex-wrap gap-2">
        {options.map(opt => (
          <button
            key={opt.label}
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1 rounded-full text-xs font-bold border-2 transition-all ${
              value === opt.value
                ? 'bg-[#FF4D00] text-white border-[#FF4D00]'
                : 'bg-white text-zinc-600 border-zinc-200 hover:border-[#FF4D00] hover:text-[#FF4D00]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}

const VAGUE_LOCATIONS = new Set(['in-office', 'hybrid', 'on-site', 'onsite', 'on site', 'office'])

const LOGO_COLORS = ['#FF4D00', '#7F77DD', '#1D9E75', '#F0997B', '#5DCAA5', '#EF9F27', '#378ADD', '#D4537E']

function logoColor(name) {
  return LOGO_COLORS[name.charCodeAt(0) % LOGO_COLORS.length]
}

function cleanTitle(title) {
  return (title || '').replace(' ; ', ' - ').replace('; ', ' - ')
}

function CompanyLogo({ logoUrl, companyName }) {
  const [failed, setFailed] = useState(false)
  const initial = companyName.charAt(0).toUpperCase()
  const color   = logoColor(companyName)

  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt={companyName}
        className="w-5 h-5 rounded-full object-cover shrink-0"
        onError={() => setFailed(true)}
      />
    )
  }
  return (
    <div
      className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
      style={{ backgroundColor: color }}
    >
      {initial}
    </div>
  )
}

// Renders the "(N remaining)" / "Upgrade for more" suffix on a gated button.
function UsageSuffix({ featureKey }) {
  const { user, profile } = useAuth()
  if (!user || profile?.plan === 'pro') return null
  const remaining = remainingFor(profile, featureKey)
  if (remaining <= 0) {
    return <span className="block text-[10px] font-black text-red-500 leading-tight">Upgrade for more</span>
  }
  return (
    <span className="block text-[10px] font-bold text-zinc-400 leading-tight">
      {remaining} remaining
    </span>
  )
}

function JobCard({ job, onCoverLetter, onFindContact }) {
  const companyName = job.company_name || job.companies?.name || '—'
  const logoUrl     = job.companies?.logo_url
  const batch       = job.companies?.batch
  const catCls  = CATEGORY_COLORS[job.category] || CATEGORY_COLORS.other
  const src     = SOURCE_INFO[job.source] || { label: job.source, cls: 'bg-zinc-100 text-zinc-600' }
  const posted  = job.posted_at
    ? new Date(job.posted_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : null
  const showLocation = job.location && !VAGUE_LOCATIONS.has(job.location.toLowerCase().trim())

  return (
    <div className="group bg-white rounded-xl border-2 border-zinc-100 p-5
      hover:border-[#FF4D00] hover:shadow-lg transition-all flex flex-col gap-3">

      {/* Title + Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-bold text-gray-900 text-base leading-snug break-words
            group-hover:text-[#FF4D00] transition-colors">
            {cleanTitle(job.title)}
          </h3>
          <div className="flex items-center gap-1.5 mt-0.5">
            <CompanyLogo logoUrl={logoUrl} companyName={companyName} />
            <p className="text-zinc-500 text-xs font-semibold truncate">{companyName}</p>
          </div>
        </div>
        <div className="flex flex-wrap shrink-0 gap-2">
          <button
            onClick={onCoverLetter}
            className="px-4 py-1.5 text-xs font-black rounded-lg border-2 border-[#FF4D00]
              text-[#FF4D00] hover:bg-orange-50 active:scale-95 transition-all whitespace-nowrap text-center"
          >
            ✨ Cover Letter
            <UsageSuffix featureKey="cover_letter" />
          </button>
          <button
            onClick={onFindContact}
            className="px-4 py-1.5 text-xs font-black rounded-lg border-2 border-[#FF4D00]
              text-[#FF4D00] hover:bg-orange-50 active:scale-95 transition-all whitespace-nowrap text-center"
          >
            🔍 Find Contact
            <UsageSuffix featureKey="find_contact" />
          </button>
          <a
            href={job.apply_url}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 bg-[#FF4D00] text-white text-xs font-black
              rounded-lg hover:bg-orange-600 active:scale-95 transition-all whitespace-nowrap"
          >
            {job.source === 'ai_generated' ? 'View on YC →' : 'Apply →'}
          </a>
        </div>
      </div>

      {/* Location */}
      {showLocation && (
        <p className="text-zinc-400 text-xs flex items-center gap-1">
          <span>📍</span>
          <span className="truncate">{job.location}</span>
        </p>
      )}

      {/* Badges */}
      <div className="flex flex-wrap items-center gap-1.5 mt-auto">
        {job.category && (
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${catCls}`}>
            {job.category.charAt(0).toUpperCase() + job.category.slice(1)}
          </span>
        )}
        {job.job_type && job.job_type !== 'full_time' && (
          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600">
            {job.job_type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
          </span>
        )}
        {job.remote && (
          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-700">
            Remote
          </span>
        )}
        {batch && (
          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">
            YC {batch}
          </span>
        )}
        {job.source === 'ai_generated' ? (
          <span
            title="This role was predicted by Claude AI based on the company description. It may not be an active posting — click View Careers to check the company's careers page."
            className="text-xs font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 cursor-default"
          >
            ✨ AI
          </span>
        ) : (
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${src.cls}`}>
            {src.label}
          </span>
        )}

        {posted && (
          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-zinc-50 text-zinc-400 ml-auto">
            {posted}
          </span>
        )}
      </div>
    </div>
  )
}
