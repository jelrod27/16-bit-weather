# Contributing

16-Bit Weather is a solo-maintained project. Issues and pull requests are
welcome. For anything larger than a small fix, open an issue first so the
direction can be agreed before you spend time on it.

## Setup

- Node 22 (`.nvmrc`), `npm` only.
- `npm ci`, then copy `.env.example` to `.env.local` and fill in the Supabase
  values (see `CLAUDE.md`, "Environment Variables").
- `npm run dev` serves http://localhost:3000.
- Install `gitleaks`: the pre-commit and pre-push hooks scan for secrets and
  hard-fail without it.

### Typecheck fails after pulling or switching branches

If TypeScript reports missing packages already listed in `package.json`, your
installed dependencies may be behind the lockfile. Errors in
`.next/types/validator.ts` that reference pages or API routes no longer in
`app/` indicate stale generated route types. Don't edit the validator or
recreate those routes.

Stop the dev server, then run this from the repository root:

```sh
npm ci && rm -rf .next && npx next typegen && npm run typecheck
```

This installs the locked dependencies and replaces the generated Next.js
output, not your source files. If a step fails, resolve its first error before
continuing.

## Before opening a pull request

Run the gates CI runs:

    npm run lint
    npm run typecheck && npm run typecheck:tests
    npm test
    npm run knip

CI runs the same Jest suite as `npm run test:ci` (one worker at a time);
`npm test` is the faster local equivalent.

Playwright E2E (`npm run test:e2e`) and Lighthouse (`npm run lighthouse`) run
on every PR; run them locally if you touched pages or API routes.

## Conventions

Read `CODING.md` before changing code. In short: strict TypeScript, `import
type` for type-only imports, API routes wrapped with `withApiRoute`, and no
`NEXT_PUBLIC_` prefix on anything secret.

## Security

Do not open public issues for vulnerabilities. See `SECURITY.md`.

## License

Contributions are accepted under the Fair Source License 0.9 in `LICENSE`.
