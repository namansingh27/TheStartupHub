'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { useAuth } from './AuthProvider'

const AVATAR_COLORS = ['#FF4D00', '#7F77DD', '#1D9E75', '#F0997B', '#5DCAA5', '#EF9F27', '#378ADD', '#D4537E']

function avatarColor(seed) {
  const s = seed || '?'
  return AVATAR_COLORS[s.charCodeAt(0) % AVATAR_COLORS.length]
}

export default function UserMenu() {
  const { user, profile, loading, openAuth, openUpgrade, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    function onClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  if (loading) {
    return <div className="w-9 h-9 rounded-full bg-white/10 animate-pulse" />
  }

  // ── Logged out ────────────────────────────────────────────────────────────
  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <button
          onClick={() => openAuth('', 'signin')}
          className="text-sm font-bold px-3.5 py-1.5 rounded-lg border-2 transition-colors hover:bg-[#FF4D00] hover:text-white"
          style={{ borderColor: '#FF4D00', color: '#FF4D00' }}
        >
          Sign In
        </button>
        <button
          onClick={() => openAuth('', 'signup')}
          className="text-sm font-bold px-3.5 py-1.5 rounded-lg text-white transition-colors hover:bg-orange-600"
          style={{ backgroundColor: '#FF4D00' }}
        >
          Sign Up
        </button>
      </div>
    )
  }

  // ── Logged in ───────────────────────────────────────────────────────────
  const email = profile?.email || user.email || ''
  const displayName = profile?.full_name || email
  const avatarUrl = profile?.avatar_url
  const initial = (displayName || '?').charAt(0).toUpperCase()
  const isFree = (profile?.plan || 'free') === 'free'

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full border border-white/15 hover:border-white/30 transition-colors"
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
        ) : (
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black text-white"
            style={{ backgroundColor: avatarColor(displayName) }}
          >
            {initial}
          </span>
        )}
        <span className="text-xs font-semibold text-zinc-200 max-w-[120px] truncate hidden sm:block">{email}</span>
        <span className="text-zinc-400 text-[10px]">▼</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-60 bg-white rounded-xl shadow-2xl border border-zinc-100 py-2 z-50">
          <div className="px-4 py-2 border-b border-zinc-100">
            <p className="text-sm font-black text-zinc-900 truncate">{profile?.full_name || 'Your account'}</p>
            <p className="text-xs text-zinc-400 truncate">{email}</p>
            <span
              className={`inline-block mt-1.5 text-xs font-bold px-2 py-0.5 rounded-full ${
                isFree ? 'bg-zinc-100 text-zinc-600' : 'bg-orange-100 text-orange-700'
              }`}
            >
              {isFree ? 'Free plan' : 'Pro plan'}
            </span>
          </div>

          <Link
            href="/profile"
            onClick={() => setOpen(false)}
            className="block px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors"
          >
            My Profile
          </Link>
          <Link
            href="/profile"
            onClick={() => setOpen(false)}
            className="block px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors"
          >
            Usage &amp; Plan
          </Link>

          {isFree && (
            <button
              onClick={() => { setOpen(false); openUpgrade() }}
              className="block w-full text-left px-4 py-2.5 text-sm font-bold text-[#FF4D00] hover:bg-orange-50 transition-colors"
            >
              ✨ Upgrade to Pro
            </button>
          )}

          <div className="border-t border-zinc-100 mt-1 pt-1">
            <button
              onClick={() => { setOpen(false); signOut() }}
              className="block w-full text-left px-4 py-2.5 text-sm font-semibold text-zinc-500 hover:bg-zinc-50 transition-colors"
            >
              Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
