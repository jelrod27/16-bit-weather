# Accounts, preferences and analytics

Use the local fixture server. Remote previews skip account mocks. Never use real passwords, email links or production profiles.

- `auth.spec.ts` checks /auth before hydration, legacy redirects and errors. Verify intended local return paths and sanitized failures. Include Jest middleware-auth-redirects and auth-callback-errors.
- `dashboard-onboarding.spec.ts` and `profile.spec.ts` check a new dashboard, dismissal, edit and save. Distinguish a successful save from an optimistic input value. Inspect the fixture response and reload where persisted.
- `themes.spec.ts` covers guest reload and signed-in navigation to radar. Check the saved choice and visible map.
- `posthog.spec.ts` requires the isolated production build and runner settings under Analytics Verification in CODING.md. Check sanitized pageviews and no events or retained identity under Do Not Track. Use Jest posthog and posthog-csp for configuration changes.

For profile permissions and RLS also run `npm run test:security-db`. Guest warning management has a [separate lifecycle](bitwatch.md).
