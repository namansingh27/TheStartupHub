'use client'

import { useState, useEffect, useRef } from 'react'
import { Document, Packer, Paragraph, TextRun } from 'docx'
import { useAuth } from './AuthProvider'

function clean(letter) {
  return letter
    .replace(/^#.*$/gm, '')
    .replace(/^-{2,}$/gm, '')
    .replace(/--+/g, '')
    .replace(/^\*.*\*$/gm, '')
    .replace(/\*\*/g, '')
    .replace(/\*/g, '')
    .replace(/\[Your Name\].*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export default function CoverLetterModal({ job, onClose }) {
  const { refreshProfile, openUpgrade, openAuth } = useAuth()
  const [file,        setFile]        = useState(null)
  const [background,  setBackground]  = useState('')
  const [isDragging,  setIsDragging]  = useState(false)
  const [coverLetter, setCoverLetter] = useState('')
  const [loading,     setLoading]     = useState(false)
  const [copied,      setCopied]      = useState(false)
  const [collapsed,   setCollapsed]   = useState(false)
  const [modalSize,   setModalSize]   = useState({ width: 672, height: 600 })

  const fileRef    = useRef()
  const resultRef  = useRef()
  const isResizing  = useRef(false)
  const justResized = useRef(false)
  const startPos    = useRef({ x: 0, y: 0 })
  const startSize   = useRef({ width: 0, height: 0 })

  // ── Simple resize ─────────────────────────────────────────────────────────
  const handleResizeStart = (e) => {
    e.preventDefault()
    isResizing.current = true
    startPos.current  = { x: e.clientX, y: e.clientY }
    startSize.current = { ...modalSize }

    const handleMouseMove = (e) => {
      if (!isResizing.current) return
      const dx = e.clientX - startPos.current.x
      const dy = e.clientY - startPos.current.y
      setModalSize({
        width:  Math.max(500, Math.min(window.innerWidth  * 0.95, startSize.current.width  + dx)),
        height: Math.max(400, Math.min(window.innerHeight * 0.95, startSize.current.height + dy)),
      })
    }

    const handleMouseUp = () => {
      isResizing.current  = false
      justResized.current = true
      setTimeout(() => { justResized.current = false }, 100)
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup',   handleMouseUp)
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup',   handleMouseUp)
  }

  // ── Keyboard close ────────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // ── Auto-scroll result ────────────────────────────────────────────────────
  useEffect(() => {
    if (coverLetter && resultRef.current)
      resultRef.current.scrollTop = resultRef.current.scrollHeight
  }, [coverLetter])

  // ── File handlers ─────────────────────────────────────────────────────────
  function handleDrop(e) {
    e.preventDefault(); setIsDragging(false)
    const f = e.dataTransfer.files[0]
    if (f?.type === 'application/pdf') setFile(f)
  }
  function handleFileInput(e) {
    const f = e.target.files[0]
    if (f) setFile(f)
  }

  // ── Generate ──────────────────────────────────────────────────────────────
  async function generate() {
    if (!file && !background.trim()) return
    setLoading(true); setCoverLetter(''); setCollapsed(false)

    const fd = new FormData()
    fd.append('title',        job.title)
    fd.append('company_name', job.company_name || job.companies?.name || '')
    fd.append('description',  job.description  || '')
    if (file)              fd.append('pdf',  file)
    if (background.trim()) fd.append('text', background.trim())

    try {
      const res = await fetch('/api/cover-letter', { method: 'POST', body: fd })
      if (!res.ok) {
        const msg = await res.text()
        if (res.status === 401) { onClose(); openAuth('Sign up free to use AI features', 'signup'); return }
        if (res.status === 403) { onClose(); openUpgrade(msg); return }
        throw new Error(msg || 'Failed to generate')
      }
      const reader  = res.body.getReader()
      const decoder = new TextDecoder()
      let text = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        text += decoder.decode(value, { stream: true })
      }
      setCoverLetter(clean(text))
      setCollapsed(true)
      refreshProfile()
    } catch {
      setCoverLetter('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // ── Copy ──────────────────────────────────────────────────────────────────
  async function copy() {
    await navigator.clipboard.writeText(clean(coverLetter))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // ── Download docx ─────────────────────────────────────────────────────────
  async function downloadDocx() {
    const companyName = job.company_name || job.companies?.name || 'Company'
    const lines    = clean(coverLetter).split('\n')
    const children = lines.map(line =>
      new Paragraph({
        children: [new TextRun({ text: line, font: 'Calibri', size: 22 })],
        spacing:  { after: line === '' ? 160 : 0 },
      })
    )
    const doc  = new Document({ sections: [{ properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } }, children }] })
    const blob = await Packer.toBlob(doc)
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url; a.download = `cover-letter-${companyName.toLowerCase().replace(/\s+/g, '-')}.docx`
    a.click(); URL.revokeObjectURL(url)
  }

  const companyName = job.company_name || job.companies?.name || 'the company'
  const canGenerate = !loading && (file || background.trim())

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
      onClick={() => { if (!justResized.current) onClose() }}
    >
      <div
        className="bg-white rounded-xl shadow-2xl relative flex flex-col overflow-hidden"
        style={{ width: modalSize.width, height: modalSize.height }}
        onClick={e => e.stopPropagation()}
      >

        {/* ── Header ── */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-zinc-100 shrink-0">
          <div className="min-w-0">
            <h2 className="font-black text-zinc-900 text-lg leading-snug truncate">{job.title}</h2>
            <p className="text-sm font-semibold text-zinc-500 mt-0.5">{companyName}</p>
          </div>
          <button onClick={onClose}
            className="shrink-0 text-zinc-400 hover:text-zinc-700 text-xl font-bold leading-none transition-colors">
            ✕
          </button>
        </div>

        {/* ── Body ── */}
        <div className="flex flex-col flex-1 min-h-0">

          {/* Collapsible inputs */}
          <div className="px-6 pt-5 shrink-0">
            {coverLetter && (
              <button
                onClick={() => setCollapsed(c => !c)}
                className="text-xs font-bold text-[#FF4D00] hover:underline mb-3 block"
              >
                {collapsed ? '← Edit inputs' : '↑ Hide inputs'}
              </button>
            )}

            <div className={`overflow-hidden transition-all duration-300 ${collapsed ? 'max-h-0 opacity-0' : 'max-h-[500px] opacity-100'}`}>
              <div className="flex flex-col sm:flex-row items-stretch gap-0">

                {/* PDF upload */}
                <div className="flex-1 flex flex-col">
                  <p className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-2">Resume PDF</p>
                  <div
                    onDragOver={e => { e.preventDefault(); setIsDragging(true) }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    onClick={() => fileRef.current.click()}
                    style={{ height: 150 }}
                    className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed cursor-pointer transition-all
                      ${isDragging ? 'border-[#FF4D00] bg-orange-50' : 'border-zinc-300 hover:border-[#FF4D00] hover:bg-orange-50/40'}`}
                  >
                    <input ref={fileRef} type="file" accept=".pdf" className="hidden" onChange={handleFileInput} />
                    {file ? (
                      <div className="text-center px-3">
                        <p className="text-2xl mb-1">📄</p>
                        <p className="text-xs font-bold text-zinc-800 truncate max-w-[140px]">{file.name}</p>
                        <button onClick={e => { e.stopPropagation(); setFile(null) }}
                          className="mt-1.5 text-xs text-[#FF4D00] font-bold hover:underline">Remove</button>
                      </div>
                    ) : (
                      <div className="text-center px-3">
                        <p className="text-2xl mb-1">📎</p>
                        <p className="text-xs font-bold text-zinc-700">Drop PDF here</p>
                        <p className="text-xs text-zinc-400 mt-0.5">or click to browse</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* OR divider */}
                <div className="flex flex-row sm:flex-col items-center justify-center gap-2 py-3 sm:py-0 sm:px-4">
                  <div className="flex-1 h-px sm:h-auto sm:w-px sm:flex-1 bg-zinc-200" />
                  <span className="text-xs font-black text-zinc-400 uppercase tracking-widest">or</span>
                  <div className="flex-1 h-px sm:h-auto sm:w-px sm:flex-1 bg-zinc-200" />
                </div>

                {/* Text description */}
                <div className="flex-1 flex flex-col">
                  <p className="text-xs font-black text-zinc-400 uppercase tracking-widest mb-2">Describe yourself</p>
                  <textarea
                    value={background}
                    onChange={e => setBackground(e.target.value)}
                    placeholder="Briefly describe your experience, key skills, and achievements..."
                    style={{ height: 150 }}
                    className="w-full text-sm text-black border-2 border-zinc-200 rounded-xl px-4 py-3
                      focus:outline-none focus:border-[#FF4D00] resize-none placeholder-zinc-400 transition-colors"
                  />
                </div>
              </div>

              <button
                onClick={generate}
                disabled={!canGenerate}
                className="w-full mt-4 py-3 text-white font-black text-sm rounded-xl transition-all
                  disabled:opacity-40 disabled:cursor-not-allowed hover:bg-orange-600 active:scale-[0.98]"
                style={{ backgroundColor: '#FF4D00' }}
              >
                {loading ? 'Claude is writing your cover letter…' : coverLetter ? 'Regenerate →' : 'Generate Cover Letter →'}
              </button>
            </div>
          </div>

          {/* Result — flex-1 so it fills remaining height */}
          {(coverLetter || loading) && (
            <div className="flex flex-col flex-1 min-h-0 px-6 pb-5 pt-4 gap-2">
              <p className="text-xs font-black text-zinc-400 uppercase tracking-widest shrink-0">Cover Letter</p>
              <textarea
                ref={resultRef}
                readOnly
                value={clean(coverLetter)}
                placeholder={loading ? 'Writing…' : ''}
                className="flex-1 min-h-0 w-full text-sm text-black border-2 border-zinc-100 rounded-xl px-4 py-3
                  resize-none bg-zinc-50 focus:outline-none overflow-y-auto"
              />
              {coverLetter && !loading && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button onClick={copy}
                    className="flex items-center gap-2 px-4 py-2 text-xs font-bold text-white rounded-lg hover:bg-orange-600 transition-colors"
                    style={{ backgroundColor: '#FF4D00' }}>
                    {copied ? '✓ Copied!' : (
                      <>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                            d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                        Copy to clipboard
                      </>
                    )}
                  </button>
                  <button onClick={downloadDocx}
                    className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg border-2 border-[#FF4D00] text-[#FF4D00] hover:bg-orange-50 transition-colors">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Download .docx
                  </button>
                  <button onClick={() => { setCollapsed(false); generate() }}
                    className="px-4 py-2 text-xs font-bold rounded-lg border-2 border-zinc-300 text-zinc-500 hover:border-zinc-400 transition-colors">
                    ↺ Regenerate
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Resize handle ── */}
        <div
          onMouseDown={e => { e.stopPropagation(); handleResizeStart(e) }}
          className="absolute bottom-0 right-0 w-6 h-6 cursor-se-resize flex items-end justify-end p-1 text-gray-400 hover:text-orange-500 transition-colors"
        >
          ⠿
        </div>
      </div>
    </div>
  )
}
