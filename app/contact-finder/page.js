'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import UserMenu from '../components/UserMenu'
import { useAuth } from '../components/AuthProvider'
import { remainingFor } from '@/lib/features'

const CONFIDENCE_CLS = {
  high:   'bg-green-100 text-green-700',
  medium: 'bg-amber-100 text-amber-700',
  low:    'bg-zinc-100 text-zinc-500',
}

function cleanMessage(text) {
  if (!text) return ''
  return text
    .replace(/—/g, ' ').replace(/–/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .trim()
}

const LOADING_STEPS = [
  { ms: 0,     text: (c) => `Searching Google for contacts at ${c}...` },
  { ms: 4000,  text: ()  => 'Analysing search results...' },
  { ms: 8000,  text: ()  => 'Verifying LinkedIn profiles...' },
  { ms: 13000, text: ()  => 'Writing personalised outreach messages...' },
]

export default function ContactFinderPage() {
  const { user, profile, gate, refreshProfile, openUpgrade, openAuth } = useAuth()
  const [company,      setCompany]      = useState('')
  const [role,         setRole]         = useState('')
  const [background,   setBackground]   = useState('')
  const [resumeFile,   setResumeFile]   = useState(null)
  const [resumeName,   setResumeName]   = useState('')
  const [dragOver,     setDragOver]     = useState(false)
  const [loading,      setLoading]      = useState(false)
  const [loadingStep,  setLoadingStep]  = useState('')
  const [results,      setResults]      = useState(null)
  const [error,        setError]        = useState('')
  const [activeTabs,   setActiveTabs]   = useState({})
  const [copied,       setCopied]       = useState(null)
  const [copiedEmail,  setCopiedEmail]  = useState(null)
  const [recentSearches, setRecentSearches] = useState([])
  const fileInputRef = useRef(null)

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('cf_recent') || '[]')
      setRecentSearches(stored)
    } catch {}
  }, [])

  function saveRecentSearch(name) {
    try {
      const prev = JSON.parse(localStorage.getItem('cf_recent') || '[]')
      const next = [name, ...prev.filter(s => s !== name)].slice(0, 3)
      localStorage.setItem('cf_recent', JSON.stringify(next))
      setRecentSearches(next)
    } catch {}
  }

  function handleFileInput(e) {
    const f = e.target.files?.[0]
    if (f && f.type === 'application/pdf') {
      setResumeFile(f); setResumeName(f.name); setBackground('')
    }
  }

  function handleDrop(e) {
    e.preventDefault(); setDragOver(false)
    const f = e.dataTransfer.files?.[0]
    if (f && f.type === 'application/pdf') {
      setResumeFile(f); setResumeName(f.name); setBackground('')
    }
  }

  async function handleSubmit() {
    if (!company.trim()) { setError('Please enter a company name or website.'); return }
    if (!gate('contact_finder')) return
    setError(''); setLoading(true); setResults(null)

    const timers = LOADING_STEPS.map(({ ms, text }) =>
      setTimeout(() => setLoadingStep(text(company.trim())), ms)
    )

    try {
      const fd = new FormData()
      fd.append('company',    company.trim())
      fd.append('role',       role.trim())
      fd.append('background', background.trim())
      if (resumeFile) fd.append('resume', resumeFile)

      const res  = await fetch('/api/contact-finder', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 401) { openAuth('Sign up free to use AI features', 'signup'); return }
        if (res.status === 403) { openUpgrade(data.error); return }
        throw new Error(data.error || 'Search failed')
      }

      saveRecentSearch(data.company || company.trim())
      setResults(data)
      const tabs = {}
      ;(data.contacts || []).forEach((_, i) => { tabs[i] = 'email' })
      setActiveTabs(tabs)
      refreshProfile()
    } catch (err) {
      setError(err.message)
    } finally {
      timers.forEach(clearTimeout)
      setLoading(false); setLoadingStep('')
    }
  }

  async function copyText(text, key) {
    await navigator.clipboard.writeText(text)
    setCopied(key); setTimeout(() => setCopied(null), 2000)
  }

  async function copyEmail(email, key) {
    await navigator.clipboard.writeText(email)
    setCopiedEmail(key); setTimeout(() => setCopiedEmail(null), 2000)
  }

  function setTab(i, tab) { setActiveTabs(t => ({ ...t, [i]: tab })) }

  function reset() {
    setResults(null); setError('')
    setCompany(''); setRole(''); setBackground('')
    setResumeFile(null); setResumeName('')
  }

  return (
    <div className="min-h-screen bg-zinc-50 font-sans">

      {/* ── Header ── */}
      <header className="bg-black border-b border-[#FF4D00]" style={{ borderBottomWidth: 1 }}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-3 group">
            <svg width="34" height="34" viewBox="0 0 42 42" fill="none">
              <ellipse cx="21" cy="36" rx="4"   ry="5"   fill="#FF4D00" opacity="0.35"/>
              <ellipse cx="21" cy="35" rx="2.5" ry="3.5" fill="#FF4D00" opacity="0.6"/>
              <path d="M21 6 C21 6 12 14 12 24 L21 28 L30 24 C30 14 21 6 21 6Z" fill="#FF4D00"/>
              <circle cx="21" cy="19" r="3.5" fill="black" opacity="0.5"/>
              <circle cx="21" cy="19" r="2"   fill="white" opacity="0.9"/>
              <path d="M12 24 L8 30 L14 28 Z"  fill="#FF4D00" opacity="0.75"/>
              <path d="M30 24 L34 30 L28 28 Z" fill="#FF4D00" opacity="0.75"/>
            </svg>
            <span className="text-2xl font-black tracking-tight leading-none">
              <span className="text-white">Startup</span>
              <span style={{ color: '#FF4D00' }}>Hub</span>
            </span>
          </Link>

          <nav className="flex items-center gap-2">
            <Link href="/"
              className="text-zinc-400 hover:text-white text-sm font-semibold px-3 py-1.5 rounded-lg transition-colors">
              Browse Jobs
            </Link>
            <Link href="/ai-match"
              className="text-zinc-400 hover:text-white text-sm font-semibold px-3 py-1.5 rounded-lg transition-colors">
              🤖 AI Match
            </Link>
            <Link href="/contact-finder"
              className="text-sm font-bold px-3 py-1.5 rounded-lg transition-colors text-white"
              style={{ backgroundColor: '#FF4D00' }}>
              🔍 Contact Finder
            </Link>
            <div className="w-px h-6 bg-white/15 mx-1" />
            <UserMenu />
          </nav>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">

        {/* ── Hero ── */}
        {!results && !loading && (
          <div className="text-center mb-10">
            <h1 className="text-4xl sm:text-5xl font-black text-zinc-900 tracking-tight">
              Find anyone at{' '}
              <span style={{ color: '#FF4D00' }}>any company</span>
            </h1>
            <p className="mt-3 text-lg text-zinc-500 max-w-xl mx-auto">
              Enter a company and role — we'll find the right person to reach out to
              and write your personalised outreach message
            </p>
          </div>
        )}

        {/* ── Form ── */}
        {!results && !loading && (
          <div className="bg-white rounded-2xl border-2 border-zinc-100 p-6 sm:p-8">

            {/* Recent searches */}
            {recentSearches.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap mb-5">
                <span className="text-xs text-zinc-400 font-semibold">Recent:</span>
                {recentSearches.map(s => (
                  <button
                    key={s}
                    onClick={() => setCompany(s)}
                    className="text-xs font-bold px-2.5 py-1 rounded-full bg-zinc-100 text-zinc-600 hover:bg-orange-50 hover:text-[#FF4D00] transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-4">
              {/* Company */}
              <div>
                <label className="block text-xs font-black text-zinc-500 uppercase tracking-widest mb-1.5">
                  Company name or website <span className="text-[#FF4D00]">*</span>
                </label>
                <input
                  type="text"
                  value={company}
                  onChange={e => setCompany(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                  placeholder="e.g. Stripe, openai.com, linear.app"
                  className="w-full text-sm text-black border-2 border-zinc-200 rounded-xl px-4 py-3
                    focus:outline-none focus:border-[#FF4D00] placeholder-zinc-400 transition-colors"
                />
              </div>

              {/* Role */}
              <div>
                <label className="block text-xs font-black text-zinc-500 uppercase tracking-widest mb-1.5">
                  Role you are interested in
                  <span className="text-zinc-400 font-normal normal-case tracking-normal ml-1">(optional)</span>
                </label>
                <input
                  type="text"
                  value={role}
                  onChange={e => setRole(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                  placeholder="e.g. Software Engineer, Product Manager"
                  className="w-full text-sm text-black border-2 border-zinc-200 rounded-xl px-4 py-3
                    focus:outline-none focus:border-[#FF4D00] placeholder-zinc-400 transition-colors"
                />
              </div>

              {/* Background */}
              <div>
                <label className="block text-xs font-black text-zinc-500 uppercase tracking-widest mb-1.5">
                  Your background
                  <span className="text-zinc-400 font-normal normal-case tracking-normal ml-1">(for personalised messages)</span>
                </label>
                <textarea
                  value={background}
                  onChange={e => { setBackground(e.target.value); if (e.target.value) { setResumeFile(null); setResumeName('') } }}
                  placeholder="e.g. 4 years React experience, previously at Series A fintech startup..."
                  rows={3}
                  className="w-full text-sm text-black border-2 border-zinc-200 rounded-xl px-4 py-3
                    focus:outline-none focus:border-[#FF4D00] placeholder-zinc-400 resize-none transition-colors"
                />
              </div>

              {/* PDF upload */}
              <div
                onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${
                  dragOver ? 'border-[#FF4D00] bg-orange-50' : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <input ref={fileInputRef} type="file" accept=".pdf" className="hidden" onChange={handleFileInput} />
                {resumeFile ? (
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-sm font-semibold text-zinc-700">📄 {resumeName}</span>
                    <button
                      onClick={e => { e.stopPropagation(); setResumeFile(null); setResumeName('') }}
                      className="text-xs text-zinc-400 hover:text-red-500 font-bold transition-colors"
                    >✕</button>
                  </div>
                ) : (
                  <p className="text-sm text-zinc-400">
                    Or drop your resume PDF here{' '}
                    <span className="font-semibold text-zinc-600">for smarter messages</span>
                  </p>
                )}
              </div>
            </div>

            {error && (
              <p className="mt-4 text-sm font-semibold text-red-500 text-center">{error}</p>
            )}

            <button
              onClick={handleSubmit}
              className="mt-6 w-full py-3.5 text-white font-black text-base rounded-xl transition-all hover:bg-orange-600 active:scale-95"
              style={{ backgroundColor: '#FF4D00' }}
            >
              Find Contacts →
            </button>
            {user && profile?.plan !== 'pro' && (
              <p className={`mt-3 text-center text-xs font-bold ${remainingFor(profile, 'contact_finder') <= 0 ? 'text-red-500' : 'text-zinc-400'}`}>
                {remainingFor(profile, 'contact_finder') <= 0
                  ? 'No free searches left this month — upgrade for more'
                  : `${remainingFor(profile, 'contact_finder')} free ${remainingFor(profile, 'contact_finder') === 1 ? 'search' : 'searches'} remaining this month`}
              </p>
            )}
            {!user && (
              <p className="mt-3 text-center text-xs font-semibold text-zinc-400">Sign up free to get 2 contact searches a month</p>
            )}
          </div>
        )}

        {/* ── Loading ── */}
        {loading && (
          <div className="bg-white rounded-2xl border-2 border-zinc-100 p-12 text-center">
            <svg className="animate-spin w-10 h-10 mx-auto mb-5" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="10" stroke="#e4e4e7" strokeWidth="3"/>
              <path d="M12 2a10 10 0 0 1 10 10" stroke="#FF4D00" strokeWidth="3" strokeLinecap="round"/>
            </svg>
            <p className="text-lg font-black text-zinc-900">{loadingStep}</p>
            <p className="text-sm text-zinc-400 mt-2">This takes about 15 seconds…</p>
          </div>
        )}

        {/* ── Results ── */}
        {results && (
          <div>
            {/* Results header */}
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-2xl font-black text-zinc-900">
                  {results.contacts.length > 0
                    ? <>Found <span style={{ color: '#FF4D00' }}>{results.contacts.length}</span> contact{results.contacts.length !== 1 ? 's' : ''} at {results.company}</>
                    : `No contacts found at ${results.company}`
                  }
                </h2>
                {results.personalised && (
                  <p className="text-sm text-purple-600 font-semibold mt-0.5">✨ Messages personalised to your background</p>
                )}
              </div>
              <button
                onClick={reset}
                className="text-sm font-bold text-zinc-500 hover:text-zinc-800 transition-colors shrink-0"
              >
                ← Search again
              </button>
            </div>

            {/* No contacts fallback */}
            {results.contacts.length === 0 && (
              <div className="bg-white rounded-xl border-2 border-zinc-100 p-10 text-center">
                <p className="text-zinc-500 mb-5 max-w-sm mx-auto text-sm">
                  No public contacts found. Try searching LinkedIn directly for {results.company} employees.
                </p>
                <a
                  href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(results.company + ' recruiter hiring')}`}
                  target="_blank" rel="noopener noreferrer"
                  className="inline-block px-5 py-2.5 text-sm font-bold text-white rounded-lg hover:bg-orange-600 transition-colors"
                  style={{ backgroundColor: '#FF4D00' }}
                >
                  Search on LinkedIn →
                </a>
              </div>
            )}

            {/* Contact cards */}
            <div className="space-y-5">
              {results.contacts.map((contact, i) => {
                const tab = activeTabs[i] ?? 'email'
                return (
                  <div key={i} className="bg-white rounded-xl border-2 border-zinc-100 p-6 hover:border-orange-200 transition-colors">

                    {/* Name + confidence */}
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div>
                        <p className="font-black text-zinc-900 text-lg">{contact.name}</p>
                        <p className="text-sm font-semibold text-zinc-500 mt-0.5">{contact.title}</p>
                      </div>
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${CONFIDENCE_CLS[contact.confidence] || CONFIDENCE_CLS.low}`}>
                        {contact.confidence} confidence
                      </span>
                    </div>

                    {/* LinkedIn — verified vs unverified */}
                    <div className="mb-4 flex items-center gap-2 flex-wrap">
                      {contact.linkedin_url && contact.linkedin_verified ? (
                        <>
                          <a href={contact.linkedin_url} target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors">
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
                            </svg>
                            LinkedIn Profile
                          </a>
                          <span className="text-xs font-bold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                            ✓ Verified
                          </span>
                        </>
                      ) : (
                        <>
                          <a
                            href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(contact.name + ' ' + results.company)}`}
                            target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-zinc-100 text-zinc-600 hover:bg-zinc-200 transition-colors"
                          >
                            🔍 Search LinkedIn
                          </a>
                          <span className="text-xs text-zinc-400">
                            Profile not verified — search manually to confirm
                          </span>
                        </>
                      )}
                    </div>

                    {/* Predicted emails */}
                    {contact.predicted_emails?.length > 0 && (
                      <div className="mb-5 p-4 bg-zinc-50 rounded-xl border border-zinc-100">
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="text-xs font-bold text-zinc-700">Predicted email formats</span>
                          <span
                            title="We generate these from the contact's name and company domain. The most common format for startups is firstname@company.com"
                            className="text-zinc-400 cursor-help text-xs select-none"
                          >ℹ</span>
                          <span className={`ml-auto text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            contact.confidence === 'high'   ? 'bg-green-100 text-green-700' :
                            contact.confidence === 'medium' ? 'bg-amber-100 text-amber-700' :
                                                              'bg-zinc-100 text-zinc-500'
                          }`}>
                            {contact.confidence === 'high'   ? '✓ High confidence contact' :
                             contact.confidence === 'medium' ? '~ Medium confidence' :
                                                               '? Low confidence'}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 mb-2.5">
                          {contact.confidence === 'high'   ? 'Email formats are likely accurate.' :
                           contact.confidence === 'medium' ? 'Verify on LinkedIn before sending.' :
                                                             'Confirm on LinkedIn first.'}
                        </p>
                        <div className="space-y-1.5">
                          {contact.predicted_emails.map((email, ei) => {
                            const emailKey = `${i}-${ei}`
                            const rowCls =
                              contact.confidence === 'high'   ? 'border border-zinc-300 text-zinc-800 bg-white' :
                              contact.confidence === 'medium' ? 'border border-dashed border-zinc-300 text-zinc-500 bg-white' :
                                                                'border border-dotted border-zinc-200 text-zinc-400 bg-white'
                            return (
                              <div key={ei} className={`relative flex items-center justify-between rounded-lg px-3 py-1.5 ${rowCls}`}>
                                <span className="font-mono text-xs">{email}</span>
                                <div className="relative flex items-center shrink-0 ml-2">
                                  {copiedEmail === emailKey && (
                                    <span className="absolute right-5 bottom-5 text-xs bg-zinc-800 text-white px-2 py-1 rounded whitespace-nowrap z-10">
                                      Copied! Predicted format, not verified.
                                    </span>
                                  )}
                                  <button
                                    onClick={() => copyEmail(email, emailKey)}
                                    className="text-zinc-400 hover:text-zinc-700 transition-colors text-xs"
                                  >
                                    {copiedEmail === emailKey ? '✓' : '📋'}
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                        <p className="text-xs text-zinc-400 italic mt-2">
                          ⚠️ Predicted formats, not verified. Try each one or confirm via LinkedIn.
                        </p>
                      </div>
                    )}

                    {/* Message tabs */}
                    <div className="flex items-center border-b border-zinc-200 mb-4">
                      <div className="flex flex-1">
                        {[['email', 'Cold Email'], ['linkedin', 'LinkedIn Message']].map(([val, label]) => (
                          <button key={val} onClick={() => setTab(i, val)}
                            className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors ${
                              tab === val
                                ? 'border-[#FF4D00] text-[#FF4D00]'
                                : 'border-transparent text-zinc-500 hover:text-zinc-700'
                            }`}>
                            {label}
                          </button>
                        ))}
                      </div>
                      {results.personalised && (
                        <span className="text-xs font-bold text-purple-600 bg-purple-50 px-2 py-0.5 rounded-full ml-2 shrink-0">
                          ✨ Personalised
                        </span>
                      )}
                    </div>

                    {tab === 'email' ? (
                      <div>
                        {contact.cold_email?.subject && (
                          <p className="text-xs font-bold text-zinc-500 mb-2">
                            Subject:{' '}
                            <span className="font-semibold text-zinc-800">{contact.cold_email.subject}</span>
                          </p>
                        )}
                        <div className="bg-zinc-50 border border-zinc-100 rounded-lg px-4 py-3 text-sm text-zinc-700 whitespace-pre-wrap leading-relaxed break-words">
                          {cleanMessage(contact.cold_email?.body)}
                        </div>
                        <button
                          onClick={() => copyText(
                            `Subject: ${contact.cold_email?.subject}\n\n${cleanMessage(contact.cold_email?.body)}`,
                            `${i}-email`
                          )}
                          className="mt-2 text-xs font-bold text-[#FF4D00] hover:underline"
                        >
                          {copied === `${i}-email` ? '✓ Copied!' : '📋 Copy email'}
                        </button>
                      </div>
                    ) : (() => {
                      const liMsg = cleanMessage(contact.linkedin_message)
                      return (
                        <div>
                          <div className="bg-zinc-50 border border-zinc-100 rounded-lg px-4 py-3 text-sm text-zinc-700 whitespace-pre-wrap leading-relaxed break-words">
                            {liMsg}
                          </div>
                          <div className="flex items-center justify-between mt-2">
                            <button onClick={() => copyText(liMsg, `${i}-li`)}
                              className="text-xs font-bold text-[#FF4D00] hover:underline">
                              {copied === `${i}-li` ? '✓ Copied!' : '📋 Copy message'}
                            </button>
                            <span className={`text-xs font-medium ${liMsg.length > 250 ? 'text-red-500' : 'text-zinc-400'}`}>
                              {liMsg.length}/250
                            </span>
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                )
              })}
            </div>

            {/* Search again */}
            {results.contacts.length > 0 && (
              <div className="mt-8 text-center">
                <button
                  onClick={reset}
                  className="px-8 py-3 text-sm font-bold rounded-xl border-2 border-[#FF4D00] text-[#FF4D00] hover:bg-orange-50 transition-colors"
                >
                  Search another company →
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
