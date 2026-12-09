'use client'

import { useState, useEffect, useCallback, Suspense } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth'
import DashboardPreview from '@/components/dashboard/dashboard-preview'
import { useSavedLocations } from '@/lib/supabase/hooks'
import { themeTokens } from '@/lib/theme-tokens'
import { AlertTriangle, CloudLightning, Radar, Settings } from 'lucide-react'
import Navigation from '@/components/navigation'
import SavedLocationsPanel from '@/components/dashboard/saved-locations-panel'
import PreferencesPanel from '@/components/dashboard/preferences-panel'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { isOnboardingDismissed, getWelcomeModalSessionKey } from '@/lib/dashboard/onboarding-state'

const AddLocationModal = dynamic(
  () => import('@/components/dashboard/add-location-modal'),
  { ssr: false },
)

const ThemeSelectorGrid = dynamic(
  () => import('@/components/dashboard/theme-selector-grid'),
  {
    loading: () => (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-hidden="true">
        <div className="h-28 rounded-lg border border-border bg-card/40 animate-pulse" />
        <div className="h-28 rounded-lg border border-border bg-card/40 animate-pulse" />
        <div className="h-28 rounded-lg border border-border bg-card/40 animate-pulse" />
      </div>
    ),
  },
)

const DashboardOnboardingPanel = dynamic(
  () => import('@/components/dashboard/dashboard-onboarding-panel'),
  {
    loading: () => (
      <div
        className="h-40 rounded-lg border-2 border-border bg-card/40 animate-pulse"
        aria-hidden="true"
      />
    ),
  },
)

function DashboardQuickActions({ radarHref = '/radar' }: { radarHref?: string }) {
  return (
    <nav
      aria-label="Dashboard quick actions"
      className="flex flex-wrap items-center justify-center gap-2 sm:gap-3"
    >
      <Link
        href={radarHref}
        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 font-mono text-xs font-semibold text-primary hover:bg-primary/20 transition-colors"
      >
        <Radar className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Live &amp; 3h Future Radar →</span>
      </Link>
      <Link
        href="/warnings"
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 font-mono text-xs text-muted-foreground hover:bg-card/80 hover:text-foreground transition-colors"
      >
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Active NWS Warnings →</span>
      </Link>
      <Link
        href="/severe"
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 font-mono text-xs text-muted-foreground hover:bg-card/80 hover:text-foreground transition-colors"
      >
        <CloudLightning className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Severe Outlook →</span>
      </Link>
    </nav>
  )
}

function DashboardLoadingShell() {
  const themeClasses = themeTokens.dashboard

  return (
    <div className={`min-h-screen ${themeClasses.background}`}>
      <Navigation />

      <main className="container mx-auto px-4 py-8 space-y-8">
        <header className="text-center">
          <h1
            className={`text-3xl font-bold uppercase tracking-wider font-mono mb-3 ${themeClasses.text} ${themeClasses.glow}`}
            style={{
              fontFamily: 'monospace',
              fontSize: 'clamp(24px, 5vw, 40px)',
            }}
          >
            Weather Dashboard
          </h1>
          <p
            className={`text-base font-mono ${themeClasses.secondary || themeClasses.text} max-w-2xl mx-auto`}
          >
            Loading your saved locations, preferences, and weather alerts…
          </p>
        </header>

        <DashboardQuickActions />

        <div
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
          aria-busy="true"
          aria-label="Loading dashboard"
        >
          <div className="h-44 rounded-lg border-2 border-border bg-card/40 animate-pulse" />
          <div className="h-44 rounded-lg border-2 border-border bg-card/40 animate-pulse" />
          <div className="h-44 rounded-lg border-2 border-border bg-card/40 animate-pulse" />
        </div>
      </main>
    </div>
  )
}

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth()

  if (authLoading) {
    return <DashboardLoadingShell />
  }

  // Logged-out visitors see a preview with a sign-in CTA instead of being
  // redirected away (the old ProtectedRoute behavior).
  if (!user) {
    return <DashboardPreview />
  }

  return (
    <Suspense fallback={<DashboardLoadingShell />}>
      <DashboardContent />
    </Suspense>
  )
}

function DashboardContent() {
  const { user, profile } = useAuth()
  const { locations, loading, error, refetch } = useSavedLocations()
  const themeClasses = themeTokens.dashboard
  const searchParams = useSearchParams()

  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState(false)

  const displayName = profile?.username || profile?.full_name || 'User'
  const hasLocations = locations.length > 0
  const primaryLocation = locations.find((loc) => loc.is_favorite) ?? locations[0] ?? null
  const radarHref = primaryLocation
    ? `/radar?lat=${primaryLocation.latitude}&lon=${primaryLocation.longitude}&location=${encodeURIComponent(primaryLocation.location_name)}`
    : '/radar'

  useEffect(() => {
    if (!user || loading) return

    void fetch('/api/auth/welcome-email', { method: 'POST' }).catch((err) => {
      console.error('[dashboard] welcome email request failed', err)
    })
  }, [user, loading])

  useEffect(() => {
    if (!user || loading) return
    if (hasLocations) {
      setShowOnboarding(false)
      return
    }
    setShowOnboarding(!isOnboardingDismissed(user.id))
  }, [user, loading, hasLocations])

  useEffect(() => {
    if (loading || hasLocations || !user) return
    if (searchParams.get('welcome') !== '1') return
    if (isOnboardingDismissed(user.id)) return
    if (typeof window === 'undefined') return

    const welcomeKey = getWelcomeModalSessionKey(user.id)
    if (window.sessionStorage.getItem(welcomeKey) === '1') return

    window.sessionStorage.setItem(welcomeKey, '1')
    setIsAddModalOpen(true)
  }, [loading, hasLocations, searchParams, user])

  const handleLocationUpdate = useCallback(() => {
    refetch()
  }, [refetch])

  return (
    <div className={`min-h-screen ${themeClasses.background}`}>
      <Navigation />

      <main className="container mx-auto px-4 py-8 space-y-8">
        <header className="text-center space-y-4">
          <div>
            <h1
              className={`text-3xl font-bold uppercase tracking-wider font-mono mb-3 ${themeClasses.text} ${themeClasses.glow}`}
              style={{
                fontFamily: 'monospace',
                fontSize: 'clamp(24px, 5vw, 40px)',
              }}
            >
              Weather Dashboard
            </h1>
            <p
              className={`text-base font-mono ${themeClasses.secondary || themeClasses.text} max-w-2xl mx-auto`}
            >
              {hasLocations ? (
                <>
                  Welcome back, {displayName}! You have {locations.length} saved location
                  {locations.length === 1 ? '' : 's'}.
                </>
              ) : (
                <>Welcome, {displayName}! Add your first location to get started.</>
              )}
            </p>
          </div>

          <DashboardQuickActions radarHref={radarHref} />
        </header>

        {showOnboarding && user && (
          <DashboardOnboardingPanel
            userId={user.id}
            displayName={profile?.username || profile?.full_name || ''}
            onAddLocation={() => setIsAddModalOpen(true)}
            onLocationSaved={handleLocationUpdate}
            onDismiss={() => setShowOnboarding(false)}
          />
        )}

        <SavedLocationsPanel
          error={error}
          locations={locations}
          loading={loading}
          onUpdate={handleLocationUpdate}
          onAddLocation={() => setIsAddModalOpen(true)}
        />

        <PreferencesPanel locations={locations} />

        <Card
          className={`${themeClasses.background} border-2 ${themeClasses.borderColor}`}
          data-testid="theme-panel"
        >
          <CardHeader>
            <CardTitle
              className={`font-mono font-bold text-lg uppercase tracking-wider ${themeClasses.text}`}
            >
              <Settings className="w-5 h-5 inline mr-2" aria-hidden="true" />
              Theme
            </CardTitle>
            <CardDescription className={`font-mono ${themeClasses.mutedText}`}>
              Pick the look and feel for the terminal.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ThemeSelectorGrid />
          </CardContent>
        </Card>
      </main>

      <AddLocationModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onLocationAdded={handleLocationUpdate}
      />
    </div>
  )
}
