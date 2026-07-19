'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { getSupabaseBrowser } from '@/lib/supabase-browser'

export default function ResetPasswordPage() {
  const supabase = getSupabaseBrowser()

  // verifying → ready → done, or → invalid
  const [phase, setPhase] = useState('verifying')
  const [invalidMsg, setInvalidMsg] = useState('Invalid or expired reset link')

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let active = true
    let settled = false

    const ready = () => { settled = true; if (active) setPhase('ready') }
    const invalid = (msg) => { if (active && !settled) { setInvalidMsg(msg); setPhase('invalid') } }

    // Fires when the SDK detects the recovery link and establishes a session.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') ready()
    })

    async function verify() {
      const url = new URL(window.location.href)
      const hash = new URLSearchParams(url.hash.replace(/^#/, ''))
      const type = url.searchParams.get('type') || hash.get('type')
      const code = url.searchParams.get('code')
      const accessToken = hash.get('access_token')
      const errorDescription =
        url.searchParams.get('error_description') || hash.get('error_description')

      if (errorDescription) {
        invalid(decodeURIComponent(errorDescription.replace(/\+/g, ' ')))
        return
      }

      // A genuine recovery link carries type=recovery (implicit hash) or a PKCE code.
      const isRecoveryLink = type === 'recovery' || !!code || !!accessToken
      if (!isRecoveryLink) {
        // Give a possible PASSWORD_RECOVERY event a brief chance, otherwise reject.
        setTimeout(() => invalid('Invalid or expired reset link'), 500)
        return
      }

      try {
        // detectSessionInUrl may have already established the recovery session.
        const { data: current } = await supabase.auth.getSession()
        if (current.session) { ready(); return }

        // PKCE flow: exchange the code (only if the SDK hasn't already).
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code)
          if (error) throw error
          ready()
          return
        }

        // Implicit hash flow: wait briefly for the SDK to set the session.
        setTimeout(async () => {
          if (!active || settled) return
          const { data: retry } = await supabase.auth.getSession()
          if (retry.session) ready()
          else invalid('Invalid or expired reset link')
        }, 700)
      } catch (err) {
        invalid(err?.message || 'Invalid or expired reset link')
      }
    }

    verify()
    return () => { active = false; subscription.unsubscribe() }
  }, [supabase])

  async function handleSubmit(e) {
    e.preventDefault()
    setFormError('')
    if (password.length < 8) { setFormError('Password must be at least 8 characters.'); return }
    if (password !== confirm) { setFormError('Passwords do not match.'); return }

    setSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error

      setPhase('done')
      // Clear the temporary recovery session so the next login is fresh.
      await supabase.auth.signOut()
      setTimeout(() => { window.location.href = '/' }, 1800)
    } catch (err) {
      setFormError(err?.message || 'Could not update password. Please try again.')
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Brand */}
        <Link href="/" className="flex items-center justify-center gap-2 mb-6">
          <svg width="30" height="30" viewBox="0 0 42 42" fill="none">
            <path d="M21 6 C21 6 12 14 12 24 L21 28 L30 24 C30 14 21 6 21 6Z" fill="#FF4D00" />
            <circle cx="21" cy="19" r="2" fill="white" />
          </svg>
          <span className="text-xl font-black tracking-tight">
            <span className="text-black">Startup</span>
            <span style={{ color: '#FF4D00' }}>Hub</span>
          </span>
        </Link>

        <div className="bg-white rounded-xl shadow-xl border border-zinc-100 p-7">
          {phase === 'verifying' && (
            <div className="text-center py-8">
              <svg className="animate-spin w-9 h-9 mx-auto mb-4" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="#e4e4e7" strokeWidth="3" />
                <path d="M12 2a10 10 0 0 1 10 10" stroke="#FF4D00" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <p className="font-black text-zinc-800">Verifying your reset link…</p>
            </div>
          )}

          {phase === 'invalid' && (
            <div className="text-center py-6">
              <p className="text-4xl mb-3">⚠️</p>
              <h1 className="text-xl font-black text-zinc-900">{invalidMsg}</h1>
              <p className="text-sm text-zinc-500 mt-2">
                This password reset link is invalid or has expired. Please request a new one.
              </p>
              <Link
                href="/"
                className="inline-block mt-6 px-6 py-3 text-white font-black text-sm rounded-lg transition-colors hover:bg-orange-600"
                style={{ backgroundColor: '#FF4D00' }}
              >
                Back to StartupHub
              </Link>
            </div>
          )}

          {phase === 'done' && (
            <div className="text-center py-6">
              <p className="text-4xl mb-3">✅</p>
              <h1 className="text-xl font-black text-zinc-900">Password updated!</h1>
              <p className="text-sm text-zinc-500 mt-2">
                Redirecting you home — sign in with your new password.
              </p>
            </div>
          )}

          {phase === 'ready' && (
            <>
              <h1 className="text-2xl font-black text-zinc-900">Set a new password</h1>
              <p className="text-sm text-zinc-500 mt-1">Choose a new password for your account.</p>

              <form onSubmit={handleSubmit} className="mt-5 space-y-3">
                <label className="block">
                  <span className="block text-xs font-black text-zinc-500 uppercase tracking-widest mb-1.5">New password</span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      autoComplete="new-password"
                      className="auth-input pr-16"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400 hover:text-[#FF4D00] transition-colors"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </label>

                <label className="block">
                  <span className="block text-xs font-black text-zinc-500 uppercase tracking-widest mb-1.5">Confirm password</span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    className="auth-input"
                  />
                </label>

                {formError && <p className="text-sm font-semibold text-red-500">{formError}</p>}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-3 text-white font-black text-sm rounded-lg transition-all hover:bg-orange-600 active:scale-[0.98] disabled:opacity-50"
                  style={{ backgroundColor: '#FF4D00' }}
                >
                  {saving ? 'Updating…' : 'Update Password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
