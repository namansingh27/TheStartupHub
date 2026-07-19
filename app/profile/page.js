'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '../components/AuthProvider'
import UserMenu from '../components/UserMenu'
import { getSupabaseBrowser } from '@/lib/supabase-browser'

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 2 * 1024 * 1024 // 2MB
const EXT_BY_TYPE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

const AVATAR_COLORS = ['#FF4D00', '#7F77DD', '#1D9E75', '#F0997B', '#5DCAA5', '#EF9F27', '#378ADD', '#D4537E']
function avatarColor(seed) {
  const s = seed || '?'
  return AVATAR_COLORS[s.charCodeAt(0) % AVATAR_COLORS.length]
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
  const { user, profile, loading, refreshProfile } = useAuth()
  const router = useRouter()
  const supabase = getSupabaseBrowser()
  const fileRef = useRef(null)

  // Avatar state
  const [previewUrl, setPreviewUrl] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [avatarMsg, setAvatarMsg] = useState('')
  const [avatarError, setAvatarError] = useState('')

  // Name state
  const [name, setName] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [nameMsg, setNameMsg] = useState('')

  // Password reset state
  const [pwMsg, setPwMsg] = useState('')

  // Redirect home if not logged in.
  useEffect(() => {
    if (!loading && !user) router.replace('/')
  }, [loading, user, router])

  // Keep the name field in sync with the loaded profile.
  useEffect(() => {
    setName(profile?.full_name || '')
  }, [profile?.full_name])

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-zinc-50">
        <Header />
        <div className="max-w-2xl mx-auto px-4 py-16 text-center text-zinc-400">Loading…</div>
      </div>
    )
  }

  const email = profile?.email || user.email || ''
  const displayName = profile?.full_name || email
  const initial = (displayName || '?').charAt(0).toUpperCase()
  const hasCustomPhoto = !!profile?.avatar_url
  const shownUrl = previewUrl || profile?.avatar_url || null
  const createdLabel = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : '—'

  async function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-selecting the same file
    if (!file) return
    setAvatarMsg(''); setAvatarError('')

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setAvatarError('Please upload a JPG, PNG or WebP')
      return
    }
    if (file.size > MAX_BYTES) {
      setAvatarError('Image must be under 2MB')
      return
    }

    const localPreview = URL.createObjectURL(file)
    setPreviewUrl(localPreview)
    setUploading(true)
    try {
      const ext = EXT_BY_TYPE[file.type]
      const path = `${user.id}/avatar.${ext}`

      const { error: upErr } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true, contentType: file.type })
      if (upErr) throw upErr

      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path)
      // Cache-bust so the browser fetches the new image at the same path.
      const publicUrl = `${pub.publicUrl}?v=${Date.now()}`

      const { error: updErr } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', user.id)
      if (updErr) throw updErr

      await refreshProfile()
      setAvatarMsg('Profile photo updated!')
    } catch (err) {
      setAvatarError(err?.message || 'Upload failed. Please try again.')
      setPreviewUrl(null)
    } finally {
      setUploading(false)
    }
  }

  async function removePhoto() {
    setUploading(true); setAvatarMsg(''); setAvatarError('')
    try {
      // Remove any stored variant, then clear the column.
      await supabase.storage.from('avatars').remove([
        `${user.id}/avatar.jpg`,
        `${user.id}/avatar.png`,
        `${user.id}/avatar.webp`,
      ])
      const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', user.id)
      if (error) throw error
      setPreviewUrl(null)
      await refreshProfile()
      setAvatarMsg('Photo removed.')
    } catch (err) {
      setAvatarError(err?.message || 'Could not remove photo.')
    } finally {
      setUploading(false)
    }
  }

  async function saveName() {
    setSavingName(true); setNameMsg('')
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: name.trim() })
      .eq('id', user.id)
    setSavingName(false)
    if (error) { setNameMsg('Could not save. Please try again.'); return }
    await refreshProfile()
    setNameMsg('Saved!')
  }

  async function changePassword() {
    setPwMsg('')
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/reset-password` : undefined,
    })
    setPwMsg(error ? (error.message || 'Could not send reset email.') : 'Password reset link sent to your email.')
  }

  const nameChanged = name.trim() !== (profile?.full_name || '')

  return (
    <div className="min-h-screen bg-zinc-50">
      <Header />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">

        {/* ── Profile picture ── */}
        <div className="bg-white rounded-2xl border-2 border-zinc-100 p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6">
          <div className="relative w-20 h-20 shrink-0">
            {shownUrl ? (
              <img src={shownUrl} alt="" className="w-20 h-20 rounded-full object-cover" />
            ) : (
              <div
                className="w-20 h-20 rounded-full flex items-center justify-center text-2xl font-black text-white"
                style={{ backgroundColor: avatarColor(displayName) }}
              >
                {initial}
              </div>
            )}

            {/* Hover overlay / change photo */}
            <label
              className={`absolute inset-0 rounded-full flex flex-col items-center justify-center gap-0.5 bg-black/55 text-white text-[10px] font-bold transition-opacity ${
                uploading ? 'opacity-100 cursor-wait' : 'opacity-0 hover:opacity-100 cursor-pointer'
              }`}
            >
              {uploading ? (
                <svg className="animate-spin w-6 h-6" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="#ffffff55" strokeWidth="3" />
                  <path d="M12 2a10 10 0 0 1 10 10" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
                </svg>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  Change
                </>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleFile}
                disabled={uploading}
              />
            </label>
          </div>

          <div className="flex-1 text-center sm:text-left">
            <p className="text-lg font-black text-zinc-900">{profile?.full_name || 'Your account'}</p>
            <p className="text-sm text-zinc-500">{email}</p>
            <div className="mt-2 flex items-center gap-3 justify-center sm:justify-start">
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="text-xs font-bold text-[#FF4D00] hover:underline disabled:opacity-50"
              >
                {uploading ? 'Uploading…' : 'Change photo'}
              </button>
              {hasCustomPhoto && !uploading && (
                <button onClick={removePhoto} className="text-xs font-bold text-zinc-400 hover:text-red-500 transition-colors">
                  Remove photo
                </button>
              )}
            </div>
            {avatarMsg && <p className="mt-2 text-xs font-bold text-green-600">{avatarMsg}</p>}
            {avatarError && <p className="mt-2 text-xs font-bold text-red-500">{avatarError}</p>}
            <p className="mt-2 text-[11px] text-zinc-400">JPG, PNG or WebP · max 2MB</p>
          </div>
        </div>

        {/* ── Account details ── */}
        <div className="mt-6 bg-white rounded-2xl border-2 border-zinc-100 p-6 sm:p-8">
          <h2 className="text-lg font-black text-zinc-900 mb-5">Account details</h2>

          {/* Full name */}
          <label className="block mb-4">
            <span className="block text-xs font-black text-zinc-500 uppercase tracking-widest mb-1.5">Full name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => { setName(e.target.value); setNameMsg('') }}
              placeholder="Your name"
              className="w-full text-sm text-black bg-white border-2 border-zinc-200 rounded-lg px-3.5 py-2.5 outline-none focus:border-[#FF4D00] transition-colors"
            />
          </label>

          {/* Email (read-only) */}
          <label className="block mb-5">
            <span className="block text-xs font-black text-zinc-500 uppercase tracking-widest mb-1.5">Email address</span>
            <input
              type="email"
              value={email}
              readOnly
              className="w-full text-sm text-zinc-500 bg-zinc-100 border-2 border-zinc-200 rounded-lg px-3.5 py-2.5 outline-none cursor-not-allowed"
            />
            <span className="block text-[11px] text-zinc-400 mt-1">Email can’t be changed.</span>
          </label>

          <div className="flex items-center gap-3">
            <button
              onClick={saveName}
              disabled={savingName || !nameChanged || !name.trim()}
              className="px-5 py-2.5 text-white font-black text-sm rounded-lg transition-all hover:bg-orange-600 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
              style={{ backgroundColor: '#FF4D00' }}
            >
              {savingName ? 'Saving…' : 'Save Changes'}
            </button>
            {nameMsg && (
              <span className={`text-xs font-bold ${nameMsg === 'Saved!' ? 'text-green-600' : 'text-red-500'}`}>{nameMsg}</span>
            )}
          </div>

          <div className="border-t border-zinc-100 mt-6 pt-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-black text-zinc-500 uppercase tracking-widest">Account created</p>
              <p className="text-sm font-semibold text-zinc-700 mt-0.5">{createdLabel}</p>
            </div>
            <div className="text-right">
              <button
                onClick={changePassword}
                className="text-sm font-bold text-[#FF4D00] hover:underline"
              >
                Change password
              </button>
              {pwMsg && <p className="text-xs font-bold text-green-600 mt-1">{pwMsg}</p>}
            </div>
          </div>
        </div>

        {/* ── Plan link ── */}
        <div className="mt-6 bg-white rounded-2xl border-2 border-zinc-100 p-6 flex items-center justify-between">
          <div>
            <p className="text-sm font-black text-zinc-900">
              Plan:{' '}
              <span style={{ color: '#FF4D00' }}>{(profile?.plan || 'free') === 'pro' ? 'Pro' : 'Free'}</span>
            </p>
            <p className="text-xs text-zinc-500 mt-0.5">See your monthly AI usage and limits.</p>
          </div>
          <Link
            href="/usage"
            className="px-5 py-2.5 text-sm font-bold rounded-lg border-2 border-[#FF4D00] text-[#FF4D00] hover:bg-orange-50 transition-colors whitespace-nowrap"
          >
            Usage &amp; Plan →
          </Link>
        </div>
      </div>
    </div>
  )
}
