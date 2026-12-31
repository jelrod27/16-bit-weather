# 16-Bit Weather

[![CI](https://github.com/jelrod27/16-bit-weather/actions/workflows/ci.yml/badge.svg)](https://github.com/jelrod27/16-bit-weather/actions/workflows/ci.yml)
[![Live Site](https://img.shields.io/badge/live-16bitweather.co-2563eb)](https://www.16bitweather.co)
[![License: Fair Source 0.9](https://img.shields.io/badge/license-Fair%20Source%200.9-64748b)](LICENSE)

Live weather forecasts, severe-hazard monitoring, interactive sky & space-weather tools, and meteorology education in a retro-inspired web interface.

[Live site](https://www.16bitweather.co) · [Sky Dome](https://www.16bitweather.co/stargazer#sky) · [Releases](https://github.com/jelrod27/16-bit-weather/releases) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

| Daybreak Forecast | Interactive Sky Dome |
| :---: | :---: |
| ![16-Bit Weather Daybreak forecast interface](.github/images/features/forecast-daybreak.png) | ![16-Bit Weather interactive Sky Dome planetarium](.github/images/features/sky-dome.png) |

## Features

- **Forecasts & Read Your Sky:** Current conditions, hourly and 7-day forecasts, US NBM-calibrated temperatures, two-hour cloud-cover outlooks, city climate pages, air quality, and pollen. Primary forecasts run on Open-Meteo with no API key required.
- **Alerts & Winter Hazards:** Local-first US NWS warning center (**Bitwatch**) with email and web-push subscriptions (including guest alert management), SPC severe-weather outlooks and storm reports, and CONUS winter snow/ice probability and local forecasts.
- **Radar, Aviation & Travel:** RainViewer-backed radar with 15-minute nowcast and CONUS future radar, live ADS-B aircraft tracking with METAR/PIREP/turbulence advisories, interstate corridor conditions, and hourly outdoor planning.
- **Space Weather & Stargazer Sky Dome:** NOAA SWPC space-weather observations and solar imagery, plus an interactive all-sky **Sky Dome** planetarium featuring real-time stars, constellations, Milky Way, 151 deep-sky objects, 650nm Red Night-Vision mode, unified aurora & observing windows, and a multi-satellite pass studio (ISS, Tiangong, Hubble, NOAA 19, Sentinel-2A, Landsat 9) with Earth-shadow visibility, live ground tracks, and `.ics` calendar exports.
- **Education & Science Writing:** Long-form cloud, weather-system, and phenomena guides, a meteorology glossary, and weekly weather news and science articles.
- **Accounts & Themes:** Optional Supabase authentication for saved locations and preferences, plus six retro themes (`daybreak`, `nord`, `synthwave84`, `dracula`, `cyberpunk`, `matrix`).

## Stack & Data Sources

- **App:** Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4, Supabase, Vercel
- **Maps & Astronomy:** OpenLayers, MapLibre GL (aviation tracker), `astronomy-engine`, `satellite.js`
- **Data Providers:** Open-Meteo, NOAA / NWS / SWPC / WPC / SPC, RainViewer, AviationWeather.gov, CelesTrak, USGS, NASA, Google Pollen
- **Testing & Quality:** Jest, Playwright, Lighthouse CI, Knip, ESLint, Gitleaks

## Run Locally

Requires **Node.js 22** (`.nvmrc`), **npm**, and **gitleaks** (enforced by Husky Git hooks).

```bash
git clone https://github.com/jelrod27/16-bit-weather.git
cd 16-bit-weather
npm ci
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Forecast browsing, radar, space weather, and Stargazer work without credentials. Supabase, alerting, and optional third-party keys are documented in [`.env.example`](.env.example).

## Aviation filed routes and flight numbers

Set the server-only `FREEFLIGHTMAP_API_KEY` in `.env.local` or deployment settings and restart the app. [Get a free key](https://freeflightmap.com/myaccount#api) for [non-commercial use under FreeFlightMap’s terms](https://freeflightmap.com/api#rules). On `/aviation`, selecting an airborne flight automatically loads its departure, estimated arrival and filed route from the same public flight plan. If the filing is unavailable, the map keeps any estimated direct route labeled and offers **Retry filed route**. In **Flight Route Lookup**, search by operating flight number (AA123 or AAL123). These lookups share the same key and five-minute callsign cache. Elapsed time and progress use the filed departure and ETA, independent of when you opened the map.

Aircraft photos use the selected ICAO24 address first. When a photo is missing, a labeled fleet example can come from up to two other aircraft with the same inferred operator and ICAO type in the public traffic feed. The link and photographer credit belong to the displayed photo.

- The [FreeFlightMap routes API](https://freeflightmap.com/api#route) supplies the current filed trip or, if absent, the earliest upcoming filing. Departure and arrival use each airport’s local date and time, including daylight saving changes. Unknown time zones and data refresh timestamps use UTC. The server index in `data/aviation/airport-zones.json` comes from [airportsdata](https://github.com/mborsetti/airportsdata) ([MIT license](data/aviation/airportsdata-LICENSE.txt)). Rebuild it with `python3 scripts/aviation/build-airport-zones.py`. Coverage depends on filed plans and FAA airport coverage. Flights without a published filing may be missing. Demo mode is the only source of synthetic flights. Manual airport entry works without a key.
- The map requests the current filing by callsign. An absent filing leaves the estimated route labeled. The weather brief scores the direct airport corridor. All displays are educational and unsuitable for flight planning or navigation.
- Set `OAG_API_KEY` for [OAG Flight Info](https://developers.oag.com/apis/flight-info-v2/GetFlights). The schedule lookup uses the operating flight and the departure airport’s local date, including an adjacent date for flights near midnight. The separate Connections key is unused. Set `AVIATIONSTACK_API_KEY` for [Aviationstack](https://apilayer.com/products/aviationstack/) as a fallback when OAG is unavailable or has no unique match. Either provider works independently. Both keys stay on the server.
- Selecting an airborne plane or searching by flight number checks the airline timetable automatically for supported flights. The map shows live times while the schedule loads. Position and ETA updates reuse the comparison for the same flight. If the schedule is unavailable, click “Retry schedule” to try again. Each result must match the operating number, both airports and a unique scheduled departure within 6 hours before or 90 minutes after the filed departure. Times without a match retain their original clocks. Differences compare the departure and ETA with the published timetable and may differ from official gate delays.
- Vercel Runtime Cache shares timetable rows across instances of the same deployment in a region for up to six hours for OAG and one hour for Aviationstack. Empty results are retried after five minutes and provider failures after ten seconds. Local memory handles concurrent requests within an instance. The cache excludes flight positions and credentials. Each request still passes through the privacy check.
- With the FreeFlightMap key enabled, the aircraft feeds and filed routes check registrations and callsigns against the [FAA LADD industry list mirror](https://github.com/Jxck-S/FAA-LADD-Archive). Flight-number searches check the operating callsign. The server checks hourly, omits aircraft without a registration, and withholds traffic and filings if a recent, complete list cannot be loaded. The weather layers work independently.
- The server reads `data/aviation/nasr.json.gz` locally. Refresh the index every 28 days with `npm run aviation:nasr` (Python 3, standard library), then test and redeploy the updated asset. To reproduce a cycle from a downloaded [FAA NASR CSV archive](https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/), run `npm run aviation:nasr -- 2026-12-24 /path/to/24_Dec_2026_CSV.zip`. The index contains named fixes, navigation aids, airports and airway sequences. Unresolved procedures and ambiguous fixes leave gaps.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the local development server |
| `npm run build` | Build the production Next.js bundle |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Type-check application source |
| `npm run typecheck:tests` | Type-check configured test suites |
| `npm test` | Run Jest unit tests (`npm run test:ci` for CI mode) |
| `npm run test:security-db` | Run database RLS/grant security tests |
| `npm run test:e2e` | Run Playwright end-to-end tests |
| `npm run knip` | Detect unused files, exports, and dependencies |
| `npm run lighthouse` | Run Lighthouse CI performance checks |
| `npm run validate:pr` | Full local gate: build, Playwright, and desktop/mobile Lighthouse |

CI runs lint, both TypeScript checks, unit and database security tests, Knip, production build, and live rendering checks; E2E and Lighthouse run in dedicated PR workflows under [`.github/workflows/`](.github/workflows/).

## Documentation

- [`CONTRIBUTING.md`](CONTRIBUTING.md) — setup, PR checklist, and contribution rules
- [`CODING.md`](CODING.md) — engineering conventions, security, testing, analytics verification, and Git hooks
- [`CONTEXT.md`](CONTEXT.md) — domain terminology for alerting, education, and sky forecasts
- [`planning/adr/`](planning/adr/) — architecture decision records
- [`CHANGELOG.md`](CHANGELOG.md) — calendar-versioned release history
- [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md) — coding-agent entry points and subsystem map

## Deployment & Privacy

Before deploying the shared API limiter, apply [the rate limit migration](supabase/migrations/20261217_api_rate_limits.sql) to the target Supabase database following the [migration notes](supabase/migrations/README.md). Set `NEXT_PUBLIC_SUPABASE_URL` and server-only `SUPABASE_SERVICE_ROLE_KEY` for production and trusted preview builds. Use a separate database for previews. Keep production credentials away from untrusted builds.

Production builds use one Supabase quota claim per protected request, including uncached tile and Open Graph requests. Monitor database load, latency and 503s during rollout. A denied claim returns 429. If the database or configuration is unavailable, protected requests return 503. Local development and Jest use in-memory counters. Vercel supplies the client IP. Other hosts must overwrite forwarding headers at a trusted proxy.

Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` before building and keep `TURNSTILE_SECRET_KEY` server-side. Configure the corresponding CAPTCHA secret in Supabase Auth. Production guest signup requires both keys. Only local development and tests can omit both.

16-Bit Weather deploys on Vercel with Vercel Analytics, Speed Insights, and privacy-first PostHog pageviews (production-only, Do Not Track respected, no Supabase user identification, no query strings or session replay). See [`CODING.md`](CODING.md#analytics-verification) for verification details.

## License

Fair Source License, Version 0.9. See [`LICENSE`](LICENSE).
