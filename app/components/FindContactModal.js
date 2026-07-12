'use client'

import { useState, useEffect, useRef } from 'react'
import { useAuth } from './AuthProvider'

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

const CONFIDENCE_CLS = {
  high:   'bg-green-100 text-green-700',
  medium: 'bg-amber-100 text-amber-700',
  low:    'bg-zinc-100 text-zinc-500',
}

export default function FindContactModal({ job, onClose }) {
  const { refreshProfile, openUpgrade, openAuth } = useAuth()
  const [phase,        setPhase]        = useState('form')
  const [formExpanded, setFormExpanded] = useState(true)
  const [background,   setBackground]   = useState('')
  const [resumeFile,   setResumeFile]   = useState(null)
  const [resumeName,   setResumeName]   = useState('')
  const [dragOver,     setDragOver]     = useState(false)
  const [loadingStep,  setLoadingStep]  = useState('')
  const [contacts,     setContacts]     = useState(null)
  const [personalised, setPersonalised] = useState(false)
  const [error,        setError]        = useState('')
  const [activeTabs,   setActiveTabs]   = useState({})
  const [copied,       setCopied]       = useState(null)
  const [copiedEmail,  setCopiedEmail]  = useState(null)
  const fileInputRef = useRef(null)

  const companyName  = job.company_name || job.companies?.name || 'the company'
  const hasBackground = !!(resumeFile || background.trim())

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function handleFileInput(e) {
    const file = e.target.files?.[0]
    if (file && file.type === 'application/pdf') {
      setResumeFile(file); setResumeName(file.name); setBackground('')
    }
  }

  function handleDrop(e) {
    e.preventDefault(); setDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file && file.type === 'application/pdf') {
      setResumeFile(file); setResumeName(file.name); setBackground('')
    }
  }

  async function search() {
    setPhase('searching'); setContacts(null); setError('')

    const steps = resumeFile
      ? [
          { ms: 0,     text: 'Reading your resume...' },
          { ms: 3000,  text: 'Searching Google...' },
          { ms: 7000,  text: 'Analysing results with AI...' },
          { ms: 12000, text: 'Writing personalised messages...' },
        ]
      : [
          { ms: 0,    text: hasBackground ? 'Searching Google...' : `Finding contacts at ${companyName}...` },
          { ms: 4000, text: 'Analysing results with AI...' },
          { ms: 9000, text: 'Writing personalised messages...' },
        ]

    const timers = steps.map(({ ms, text }) => setTimeout(() => setLoadingStep(text), ms))

    try {
      const formData = new FormData()
      formData.append('company_name',    companyName)
      formData.append('job_title',       job.title)
      formData.append('job_description', job.description || '')
      formData.append('apply_url',       job.apply_url || '')
      if (background.trim()) formData.append('user_background', background.trim())
      if (resumeFile)        formData.append('resume', resumeFile)

      const res  = await fetch('/api/find-contact', { method: 'POST', body: formData })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 401) { onClose(); openAuth('Sign up free to use AI features', 'signup'); return }
        if (res.status === 403) { onClose(); openUpgrade(data.error); return }
        throw new Error(data.error || 'Search failed')
      }

      setContacts(data.contacts || [])
      setPersonalised(data.personalised || false)
      const tabs = {}
      ;(data.contacts || []).forEach((_, i) => { tabs[i] = 'email' })
      setActiveTabs(tabs)
      setPhase('results')
      refreshProfile()
    } catch (err) {
      setError(err.message)
      setPhase('results')
    } finally {
      timers.forEach(clearTimeout)
      setLoadingStep('')
    }
  }

  async function copyText(text, key) {
    await navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(null), 2000)
  }

  async function copyEmail(email, key) {
    await navigator.clipboard.writeText(email)
    setCopiedEmail(key)
    setTimeout(() => setCopiedEmail(null), 2000)
  }

  function setTab(i, tab) { setActiveTabs(t => ({ ...t, [i]: tab })) }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-zinc-100 shrink-0">
          <div className="min-w-0">
            <h2 className="font-black text-zinc-900 text-lg">Contact Discovery</h2>
            <p className="text-sm text-zinc-500 mt-0.5 truncate">{job.title} · {companyName}</p>
          </div>
          <button onClick={onClose}
            className="shrink-0 text-zinc-400 hover:text-zinc-700 text-xl font-bold transition-colors">
            ✕
          </button>
        </div>

        {/* ── Body ── */}
        <div className="flex-1 overflow-y-auto px-6 py-6 min-h-0">

          {/* ── Form ── */}
          {phase === 'form' && (
            <div>
              <div className="mb-5 border border-zinc-100 rounded-xl overflow-hidden">
                <button
                  onClick={() => setFormExpanded(v => !v)}
                  className="w-full flex items-center justify-between gap-2 px-4 py-3 bg-zinc-50 hover:bg-zinc-100 transition-colors text-left"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-zinc-800">✨ Personalise your outreach</span>
                    <span className="text-xs text-zinc-400 font-normal">(optional — makes messages much better)</span>
                  </div>
                  <span className={`text-zinc-400 text-xs transition-transform duration-200 ${formExpanded ? 'rotate-180' : ''}`}>▼</span>
                </button>

                {formExpanded && (
                  <div className="p-4 space-y-3">
                    <div
                      onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                      onDragLeave={() => setDragOver(false)}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors ${
                        dragOver ? 'border-[#FF4D00] bg-orange-50' : 'border-zinc-200 hover:border-zinc-300 bg-white'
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
                          Drop your resume here{' '}
                          <span className="font-semibold text-zinc-600">or click to upload</span>{' '}
                          <span className="text-xs">(PDF)</span>
                        </p>
                      )}
                    </div>

                    {!resumeFile && (
                      <>
                        <p className="text-xs text-center text-zinc-400">— or briefly describe yourself —</p>
                        <textarea
                          value={background}
                          onChange={e => setBackground(e.target.value)}
                          placeholder="e.g. Senior engineer, 5 years React, led teams of 8, previously at Stripe..."
                          className="w-full text-sm text-black border border-zinc-200 rounded-lg px-3 py-2.5 resize-none focus:outline-none focus:border-[#FF4D00] placeholder-zinc-400 transition-colors"
                          rows={2}
                        />
                      </>
                    )}

                    {!hasBackground && (
                      <p className="text-xs text-zinc-400 text-center">
                        Skip to get generic messages — adding your background makes them 10× better
                      </p>
                    )}
                  </div>
                )}
              </div>

              <button
                onClick={search}
                className="w-full py-3 text-sm font-black rounded-xl text-white transition-colors hover:bg-orange-600"
                style={{ backgroundColor: '#FF4D00' }}
              >
                {hasBackground ? '✨ Find Contacts & Personalise' : 'Find Contacts →'}
              </button>
            </div>
          )}

          {/* ── Loading ── */}
          {phase === 'searching' && (
            <div className="text-center py-14">
              <svg className="animate-spin w-9 h-9 mx-auto mb-5" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="#e4e4e7" strokeWidth="3"/>
                <path d="M12 2a10 10 0 0 1 10 10" stroke="#FF4D00" strokeWidth="3" strokeLinecap="round"/>
              </svg>
              <p className="font-black text-zinc-800">{loadingStep}</p>
              <p className="text-sm text-zinc-400 mt-1.5">
                {hasBackground ? 'Crafting personalised messages for you...' : `Searching for contacts at ${companyName}…`}
              </p>
            </div>
          )}

          {/* ── Results ── */}
          {phase === 'results' && (
            <>
              {error && (
                <div className="text-center py-10">
                  <p className="font-semibold text-red-500 mb-4">{error}</p>
                  <button onClick={() => setPhase('form')}
                    className="px-5 py-2 text-sm font-bold text-white rounded-lg hover:bg-orange-600 transition-colors"
                    style={{ backgroundColor: '#FF4D00' }}>
                    Try Again
                  </button>
                </div>
              )}

              {!error && contacts && contacts.length === 0 && (
                <div className="text-center py-10">
                  <p className="text-lg font-black text-zinc-800 mb-2">No public contacts found</p>
                  <p className="text-sm text-zinc-500 mb-6 max-w-sm mx-auto">
                    No hiring contacts found for {companyName}. Try searching LinkedIn directly.
                  </p>
                  <a
                    href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(companyName + ' recruiter hiring')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block px-5 py-2.5 text-sm font-bold text-white rounded-lg hover:bg-orange-600 transition-colors"
                    style={{ backgroundColor: '#FF4D00' }}
                  >
                    Search on LinkedIn →
                  </a>
                </div>
              )}

              {!error && contacts && contacts.length > 0 && (
                <div className="space-y-4">
                  {contacts.map((contact, i) => {
                    const tab = activeTabs[i] ?? 'email'
                    return (
                      <div key={i} className="border-2 border-zinc-100 rounded-xl p-5 hover:border-orange-200 transition-colors">
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div>
                            <p className="font-black text-zinc-900 text-base">{contact.name}</p>
                            <p className="text-sm font-semibold text-zinc-500 mt-0.5">{contact.title}</p>
                          </div>
                          <span className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${CONFIDENCE_CLS[contact.confidence] || CONFIDENCE_CLS.low}`}>
                            {contact.confidence} confidence
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-2 mb-4">
                          {contact.linkedin_url && (
                            <a href={contact.linkedin_url} target="_blank" rel="noopener noreferrer"
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors">
                              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
                              </svg>
                              LinkedIn Profile
                            </a>
                          )}
                          {contact.email && (
                            <span className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-zinc-100 text-zinc-700">
                              ✉ {contact.email}
                            </span>
                          )}
                        </div>

                        {/* Predicted emails */}
                        {contact.predicted_emails?.length > 0 && (
                          <div className="mb-4">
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
                            <p className="text-xs text-zinc-400 mb-2">
                              {contact.confidence === 'high'   ? 'Email formats are likely accurate.' :
                               contact.confidence === 'medium' ? 'Verify on LinkedIn before sending.' :
                                                                 'Confirm on LinkedIn first.'}
                            </p>
                            <div className="space-y-1.5">
                              {contact.predicted_emails.map((email, ei) => {
                                const emailKey = `${i}-${ei}`
                                const rowCls =
                                  contact.confidence === 'high'   ? 'border border-zinc-300 text-zinc-800' :
                                  contact.confidence === 'medium' ? 'border border-dashed border-zinc-300 text-zinc-500' :
                                                                    'border border-dotted border-zinc-200 text-zinc-400'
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
                                        title="Copy email"
                                      >
                                        {copiedEmail === emailKey ? '✓' : '📋'}
                                      </button>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                            <p className="text-xs text-zinc-400 italic mt-2">
                              ⚠️ These are predicted formats, not verified. Try each one or confirm via LinkedIn.
                            </p>
                          </div>
                        )}

                        {contact.messages && (
                          <>
                            <div className="flex items-center border-b border-zinc-200 mb-3">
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
                              {personalised && (
                                <span className="text-xs font-bold text-purple-600 bg-purple-50 px-2 py-0.5 rounded-full ml-2 shrink-0">
                                  ✨ Personalised
                                </span>
                              )}
                            </div>

                            {tab === 'email' ? (
                              <div>
                                {contact.messages.cold_email?.subject && (
                                  <p className="text-xs font-bold text-zinc-500 mb-2">
                                    Subject:{' '}
                                    <span className="font-semibold text-zinc-800">
                                      {contact.messages.cold_email.subject}
                                    </span>
                                  </p>
                                )}
                                <div className="bg-zinc-50 border border-zinc-100 rounded-lg px-4 py-3 text-sm text-zinc-700 whitespace-pre-wrap leading-relaxed break-words">
                                  {cleanMessage(contact.messages.cold_email?.body)}
                                </div>
                                <button
                                  onClick={() => copyText(
                                    `Subject: ${contact.messages.cold_email?.subject}\n\n${cleanMessage(contact.messages.cold_email?.body)}`,
                                    `${i}-email`
                                  )}
                                  className="mt-2 text-xs font-bold text-[#FF4D00] hover:underline"
                                >
                                  {copied === `${i}-email` ? '✓ Copied!' : '📋 Copy email'}
                                </button>
                              </div>
                            ) : (() => {
                              const liMsg = cleanMessage(contact.messages.linkedin_message)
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
                                    <span className={`text-xs font-medium ${liMsg.length > 300 ? 'text-red-500' : 'text-zinc-400'}`}>
                                      {liMsg.length}/300
                                    </span>
                                  </div>
                                </div>
                              )
                            })()}
                          </>
                        )}
                      </div>
                    )
                  })}

                  <button
                    onClick={() => setPhase('form')}
                    className="w-full py-3 text-sm font-bold rounded-xl border-2 border-[#FF4D00] text-[#FF4D00] hover:bg-orange-50 transition-colors"
                  >
                    Find More Contacts
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
