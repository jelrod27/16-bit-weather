/**
 * Theme Preview Hook - Manages premium theme previews for non-registered users
 */

'use client'

import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { useTheme } from '@/components/theme-provider'
import type { Theme } from '@/components/theme-provider'
import { isPremiumTheme, THEME_PREVIEW_DURATION, THEME_PREVIEW_WARNING_TIME } from '@/lib/theme-tiers'
import { toastService } from '@/lib/toast-service'
import { useRouter } from 'next/navigation'

interface ThemePreviewState {
  isPreviewActive: boolean
  previewTheme: Theme | null
  timeRemaining: number
}

export function useThemePreview() {
  const { user } = useAuth()
  const { theme, setTheme, previewTheme, restoreTheme } = useTheme()
  const router = useRouter()
  const themeBeforePreviewRef = useRef<Theme | null>(null)
  
  const [previewState, setPreviewState] = useState<ThemePreviewState>({
    isPreviewActive: false,
    previewTheme: null,
    timeRemaining: 0,
  })
  
  const previewTimerRef = useRef<NodeJS.Timeout | null>(null)
  const warningTimerRef = useRef<NodeJS.Timeout | null>(null)
  const countdownRef = useRef<NodeJS.Timeout | null>(null)

  const clearTimers = () => {
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current)
      previewTimerRef.current = null
    }
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current)
      warningTimerRef.current = null
    }
    if (countdownRef.current) {
      clearInterval(countdownRef.current)
      countdownRef.current = null
    }
  }

  const endPreview = () => {
    clearTimers()
    restoreTheme((themeBeforePreviewRef.current ?? theme) as Theme)
    themeBeforePreviewRef.current = null
    setPreviewState({
      isPreviewActive: false,
      previewTheme: null,
      timeRemaining: 0,
    })
    
    toastService.info('🎨 Preview ended. Create a free account to unlock all themes!')
  }

  const startPreview = (themeId: string) => {
    if (user || !isPremiumTheme(themeId)) {
      clearTimers()
      themeBeforePreviewRef.current = null
      setPreviewState({
        isPreviewActive: false,
        previewTheme: null,
        timeRemaining: 0,
      })
      setTheme(themeId as Theme)
      return
    }

    // previewTheme applies visually without the auth gate or persistence, so
    // the guest actually sees the theme setTheme used to silently reject.
    clearTimers()
    if (!themeBeforePreviewRef.current) {
      themeBeforePreviewRef.current = theme
    }
    previewTheme(themeId as Theme)
    setPreviewState({
      isPreviewActive: true,
      previewTheme: themeId as Theme,
      timeRemaining: THEME_PREVIEW_DURATION / 1000,
    })

    toastService.success(`✨ Previewing ${themeId.charAt(0).toUpperCase() + themeId.slice(1)} theme! Sign up to keep it.`)

    let timeLeft = THEME_PREVIEW_DURATION / 1000
    countdownRef.current = setInterval(() => {
      timeLeft -= 1
      setPreviewState(prev => ({
        ...prev,
        timeRemaining: timeLeft
      }))
      
      if (timeLeft <= 0) {
        endPreview()
      }
    }, 1000)

    warningTimerRef.current = setTimeout(() => {
      toastService.warning('⏰ 5 seconds left! Sign up now to keep this amazing theme.')
    }, THEME_PREVIEW_WARNING_TIME)

    previewTimerRef.current = setTimeout(() => {
      endPreview()
    }, THEME_PREVIEW_DURATION)
  }

  const upgradeAccount = () => {
    clearTimers()
    router.push('/auth?mode=signup')
  }

  useEffect(() => {
    return () => {
      clearTimers()
    }
  }, [])

  useEffect(() => {
    if (user && previewState.isPreviewActive) {
      clearTimers()
      if (previewState.previewTheme) {
        setTheme(previewState.previewTheme)
      }
      themeBeforePreviewRef.current = null
      setPreviewState({
        isPreviewActive: false,
        previewTheme: null,
        timeRemaining: 0,
      })
      toastService.success('🎉 Welcome! All themes are now unlocked for you!')
    }
  }, [user, previewState.isPreviewActive, previewState.previewTheme, setTheme])

  return {
    ...previewState,
    startPreview,
    upgradeAccount,
    canAccessTheme: (themeId: string) => user || !isPremiumTheme(themeId),
  }
}
