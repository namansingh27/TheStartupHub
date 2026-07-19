'use client'

import { useState, useEffect } from 'react'
import { getSupabaseBrowser } from '@/lib/supabase-browser'

function GoogleIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571.001-.001.002-.001.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </svg>
  )
}

export default function AuthModal({ initialTab = 'signin', message = '', onClose }) {
  const supabase = getSupabaseBrowser()

  const [tab, setTab] = useState(initialTab)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function switchTab(next) {
    setTab(next); setError(null); setNotice('')
  }

  async function handleSignUp(e) {
    e.preventDefault()
    setError(null); setNotice('')
    if (!fullName.trim()) { setError('Please enter your full name.'); return }
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return }

    setLoading(true)
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined,
        },
      })

      if (error) { setError(error.message || 'Sign up failed. Please try again.'); return }

      // When confirmations are on, Supabase returns an obfuscated user with an
      // empty identities array if the email is already registered.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError('Email already in use. Try signing in instead.')
        return
      }

      // If email confirmation is required, there's no active session yet.
      if (!data.session) {
        setNotice('Account created! Please check your email to confirm your account before signing in.')
        return
      }
      onClose()
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleSignIn(e) {
    e.preventDefault()
    setError(null); setNotice('')
    setLoading(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (error) { setError(error.message || 'Sign in failed. Please try again.'); return }
      onClose()
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogle() {
    setError(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined,
      },
    })
    if (error) setError(error.message)
  }

  async function handleForgotPassword() {
    setError(null); setNotice('')
    const target = email.trim()
    if (!target) { setError('Enter your email above first, then click reset.'); return }

    setLoading(true)
    try {
      // 1. Only send a reset link if the email is actually registered.
      const res = await fetch('/api/check-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: target }),
      })
      const result = await res.json()
      if (!res.ok) { setError(result.error || 'Could not verify email. Please try again.'); return }
      if (!result.exists) {
        setError('No account found with this email address. Please sign up first.')
        return
      }

      // 2. Google-linked accounts have no password — point them at Google instead.
      if (result.provider === 'google') {
        setNotice("This email is linked to a Google account. Please sign in using the Continue with Google button instead. You don't need a password.")
        return
      }

      // 3. Email/password account — send the reset link to our reset page.
      const { error } = await supabase.auth.resetPasswordForEmail(target, {
        redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/reset-password` : undefined,
      })
      if (error) { setError(error.message || 'Could not send reset email.'); return }
      setNotice('Password reset link sent — check your email.')
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const isSignUp = tab === 'signup'

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-md relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-700 text-xl font-bold leading-none transition-colors"
          aria-label="Close"
        >
          ✕
        </button>

        <div className="px-7 pt-7 pb-6">
          {/* Brand */}
          <div className="flex items-center gap-2 mb-1">
            <svg width="26" height="26" viewBox="0 0 42 42" fill="none">
              <path d="M21 6 C21 6 12 14 12 24 L21 28 L30 24 C30 14 21 6 21 6Z" fill="#FF4D00" />
              <circle cx="21" cy="19" r="2" fill="white" />
            </svg>
            <span className="text-lg font-black tracking-tight">
              <span className="text-black">Startup</span>
              <span style={{ color: '#FF4D00' }}>Hub</span>
            </span>
          </div>

          <h2 className="text-2xl font-black text-zinc-900 mt-3">
            {isSignUp ? 'Create your account' : 'Welcome back'}
          </h2>
          {message && (
            <p className="text-sm font-semibold mt-1" style={{ color: '#FF4D00' }}>{message}</p>
          )}

          {/* Tabs */}
          <div className="flex mt-5 mb-5 bg-zinc-100 rounded-lg p-1">
            <button
              onClick={() => switchTab('signin')}
              className={`flex-1 py-2 text-sm font-bold rounded-md transition-colors ${
                !isSignUp ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => switchTab('signup')}
              className={`flex-1 py-2 text-sm font-bold rounded-md transition-colors ${
                isSignUp ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'
              }`}
            >
              Sign Up
            </button>
          </div>

          <form onSubmit={isSignUp ? handleSignUp : handleSignIn} className="space-y-3">
            {isSignUp && (
              <Field label="Full name">
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ada Lovelace"
                  autoComplete="name"
                  className="auth-input"
                />
              </Field>
            )}

            <Field label="Email">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="auth-input"
              />
            </Field>

            <Field label="Password">
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSignUp ? 'At least 8 characters' : '••••••••'}
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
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
            </Field>

            {!isSignUp && (
              <div className="text-right">
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-bold text-zinc-500 hover:text-[#FF4D00] transition-colors"
                >
                  Forgot password?
                </button>
              </div>
            )}

            {error && (
              <p className="text-sm font-semibold text-red-500">
                {typeof error === 'string' ? error : (error?.message || String(error))}
              </p>
            )}
            {notice && <p className="text-sm font-semibold text-green-600">{notice}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 text-white font-black text-sm rounded-lg transition-all hover:bg-orange-600 active:scale-[0.98] disabled:opacity-50"
              style={{ backgroundColor: '#FF4D00' }}
            >
              {loading
                ? 'Please wait…'
                : isSignUp ? 'Create Account' : 'Sign In'}
            </button>
          </form>

          {/* Divider */}
          <div className="flex items-center gap-3 my-5">
            <div className="flex-1 h-px bg-zinc-200" />
            <span className="text-xs font-bold text-zinc-400">OR</span>
            <div className="flex-1 h-px bg-zinc-200" />
          </div>

          <button
            onClick={handleGoogle}
            className="w-full flex items-center justify-center gap-2 py-3 text-sm font-bold text-zinc-700 border-2 border-zinc-200 rounded-lg hover:border-zinc-300 hover:bg-zinc-50 transition-colors"
          >
            <GoogleIcon />
            Continue with Google
          </button>

          {!isSignUp && (
            <p className="text-center text-xs text-zinc-400 mt-2.5">
              Previously signed in with Google? Use the button above.
            </p>
          )}

          <p className="text-center text-sm text-zinc-500 mt-5">
            {isSignUp ? (
              <>Already have an account?{' '}
                <button onClick={() => switchTab('signin')} className="font-bold text-[#FF4D00] hover:underline">
                  Sign in
                </button>
              </>
            ) : (
              <>Don&apos;t have an account?{' '}
                <button onClick={() => switchTab('signup')} className="font-bold text-[#FF4D00] hover:underline">
                  Sign up
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-xs font-black text-zinc-500 uppercase tracking-widest mb-1.5">{label}</span>
      {children}
    </label>
  )
}
