'use client'

import { useState, useRef } from 'react'
import Link from 'next/link'
import UserMenu from '../components/UserMenu'
import { useAuth } from '../components/AuthProvider'
import { remainingFor } from '@/lib/features'

function MatchScoreRing({ score }) {
  const r = 22
  const circ = 2 * Math.PI * r
  const fill = circ - (score / 100) * circ
  return (
    <div className="relative w-16 h-16 shrink-0">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 52 52">
        <circle cx="26" cy="26" r={r} fill="none" stroke="#f4f4f5" strokeWidth="4" />
        <circle
          cx="26" cy="26" r={r} fill="none"
          stroke="#FF4D00" strokeWidth="4"
          strokeDasharray={circ}
          strokeDashoffset={fill}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-black text-zinc-900">
        {score}%
      </span>
    </div>
  )
}

export default function AIMatchPage() {
  const { user, profile, gate, refreshProfile, openUpgrade, openAuth } = useAuth()
  const [file,       setFile]       = useState(null)
  const [text,       setText]       = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [loading,    setLoading]    = useState(false)
  const [loadingMsg, setLoadingMsg] = useState('')
  const [matches,    setMatches]    = useState(null)
  const [error,      setError]      = useState('')
  const fileRef = useRef()

  function handleDrop(e) {
    e.preventDefault()
    setIsDragging(false)
    const f = e.dataTransfer.files[0]
    if (f?.type === 'application/pdf') { setFile(f); setError('') }
    else setError('Please upload a PDF file.')
  }

  function handleFileInput(e) {
    const f = e.target.files[0]
    if (f) { setFile(f); setError('') }
  }

  async function handleSubmit() {
    if (!file && !text.trim()) {
      setError('Upload a resume or describe your background below.')
      return
    }
    if (!gate('ai_match')) return

    setLoading(true); setMatches(null); setError('')
    setLoadingMsg(file ? 'Reading your resume…' : 'Analysing your background…')

    const fd = new FormData()
    if (file)        fd.append('pdf',  file)
    if (text.trim()) fd.append('text', text.trim())

    try {
      await new Promise(r => setTimeout(r, 1200))
      setLoadingMsg('Claude is finding your best matches…')
      const res  = await fetch('/api/ai-match', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 401) { openAuth('Sign up free to use AI features', 'signup'); return }
        if (res.status === 403) { openUpgrade(data.error); return }
        throw new Error(data.error || 'Something went wrong.')
      }
      setMatches(data.matches)
      refreshProfile()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false); setLoadingMsg('')
    }
  }

  const aiMatchRemaining = remainingFor(profile, 'ai_match')
  const showRemaining = user && profile?.plan !== 'pro'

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
              className="text-sm font-bold px-3 py-1.5 rounded-lg transition-colors text-white"
              style={{ backgroundColor: '#FF4D00' }}>
              🤖 AI Match
            </Link>
            <Link href="/contact-finder"
              className="text-zinc-400 hover:text-white text-sm font-semibold px-3 py-1.5 rounded-lg transition-colors">
              🔍 Contact Finder
            </Link>
            <div className="w-px h-6 bg-white/15 mx-1" />
            <UserMenu />
          </nav>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">

        {/* ── Hero ── */}
        <div className="text-center mb-10">
          <h1 className="text-4xl sm:text-5xl font-black text-zinc-900 tracking-tight">
            Find your <span style={{ color: '#FF4D00' }}>perfect</span> startup role
          </h1>
          <p className="mt-3 text-lg text-zinc-500 max-w-xl mx-auto">
            Upload your resume and the StartupHub AI will find your best matches from 3,500+ startup jobs
          </p>
        </div>

        {/* ── Input section ── */}
        {!matches && !loading && (
          <div className="bg-white rounded-2xl border-2 border-zinc-100 p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row items-stretch gap-0">

              {/* Upload zone */}
              <div className="flex-1 flex flex-col">
                <p className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-3">Resume PDF</p>
                <div
                  onDragOver={e => { e.preventDefault(); setIsDragging(true) }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileRef.current.click()}
                  style={{ height: 220 }}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed cursor-pointer transition-all
                    ${isDragging ? 'border-[#FF4D00] bg-orange-50' : 'border-zinc-300 hover:border-[#FF4D00] hover:bg-orange-50/40'}`}
                >
                  <input ref={fileRef} type="file" accept=".pdf" className="hidden" onChange={handleFileInput} />
                  {file ? (
                    <div className="text-center px-4">
                      <p className="text-3xl mb-2">📄</p>
                      <p className="text-sm font-bold text-zinc-800 truncate max-w-[180px]">{file.name}</p>
                      <p className="text-xs text-zinc-400 mt-1">{(file.size / 1024).toFixed(0)} KB</p>
                      <button
                        onClick={e => { e.stopPropagation(); setFile(null) }}
                        className="mt-2 text-xs text-[#FF4D00] font-bold hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div className="text-center px-4">
                      <svg className="w-10 h-10 mx-auto mb-3" viewBox="0 0 42 42" fill="none">
                        <ellipse cx="21" cy="36" rx="4"   ry="5"   fill="#FF4D00" opacity="0.3"/>
                        <path d="M21 6 C21 6 12 14 12 24 L21 28 L30 24 C30 14 21 6 21 6Z" fill="#FF4D00" opacity="0.7"/>
                        <circle cx="21" cy="19" r="2" fill="white" opacity="0.9"/>
                        <path d="M12 24 L8 30 L14 28 Z"  fill="#FF4D00" opacity="0.5"/>
                        <path d="M30 24 L34 30 L28 28 Z" fill="#FF4D00" opacity="0.5"/>
                      </svg>
                      <p className="text-sm font-bold text-zinc-700">Drop your PDF here</p>
                      <p className="text-xs text-zinc-400 mt-1">or click to browse</p>
                    </div>
                  )}
                </div>
              </div>

              {/* OR divider */}
              <div className="flex flex-row sm:flex-col items-center justify-center gap-2 py-4 sm:py-0 sm:px-5 mt-6 sm:mt-0">
                <div className="flex-1 h-px sm:h-auto sm:w-px sm:flex-1 bg-zinc-200" />
                <span className="text-xs font-black text-zinc-400 uppercase tracking-widest">or</span>
                <div className="flex-1 h-px sm:h-auto sm:w-px sm:flex-1 bg-zinc-200" />
              </div>

              {/* Text area */}
              <div className="flex-1 flex flex-col">
                <p className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-3">Describe yourself</p>
                <textarea
                  value={text}
                  onChange={e => setText(e.target.value)}
                  placeholder={"I'm a senior backend engineer with 5 years in Python and distributed systems. I've built data pipelines at scale and love working in early-stage startups…"}
                  style={{ height: 220 }}
                  className="w-full text-sm text-black border-2 border-zinc-200 rounded-xl px-4 py-3
                    focus:outline-none focus:border-[#FF4D00] resize-none placeholder-zinc-400 transition-colors"
                />
              </div>
            </div>

            {error && (
              <p className="mt-4 text-sm font-semibold text-red-500 text-center">{error}</p>
            )}

            <div className="mt-6 flex flex-col items-center gap-2">
              <button
                onClick={handleSubmit}
                className="px-8 py-3.5 text-white font-black text-base rounded-xl transition-all hover:bg-orange-600 active:scale-95"
                style={{ backgroundColor: '#FF4D00' }}
              >
                Find My Matches →
              </button>
              {showRemaining && (
                <p className={`text-xs font-bold ${aiMatchRemaining <= 0 ? 'text-red-500' : 'text-zinc-400'}`}>
                  {aiMatchRemaining <= 0
                    ? 'No free AI matches left this month — upgrade for more'
                    : `${aiMatchRemaining} free AI ${aiMatchRemaining === 1 ? 'match' : 'matches'} remaining this month`}
                </p>
              )}
              {!user && (
                <p className="text-xs font-semibold text-zinc-400">Sign up free to get 3 AI matches a month</p>
              )}
            </div>
          </div>
        )}

        {/* ── Loading state ── */}
        {loading && (
          <div className="bg-white rounded-2xl border-2 border-zinc-100 p-12 text-center">
            <div className="flex justify-center mb-5">
              <svg className="animate-spin w-10 h-10" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="#e4e4e7" strokeWidth="3"/>
                <path d="M12 2a10 10 0 0 1 10 10" stroke="#FF4D00" strokeWidth="3" strokeLinecap="round"/>
              </svg>
            </div>
            <p className="text-lg font-black text-zinc-900">{loadingMsg}</p>
            <p className="text-sm text-zinc-400 mt-2">Analysing 3,500+ startup roles…</p>
          </div>
        )}

        {/* ── Results ── */}
        {matches && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-black text-zinc-900">
                Your top <span style={{ color: '#FF4D00' }}>5 matches</span>
              </h2>
              <button
                onClick={() => { setMatches(null); setFile(null); setText('') }}
                className="text-sm font-bold text-zinc-500 hover:text-zinc-800 transition-colors"
              >
                ← Start over
              </button>
            </div>

            <div className="flex flex-col gap-4">
              {matches.map((m, i) => (
                <div key={i}
                  className="bg-white rounded-xl border-2 border-zinc-100 p-5 flex gap-5 items-start
                    hover:border-[#FF4D00] hover:shadow-md transition-all group">

                  <MatchScoreRing score={m.match_score} />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-black text-zinc-900 text-base group-hover:text-[#FF4D00] transition-colors">
                          {m.title}
                        </h3>
                        <p className="text-sm font-semibold text-zinc-500 mt-0.5">{m.company_name}</p>
                      </div>
                      <a
                        href={m.apply_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 px-4 py-2 text-white text-xs font-black rounded-lg
                          hover:bg-orange-600 active:scale-95 transition-all"
                        style={{ backgroundColor: '#FF4D00' }}
                      >
                        Apply →
                      </a>
                    </div>

                    {m.location && (
                      <p className="text-xs text-zinc-400 mt-2 flex items-center gap-1">
                        <span>📍</span> {m.location}
                      </p>
                    )}

                    <div className="mt-3 bg-orange-50 border border-orange-100 rounded-lg px-3 py-2">
                      <p className="text-xs font-black text-[#FF4D00] uppercase tracking-wider mb-1">
                        Why this matches you
                      </p>
                      <p className="text-sm text-zinc-700 leading-relaxed">{m.match_reason}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 text-center">
              <button
                onClick={() => { setMatches(null); setFile(null); setText('') }}
                className="text-sm font-bold text-zinc-500 hover:text-zinc-800 transition-colors"
              >
                Try again with a different resume
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
