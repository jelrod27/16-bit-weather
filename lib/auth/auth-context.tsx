'use client'

import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import type { User, Session, AuthChangeEvent } from '@supabase/supabase-js'
import type { Profile, UserPreferences } from '@/lib/supabase/types'
import { fetchUserPreferences } from '@/lib/services/preferences-service'
import { AuthUserDataLoadGate } from '@/lib/auth/auth-load-generation'
import { userCacheService } from '@/lib/user-cache-service'
import { SUPABASE_FETCH_TIMEOUT_MS } from '@/lib/supabase/timed-fetch'

/** Safety net above the supabase-js fetch abort so the login control cannot spin forever. */
const AUTH_INIT_TIMEOUT_MS = SUPABASE_FETCH_TIMEOUT_MS + 1500

interface AuthContextType {
  user: User | null
  session: Session | null
  profile: Profile | null
  preferences: UserPreferences | null
  loading: boolean
  profileLoading: boolean
  isInitialized: boolean
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
  refreshPreferences: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

interface AuthProviderProps {
  children: React.ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [preferences, setPreferences] = useState<UserPreferences | null>(null)
  const [loading, setLoading] = useState(true)
  const [profileLoading, setProfileLoading] = useState(false)
  const [isInitialized, setIsInitialized] = useState(false)

  // Generation tokens ignore stale in-flight profile/prefs responses after
  // fast account switches (A→B) instead of a boolean mutex that can skip B.
  const profileGenRef = useRef(0)
  const preferencesGenRef = useRef(0)
  // Auth-transition loading gate — independent of refresh bumps so
  // refreshProfile/refreshPreferences cannot leave profileLoading stuck true.
  const authLoadGateRef = useRef(new AuthUserDataLoadGate())
  const hasInitializedRef = useRef(false) // Track if auth has initialized (for timeout closure)
  const authStateRef = useRef<{ user: User | null; session: Session | null }>({
    user: null,
    session: null
  })

  // Fetch user profile with race condition protection
  const fetchProfile = useCallback(async (userId: string) => {
    const gen = ++profileGenRef.current
    try {
      // Public visits never need the profile queries or database error reporter.
      const { getProfile } = await import('@/lib/supabase/database')
      if (gen !== profileGenRef.current || authStateRef.current.user?.id !== userId) return
      const profileData = await getProfile(userId)
      if (gen !== profileGenRef.current || authStateRef.current.user?.id !== userId) {
        return
      }
      setProfile(profileData)
    } catch (error) {
      console.error('Error fetching profile:', error)
      if (gen === profileGenRef.current && authStateRef.current.user?.id === userId) {
        setProfile(null)
      }
    }
  }, [])

  // Fetch user preferences with race condition protection
  const fetchPreferences = useCallback(async (userId: string) => {
    const gen = ++preferencesGenRef.current
    try {
      const preferencesData = await fetchUserPreferences()
      if (gen !== preferencesGenRef.current || authStateRef.current.user?.id !== userId) {
        return
      }
      setPreferences(preferencesData)
      if (preferencesData) {
        userCacheService.mirrorServerPreferences(preferencesData)
      }
    } catch (error) {
      console.error('Error fetching preferences:', error)
      if (gen === preferencesGenRef.current && authStateRef.current.user?.id === userId) {
        setPreferences(null)
      }
    }
  }, [])

  // Refresh profile data
  const refreshProfile = useCallback(async () => {
    if (user) {
      await fetchProfile(user.id)
    }
  }, [user, fetchProfile])

  // Refresh preferences data
  const refreshPreferences = useCallback(async () => {
    if (user) {
      await fetchPreferences(user.id)
    }
  }, [user, fetchPreferences])

  // Handle authentication state changes
  const handleAuthState = useCallback(async (event: AuthChangeEvent, session: Session | null) => {
    // Update refs immediately to prevent race conditions
    authStateRef.current = {
      user: session?.user ?? null,
      session: session
    }

    // Update state
    setSession(session)
    setUser(session?.user ?? null)

    // CRITICAL FIX: Mark auth as initialized IMMEDIATELY after session is confirmed
    // This prevents the timeout from firing while we wait for slow profile/preferences fetches
    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true
      setIsInitialized(true)
      setLoading(false)
    }

    if (session?.user) {
      // User signed in - fetch additional data in the background (non-blocking)
      // Profile and preferences load asynchronously after auth is confirmed
      const userId = session.user.id
      const authLoadGen = authLoadGateRef.current.begin()
      setProfileLoading(true)
      Promise.all([fetchProfile(userId), fetchPreferences(userId)])
        .catch((error) => {
          console.error('Error loading user data:', error)
        })
        .finally(() => {
          // Clear only for this auth transition — refresh bumps must not block this
          if (authLoadGateRef.current.shouldClear(authLoadGen)) {
            setProfileLoading(false)
          }
        })
    } else {
      // Invalidate in-flight fetches and clear data immediately
      authLoadGateRef.current.invalidate()
      profileGenRef.current += 1
      preferencesGenRef.current += 1
      setProfile(null)
      setPreferences(null)
      setProfileLoading(false)
      // An initial guest session must retain locally chosen units and theme.
      // Clear account mirrors only when a sign-out actually occurs.
      if (event === 'SIGNED_OUT') {
        userCacheService.resetMirroredSettings()
      }
    }
  }, [fetchProfile, fetchPreferences])

  // Sign out function
  const handleSignOut = useCallback(async () => {
    const { supabase } = await import('@/lib/supabase/client')
    try {
      setLoading(true)

      // 1. Clear local state immediately
      authStateRef.current = { user: null, session: null }
      setUser(null)
      setSession(null)
      setProfile(null)
      setPreferences(null)
      userCacheService.resetMirroredSettings()

      // 2. Clear client-side session (localStorage) - Aggressive Cleanup
      // Manually remove all Supabase-related items from localStorage to ensure clean state
      if (typeof window !== 'undefined') {
        Object.keys(window.localStorage).forEach(key => {
          if (key.startsWith('sb-') || key.includes('supabase')) {
            window.localStorage.removeItem(key)
          }
        })
      }

      await supabase.auth.signOut()

      // 3. Call server-side sign out route to clear cookies
      const response = await fetch('/auth/signout', {
        method: 'POST',
      })

      if (!response.ok) {
        throw new Error('Sign out failed on server')
      }

      // 4. Force router refresh to update server components
      if (typeof window !== 'undefined') {
        window.location.href = '/'
      }
    } catch (error) {
      console.error('Error signing out:', error)
      // Fallback: try client-side sign out if server route fails
      await supabase.auth.signOut()

      authStateRef.current = { user: null, session: null }
      setUser(null)
      setSession(null)
      setProfile(null)
      setPreferences(null)
      userCacheService.resetMirroredSettings()

      if (typeof window !== 'undefined') {
        window.location.href = '/'
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let isMounted = true
    let subscription: { unsubscribe: () => void } | undefined

    // Initialize authentication
    const initializeAuth = async () => {
      try {
        // Check if Supabase is properly configured
        if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
          console.warn('Supabase not configured - running in anonymous mode')
          if (isMounted) {
            setLoading(false)
            setIsInitialized(true)
          }
          return
        }

        // Keep the SDK out of the initial page bundle.
        const { supabase } = await import('@/lib/supabase/client')
        if (!isMounted) return
        try {
          subscription = supabase.auth.onAuthStateChange(async (event, session) => {
            if (isMounted) await handleAuthState(event, session)
          }).data.subscription
        } catch (error) {
          console.error('Error setting up auth listener:', error)
        }

        // Get initial session. The Playwright test-mode phantom-session
        // bypass that used to live here was removed in the Phase 4 cleanup
        // (Phase 1 M2): NEXT_PUBLIC_PLAYWRIGHT_TEST_MODE got inlined into
        // every client bundle, so a misconfigured prod build would render
        // protected pages with a fake user and ship 401s on every API call.
        // Server-side auth bypass for Playwright still lives in
        // lib/playwright-test-mode.ts and is gated to non-prod NODE_ENV.
        const result = await supabase.auth.getSession()
        const session: Session | null = result.data.session
        const error: any = result.error

        if (error) {
          console.error('Error getting initial session:', error)
          if (isMounted) {
            setLoading(false)
            setIsInitialized(true)
          }
          return
        }

        if (isMounted) {
          await handleAuthState('INITIAL_SESSION', session)
        }
      } catch (error) {
        console.error('Error initializing auth:', error)
        if (isMounted) {
          setLoading(false)
          setIsInitialized(true)
        }
      }
    }

    // Initialize with timeout to prevent infinite loading
    // Use ref check to avoid closure capturing stale loading state
    const timeoutId = setTimeout(() => {
      if (isMounted && !hasInitializedRef.current) {
        console.warn('Auth initialization timeout - proceeding without auth')
        hasInitializedRef.current = true
        setLoading(false)
        setIsInitialized(true)
      }
    }, AUTH_INIT_TIMEOUT_MS)

    // Give the map and forecast first access to the main thread on guest
    // visits. Existing sessions and account routes always initialize at mount.
    const publicWeather = /^\/(weather\/|radar(?:\/|$)|read-your-sky(?:\/|$))/.test(window.location.pathname)
    const canWait = publicWeather && !/(?:^|;\s*)sb-[^=;]+-auth-token/.test(document.cookie)
    let idle: number | undefined
    if (canWait && typeof window.requestIdleCallback === 'function') {
      idle = window.requestIdleCallback(() => { void initializeAuth() }, { timeout: 750 })
    } else {
      void initializeAuth()
    }

    // Cleanup function
    return () => {
      isMounted = false
      clearTimeout(timeoutId)
      if (idle !== undefined) window.cancelIdleCallback(idle)
      subscription?.unsubscribe()
    }
  }, [handleAuthState])

  const value = {
    user,
    session,
    profile,
    preferences,
    loading,
    profileLoading,
    isInitialized,
    signOut: handleSignOut,
    refreshProfile,
    refreshPreferences,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
