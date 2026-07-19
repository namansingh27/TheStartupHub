'use client'

import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { getSupabaseBrowser } from '@/lib/supabase-browser'
import { FEATURES, remainingFor } from '@/lib/features'
import AuthModal from './AuthModal'
import UpgradeModal from './UpgradeModal'

const AuthContext = createContext(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>')
  return ctx
}

export default function AuthProvider({ children }) {
  const supabase = getSupabaseBrowser()

  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  const [authState, setAuthState] = useState({ open: false, tab: 'signin', message: '' })
  const [upgradeState, setUpgradeState] = useState({ open: false, message: '' })

  const currentUserId = useRef(null)

  const fetchProfile = useCallback(async (userId) => {
    if (!userId) { setProfile(null); return null }
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    setProfile(data || null)
    return data || null
  }, [supabase])

  const refreshProfile = useCallback(() => {
    return fetchProfile(currentUserId.current)
  }, [fetchProfile])

  useEffect(() => {
    let active = true

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!active) return
      currentUserId.current = user?.id ?? null
      setUser(user ?? null)
      fetchProfile(user?.id).finally(() => { if (active) setLoading(false) })
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null
      currentUserId.current = nextUser?.id ?? null
      setUser(nextUser)
      fetchProfile(nextUser?.id)
    })

    return () => { active = false; subscription.unsubscribe() }
  }, [supabase, fetchProfile])

  // ── Modal controls ──────────────────────────────────────────────────────
  const openAuth = useCallback((message = '', tab = 'signin') => {
    setAuthState({ open: true, tab, message })
  }, [])
  const closeAuth = useCallback(() => {
    setAuthState((s) => ({ ...s, open: false }))
  }, [])
  const openUpgrade = useCallback((message = '') => {
    setUpgradeState({ open: true, message })
  }, [])
  const closeUpgrade = useCallback(() => {
    setUpgradeState((s) => ({ ...s, open: false }))
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setUser(null)
    setProfile(null)
    currentUserId.current = null
  }, [supabase])

  // Returns true when the feature may run. Otherwise opens the right modal.
  const gate = useCallback((featureKey) => {
    if (!user) {
      openAuth('Sign up free to use AI features', 'signup')
      return false
    }
    if (remainingFor(profile, featureKey) <= 0) {
      openUpgrade(FEATURES[featureKey]?.upgradeMessage)
      return false
    }
    return true
  }, [user, profile, openAuth, openUpgrade])

  const value = {
    user, profile, loading,
    openAuth, closeAuth, openUpgrade, closeUpgrade,
    signOut, refreshProfile, gate,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
      {authState.open && (
        <AuthModal
          initialTab={authState.tab}
          message={authState.message}
          onClose={closeAuth}
        />
      )}
      {upgradeState.open && (
        <UpgradeModal message={upgradeState.message} onClose={closeUpgrade} />
      )}
    </AuthContext.Provider>
  )
}
