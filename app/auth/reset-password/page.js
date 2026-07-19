'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createBrowserClient } from '@supabase/ssr'
import { useAuth } from '../../components/AuthProvider'

export default function ResetPasswordPage() {
  const { openAuth } = useAuth()

  // A dedicated client with detectSessionInUrl:false so the SDK does NOT try to
  // auto-exchange a PKCE ?code= (the source of "PKCE code verifier not found in
  // storage"). We verify the recovery token manually below.
  const [supabase] = useState(() =>
    createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      { auth: { detectSessionInUrl: false } }
    )
  )

  // verifying → ready → done, or → invalid
  const [phase, setPhase] = useState('verifying')

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let active = true

    async function verify() {
      try {
        // 1. token_hash format (verifyOtp) — works cross-device, no PKCE verifier.
        const params = new URLSearchParams(window.location.search)
        const tokenHash = params.get('token_hash')
        const type = params.get('type')

        if (tokenHash && type === 'recovery') {
          const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
          if (error) throw error
          if (active) setPhase('ready')
          return
        }

        // 2. Implicit hash fragment (#access_token=…&type=recovery).
        const hashParams = new URLSearchParams(window.location.hash.substring(1))
        const accessToken = hashParams.get('access_token')
        const refreshToken = hashParams.get('refresh_token')
        const hashType = hashParams.get('type')

        if (accessToken && hashType === 'recovery') {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          })
          if (error) throw error
          if (active) setPhase('ready')
          return
        }

        // 3. Neither format present → invalid link.
        if (active) setPhase('invalid')
      } catch {
        if (active) setPhase('invalid')
      }
    }

    verify()
    return () => { active = false }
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
      setTimeout(() => { window.location.href = '/' }, 2000)
    } catch (err) {
      setFormError(err?.message || 'Could not update password. Please try again.')
      setSaving(false)
    }
  }

  function requestNewLink() {
    openAuth('Enter your email and tap “Forgot password?” to get a new link.', 'signin')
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
              <h1 className="text-xl font-black text-zinc-900">Invalid or expired reset link.</h1>
              <p className="text-sm text-zinc-500 mt-2">Please request a new one.</p>
              <button
                onClick={requestNewLink}
                className="inline-block mt-6 px-6 py-3 text-white font-black text-sm rounded-lg transition-colors hover:bg-orange-600"
                style={{ backgroundColor: '#FF4D00' }}
              >
                Request new reset link
              </button>
              <div className="mt-3">
                <Link href="/" className="text-xs font-bold text-zinc-400 hover:text-zinc-600 transition-colors">
                  Back to StartupHub
                </Link>
              </div>
            </div>
          )}

          {phase === 'done' && (
            <div className="text-center py-6">
              <p className="text-4xl mb-3">✅</p>
              <h1 className="text-xl font-black text-zinc-900">Password updated successfully!</h1>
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
