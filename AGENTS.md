# Agent Guidelines for 16-Bit Weather

16-Bit Weather is a retro-styled weather education platform with Next.js App Router, Open-Meteo forecasts, live hazard tools, and Supabase-backed accounts.

## Start here

1. Read [CODING.md](CODING.md) before changing code. It governs architecture, style, testing, security, and PR workflow.
2. Check `git status --short` and preserve unrelated work. Use `rg` to find the affected entry point and tests. Read the implementation, reuse shared helpers where they fit, and keep edits scoped to the request.
3. Use `npm` for dependencies and scripts. Check [.nvmrc](.nvmrc) for the Node major version and [package.json](package.json) for the minimum. Install from the lockfile with `npm ci` when needed. See [README.md](README.md) and [.env.example](.env.example) for local setup. Keep `.env.local` and real credentials out of version control.

## Find the relevant guidance

- **Architecture decisions.** Check [`planning/adr/`](planning/adr/) for durable decisions (education guide depth, markdown-only guide prose, and invariant meteorological notation). Re-audit the affected surface before restoring AI chat or the weather arcade.
- **Subsystem architecture.** Use the architecture sections of [CLAUDE.md](CLAUDE.md) to find entry points. Verify implementation details in the current code and configuration.
- **Domain terminology.** Use [CONTEXT.md](CONTEXT.md) for alerting, education, selected-location, and sky terms. Follow its terminology in code, schemas, and copy.
- **Forecasts and city pages.** Keep shared home and city loading and caching in [useWeatherSession](hooks/useWeatherSession.ts). Import city data through [the city catalog](lib/cities.ts). Preserve source and freshness labels, coverage limits, and fallback behavior. Distinguish valid results from missing, stale, or out-of-coverage data.
- **API routes.** Start new routes with [withApiRoute](lib/api/with-api-route.ts). Choose the relevant rate-limit bucket, use `ApiError` for expected failures, and keep the `{ error: string }` response shape. Use `logRouteError` for unexpected errors in routes without the wrapper. Keep private credentials server-side.
- **Cron routes.** Authenticate with [verifyCronBearer](lib/cron/verify-cron-auth.ts) and set `rateLimit: false` on the wrapper. Use a service-role client when a job needs privileged database access. Keep Bitwatch’s every-minute jobs within their 55-second limit.
- **Middleware and CSP.** Configure CSP in [lib/security/csp.cjs](lib/security/csp.cjs). [next.config.mjs](next.config.mjs) applies it globally. Check `connect-src` when adding browser requests to a new host. Limit middleware session lookups to routes that need auth checks or cookie refresh.
- **Theme and maps.** Use [useTheme](components/theme-provider.tsx), existing CSS theme variables, and `cn()`. See [lib/theme-config.ts](lib/theme-config.ts) for defaults. Use OpenLayers for maps and scope MapLibre GL to the aviation live aircraft map. Route CARTO tile URLs through [the shared basemap helper](lib/maps/carto-basemap.ts).
- **Database changes.** Read the [migration notes](supabase/migrations/README.md) before editing SQL. Preserve Supabase RLS and grants. Run `npm run test:security-db` for database security changes.
- **Content automation.** Read the [newsletter runbook](scripts/newsletter/README.md) for blog and newsletter generation or the [Guide runbook](scripts/education/README.md) for education generation.

## Weather workflows

Use [Weather Mode](.agents/skills/weather-mode/SKILL.md) for multi-step work and handoffs. For a focused request go straight to the relevant skill.

- [Worktrees](.agents/skills/weather-worktrees/SKILL.md) inventories checkouts with `npm run worktrees`. Add `-- --github --sizes` for PR and disk evidence.
- [Verify](.agents/skills/weather-verify/SKILL.md) maps [user journeys to tests](.agents/skills/weather-verify/references/README.md). Update the relevant page with new or renamed Playwright specs. Run `npm run test:agents:weather` for the inventory and map checks.
- [How](.agents/skills/weather-how/SKILL.md) traces today's [architecture](planning/architecture/). [Why](.agents/skills/weather-why/SKILL.md) looks up decisions and history. [Reflect](.agents/skills/weather-reflect/SKILL.md) captures reusable [lessons](planning/lessons/) from verified findings.

## Verify and close out

- During edits, pass changed source paths to `npm run test:related -- lib/radar/glm.ts` to run Jest dependents in one process. Jest can miss dynamic imports, files read at runtime and configuration changes. Use explicit suites for those and broaden validation before review.
- When agents share a machine, assign one owner to full validation for each revision. Share results by commit and command. On memory-constrained hosts, stagger builds, Lighthouse and browser runs and start Playwright with `--workers=2`. Check the current SHA's GitHub runs before manually dispatching a duplicate.
- Start with checks scoped to the change. For Jest, use `npm test -- <pattern>`. Add or update tests for changes to behavior, data transforms, or UI states. Use Playwright or a browser to verify affected user flows. Check [tsconfig.tests.json](tsconfig.tests.json) for coverage of new test files.
- Broaden verification for shared logic, routing, auth, middleware, layout, and weather data. Follow the [CI workflow](.github/workflows/ci.yml) for lint, both TypeScript checks, Jest, database tests, Knip, build, and production rendering. `npm run validate:pr` covers build, Playwright, and desktop/mobile Lighthouse. See [the workflows directory](.github/workflows/) for separate PR and preview checks.
- For PRs, use a focused branch from current `main` and use fast-forward-only updates to local `main`. Use `gh` for requested GitHub work and report the result. [CODING.md](CODING.md) documents the hooks. Use the [concise PR skill](.agents/skills/concise-pr/SKILL.md) when drafting or editing a PR title and description.
- For review, CI monitoring, CodeRabbit fixes, or merge verification, follow the [16-Bit Weather PR loop](.agents/skills/16bit-weather-pr/SKILL.md). Keep review-only requests read-only.
- Require an explicit user request before pushing, opening or merging PRs, bypassing hooks, deleting files, or resetting Git state.
- Review the final diff and run `git diff --check`. Report which files changed, checks and outcomes, skipped checks and their reasons, and any remaining risks or follow-ups.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
