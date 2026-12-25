"use client"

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


import dynamic from "next/dynamic"
import Navigation from "./navigation"
import Link from "next/link"
import { getFeaturedCities } from "@/lib/featured-city-links"
import type { ReactElement } from 'react'

const WarningTakeover = dynamic(() => import("@/components/alerts/warning-takeover"), {
  ssr: false,
})

interface PageWrapperProps {
  children: React.ReactNode
  weatherLocation?: string
  weatherCoordinates?: { lat: number; lon: number }
  weatherTemperature?: number
  weatherUnit?: string
  showFooter?: boolean
}

/**
 * Page Wrapper for 16-Bit Weather Education Platform
 *
 * Handles theme management and provides consistent navigation
 * across all pages in the education platform.
 *
 * Uses CSS variables for theming - colors automatically adapt
 * based on the data-theme attribute set by ThemeProvider.
 */
export default function PageWrapper({ children, weatherLocation, weatherCoordinates, weatherTemperature, weatherUnit, showFooter = true }: PageWrapperProps): ReactElement {
  const featuredCities = getFeaturedCities().slice(0, 10)

  return (
    <div className="min-h-screen bg-background text-foreground relative">
      <Navigation
        weatherLocation={weatherLocation}
        weatherTemperature={weatherTemperature}
        weatherUnit={weatherUnit}
      />
      <WarningTakeover coordinates={weatherCoordinates} />
      <main className="site-main relative z-10">
        {children}
      </main>
      {showFooter && <footer className="site-footer border-t border-border/40 bg-card mt-8">
        <div className="max-w-6xl mx-auto px-4 py-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-5 text-sm">
            <div>
              <h3 className="text-base font-bold text-foreground mb-2">Weather</h3>
              <nav aria-label="Weather tools" className="flex flex-col gap-1.5">
                <Link href="/radar" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Radar</Link>
                <Link href="/severe" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Severe Weather</Link>
                <Link href="/aviation" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Aviation</Link>
                <Link href="/space-weather" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Space Weather</Link>
                <Link href="/stargazer" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Stargazer</Link>
                <Link href="/tropical" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Tropical</Link>
                <Link href="/winter" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Winter</Link>
                <Link href="/earth-sciences" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Earth Sciences</Link>
              </nav>
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground mb-2">Cities</h3>
              <nav aria-label="Popular city weather forecasts" className="flex flex-col gap-1.5">
                {featuredCities.map((city) => (
                  <Link
                    key={city.slug}
                    prefetch={false}
                    href={`/weather/${city.slug}`}
                    className="text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {city.label}
                  </Link>
                ))}
              </nav>
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground mb-2">Tools</h3>
              <nav aria-label="Planning tools" className="flex flex-col gap-1.5">
                <Link href="/warnings" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Warnings</Link>
                <Link href="/alerts" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Weather Alerts</Link>
                <Link href="/weather" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">City Climate Guides</Link>
                {/* /hourly is a noindex, location-specific view; keep it usable without pooling link equity there. */}
                <Link href="/hourly" prefetch={false} rel="nofollow" className="text-muted-foreground hover:text-foreground transition-colors">Hourly</Link>
                <Link href="/travel" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Travel</Link>
              </nav>
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground mb-2">Learn</h3>
              <nav aria-label="Weather education" className="flex flex-col gap-1.5">
                <Link href="/education" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Education</Link>
                <Link href="/education/glossary" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Weather Glossary</Link>
                <Link href="/blog" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Blog</Link>
                <Link href="/news" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">News</Link>
                <Link href="/cloud-types" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Cloud Types</Link>
                <Link href="/fun-facts" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Fun Facts</Link>
              </nav>
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground mb-2">Site</h3>
              <nav aria-label="About this site" className="flex flex-col gap-1.5">
                <Link href="/about" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">About</Link>
                <Link href="/weather-systems" prefetch={false} className="text-muted-foreground hover:text-foreground transition-colors">Weather Systems</Link>
              </nav>
            </div>
          </div>
          <div className="mt-5 pt-4 border-t border-border/30 text-center text-xs text-muted-foreground">
            <p>&copy; <span suppressHydrationWarning>{new Date().getFullYear()}</span> 16-Bit Weather. All rights reserved.</p>
          </div>
        </div>
      </footer>}
    </div>
  )
}
