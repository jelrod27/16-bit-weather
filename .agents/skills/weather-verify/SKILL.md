---
name: weather-verify
description: Select and run feature-level regression checks for 16-Bit Weather changes, identify skipped coverage and collect evidence for a user journey or broad verification sweep.
---

Use the [feature index](references/README.md) to select a page by changed behavior. Read only affected pages and shared dependencies. Check the actual diff and environment first. Work from the repo root using the installed lockfile dependencies and the Node major in .nvmrc.

1. Run the narrowest relevant Jest suite, for example `npm test -- --runInBand radar-tile-recovery`. Use `npm run test:related -- <source paths>` for additional static dependents. Include explicit tests for dynamic imports and configuration.
2. Each page lists its Playwright files relative to tests/e2e. Run the affected files, for example `npx playwright test tests/e2e/radar-tile-rendering.spec.ts --project=chromium --workers=2`. Check port 3000 first. Playwright reuses an existing server, so confirm it belongs to this revision or use a dedicated test server via PLAYWRIGHT_TEST_BASE_URL. Verify feature flags on both server and runner. Use Firefox too for cross-browser changes.
3. Exercise the listed edge cases relevant to the change. Distinguish fixtures, live responses and production builds. For a bug, capture the failure and repeat the same steps after the fix. Use local fixtures for account, notification and analytics workflows. Do not send real messages or mutate production data.
4. Report revision and working changes, commands, passed/failed/skipped counts, and evidence of the visible outcome. Flag missing inputs, wrong targets or skipped cases. Include the next check for uncovered risk. Follow AGENTS.md for broader validation.

Maintain the affected page when behavior or its tests change. Run `npm run test:agents:weather` to detect missing or stale specs.
