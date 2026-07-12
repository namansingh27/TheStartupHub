'use client'

import Link from 'next/link'
import { useAuth } from '../components/AuthProvider'
import UserMenu from '../components/UserMenu'
import { FEATURES, PRO_PRICE, usesFor } from '@/lib/features'

const ROWS = [
  { key: 'ai_match',       label: 'AI Job Matching' },
  { key: 'cover_letter',   label: 'Cover Letters' },
  { key: 'find_contact',   label: 'Contact Discovery' },
  { key: 'contact_finder', label: 'Contact Finder' },
]

function nextResetLabel() {
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  return next.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
}

function Header() {
  return (
    <header className="bg-black border-b border-[#FF4D00]" style={{ borderBottomWidth: 1 }}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-3 group">
          <svg width="34" height="34" viewBox="0 0 42 42" fill="none">
            <ellipse cx="21" cy="36" rx="4" ry="5" fill="#FF4D00" opacity="0.35" />
            <path d="M21 6 C21 6 12 14 12 24 L21 28 L30 24 C30 14 21 6 21 6Z" fill="#FF4D00" />
            <circle cx="21" cy="19" r="2" fill="white" opacity="0.9" />
          </svg>
          <span className="text-2xl font-black tracking-tight leading-none">
            <span className="text-white">Startup</span>
            <span style={{ color: '#FF4D00' }}>Hub</span>
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <Link href="/" className="text-zinc-400 hover:text-white text-sm font-semibold px-3 py-1.5 rounded-lg transition-colors">
            Browse Jobs
          </Link>
          <UserMenu />
        </div>
      </div>
    </header>
  )
}

export default function ProfilePage() {
  const { user, profile, loading, openAuth, openUpgrade } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-50">
        <Header />
        <div className="max-w-2xl mx-auto px-4 py-16 text-center text-zinc-400">Loading…</div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-zinc-50">
        <Header />
        <div className="max-w-2xl mx-auto px-4 py-20 text-center">
          <p className="text-2xl font-black text-zinc-900 mb-2">Sign in to view your plan</p>
          <p className="text-zinc-500 mb-6">Track your usage and manage your subscription.</p>
          <button
            onClick={() => openAuth('', 'signin')}
            className="px-6 py-3 text-white font-black rounded-xl transition-colors hover:bg-orange-600"
            style={{ backgroundColor: '#FF4D00' }}
          >
            Sign In
          </button>
        </div>
      </div>
    )
  }

  const isPro = (profile?.plan || 'free') === 'pro'

  return (
    <div className="min-h-screen bg-zinc-50">
      <Header />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <h1 className="text-3xl font-black text-zinc-900">
          Your Plan:{' '}
          <span style={{ color: '#FF4D00' }}>{isPro ? 'Pro' : 'Free'}</span>
        </h1>
        <p className="text-sm text-zinc-500 mt-1">{profile?.email || user.email}</p>

        {isPro ? (
          <div className="mt-8 bg-white rounded-2xl border-2 border-orange-100 p-8 text-center">
            <p className="text-4xl mb-3">✨</p>
            <p className="text-xl font-black text-zinc-900">Unlimited access to all AI features</p>
            <p className="text-sm text-zinc-500 mt-2">
              Thanks for being a Pro member. Match, write, and reach out as much as you like.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-8 bg-white rounded-2xl border-2 border-zinc-100 overflow-hidden">
              {ROWS.map((row, i) => {
                const feature = FEATURES[row.key]
                const used = usesFor(profile, row.key)
                const limit = feature.limit
                const ratio = limit ? used / limit : 0
                const dot = ratio >= 1 ? '🔴' : ratio >= 0.5 ? '🟡' : '🟢'
                return (
                  <div
                    key={row.key}
                    className={`flex items-center justify-between px-5 py-4 ${i > 0 ? 'border-t border-zinc-100' : ''}`}
                  >
                    <span className="text-sm font-bold text-zinc-800">{row.label}</span>
                    <div className="flex items-center gap-3">
                      <div className="w-32 h-2 rounded-full bg-zinc-100 overflow-hidden hidden sm:block">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, ratio * 100)}%`,
                            backgroundColor: ratio >= 1 ? '#ef4444' : '#FF4D00',
                          }}
                        />
                      </div>
                      <span className="text-sm font-bold text-zinc-600 tabular-nums w-16 text-right">
                        {used}/{limit} used
                      </span>
                      <span className="text-base w-5 text-center">{dot}</span>
                    </div>
                  </div>
                )
              })}
            </div>

            <p className="text-sm text-zinc-400 mt-3">Resets on {nextResetLabel()}</p>

            <button
              onClick={() => openUpgrade()}
              className="mt-8 w-full sm:w-auto px-8 py-3.5 text-white font-black text-base rounded-xl transition-all hover:bg-orange-600 active:scale-[0.98]"
              style={{ backgroundColor: '#FF4D00' }}
            >
              Upgrade to Pro — {PRO_PRICE}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
