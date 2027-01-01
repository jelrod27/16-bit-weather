# Deployment evidence

## A successful workflow can skip the relevant check

The [preview gate](../../.github/workflows/preview-gate.yml) ties a Vercel deployment to the open PR head and publishes Preview Smoke. Inspect the commit status for the exact revision. An event workflow can complete without testing that revision. The [PR helper tests](../../.agents/skills/16bit-weather-pr/scripts/checks.test.mjs) exercise missing and mismatched evidence.

The [production workflow](../../.github/workflows/production-smoke.yml) can skip a superseded deployment or a newsletter environment event. Match the deployment SHA to the intended release and inspect the live smoke step result. Record skipped checks explicitly and verify the changed route separately. Follow the [PR workflow](../../.agents/skills/16bit-weather-pr/SKILL.md) for authorized release work.
