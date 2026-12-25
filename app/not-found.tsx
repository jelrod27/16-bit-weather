/**
 * 16-Bit Weather Platform - v1.0.0
 * 
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 * 
 * Use Limitation: 5 users
 * See LICENSE file for full terms
 * 
 * BETA SOFTWARE NOTICE:
 * This software is in active development. Features may change.
 * Report issues: https://github.com/jelrod27/Weather-application-/issues
 */

import Link from 'next/link'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Page Not Found',
  robots: { index: false, follow: false },
}

// export const runtime = 'nodejs';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-background p-4 flex items-center justify-center">
      <div className="forecast-surface p-6 text-center">
        <h2 className="text-2xl font-bold text-foreground mb-4">Not Found</h2>
        <p className="text-muted-foreground mb-6">Could not find requested resource</p>
        <Link href="/" className="inline-flex items-center min-h-11 rounded-md bg-primary text-primary-foreground px-4 font-semibold hover:underline">
          Return Home
        </Link>
      </div>
    </div>
  )
}