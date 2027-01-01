# Bitwatch

Follow the [warning lifecycle](../../../../planning/architecture/bitwatch.md) and CONTEXT.md vocabulary.

- `alerts.spec.ts` covers /alerts entry, GPS, pin search and guest signup controls. Do not infer email verification or delivery from this smoke test.
- Use Jest guest-verification-race and guest-verify-route for repeated verification and invalid input. Check subscriber management separately from account sign-in.
- Use bitwatch-ingest, bitwatch-lifecycle and bitwatch-match with fixture messages. Compare replay, update, segment cancellation and expiry against event identity and the version of the Protected Place.
- Use bitwatch-delivery-policy and severe-alert-delivery for delivery changes. Check duplicate attempts and failed sends against persisted outcomes with mocked providers. For SQL or grants run `npm run test:security-db` and inspect the relevant migration coverage.

Record fixture event IDs, match outcomes and send counts. Redact coordinates tied to real people, credentials and contact details. Never invoke live cron as a test.
