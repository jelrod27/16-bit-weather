'use client'

import { authErrorCode, authErrorMessage } from '@/lib/auth/auth-errors'
import { useEffect, useState, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { AuthHomeLink } from '@/components/auth/auth-home-link'
import { themeTokens } from '@/lib/theme-tokens'
import { validateRedirectPath } from '@/lib/utils/redirect-validation'

function AuthResultContent() {
    const searchParams = useSearchParams()
    const router = useRouter()
    const themeClasses = themeTokens.auth
    const [countdown, setCountdown] = useState(3)

    const success = searchParams.get('success') === 'true' && !searchParams.has('error')
    const error = success ? null : authErrorCode(searchParams.get('error'))
    const next = validateRedirectPath(searchParams.get('next'))

    useEffect(() => {
        if (success) {
            // Countdown and redirect on success
            const timer = setInterval(() => {
                setCountdown((prev) => {
                    if (prev <= 1) {
                        clearInterval(timer)
                        router.push(next)
                        return 0
                    }
                    return prev - 1
                })
            }, 1000)

            return () => clearInterval(timer)
        } else if (error) {
            // Redirect to login after showing error
            const timer = setTimeout(() => {
                router.push(`/auth?error=${error}`)
            }, 3000)

            return () => clearTimeout(timer)
        }
    }, [success, error, next, router])

    const isError = !!error

    return (
        <div className="min-h-screen flex items-center justify-center px-4" style={{ backgroundColor: 'var(--bg)' }}>
            <div className={`text-center p-8 border-4 max-w-md w-full ${themeClasses.background} ${themeClasses.borderColor} ${themeClasses.glow}`}>
                {/* 16-Bit Weather Logo */}
                <div className="mb-6">
                    <AuthHomeLink />
                </div>

                <h1 className={`text-xl font-bold uppercase tracking-wider font-mono mb-4 ${isError ? 'text-destructive' : 'text-foreground'}`}>
                    {isError ? 'Authentication Failed' : 'Welcome to 16-Bit Weather!'}
                </h1>

                <p className={`text-sm font-mono mb-4 ${isError ? 'text-destructive' : themeClasses.secondary || themeClasses.text}`}>
                    {isError
                        ? 'Authentication failed. Redirecting to login...'
                        : `Authentication successful! Redirecting in ${countdown}...`}
                </p>

                {error && (
                    <div className={`text-xs font-mono text-destructive mb-4 p-3 border-2 border-red-500 ${themeClasses.background}`}>
                        <strong>Error:</strong> {authErrorMessage(error)}
                    </div>
                )}

                {success && (
                    <div className="mt-4 flex items-center justify-center gap-2">
                        <span className="text-green-500 font-mono text-2xl">&#10003;</span>
                    </div>
                )}

                <div className={`text-xs font-mono mt-6 ${themeClasses.text}`}>
                    {isError ? 'Returning to login page...' : `Heading to ${next === '/dashboard' ? 'your dashboard' : next}...`}
                </div>
            </div>
        </div>
    )
}

function LoadingFallback() {
    return (
        <div className="min-h-screen flex items-center justify-center px-4" style={{ backgroundColor: 'var(--bg, #0a0a0a)' }}>
            <div className="text-center p-8 border-4 max-w-md w-full bg-background text-foreground border-primary shadow-lg">
                <div className="mb-6">
                    <AuthHomeLink />
                </div>
                <h1 className="text-xl font-bold uppercase tracking-wider font-mono mb-4">
                    16-Bit Weather
                </h1>
                <p className="text-sm font-mono mb-4">
                    Processing...
                </p>
                <div className="mt-4">
                    <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-t-transparent border-primary"></div>
                </div>
            </div>
        </div>
    )
}

export default function AuthResultPage() {
    return (
        <Suspense fallback={<LoadingFallback />}>
            <AuthResultContent />
        </Suspense>
    )
}
