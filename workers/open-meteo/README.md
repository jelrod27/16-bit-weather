# Forecast preview relay

This Worker gives the Vercel preview a separate path to the non-commercial
Open-Meteo service. It does not increase the provider quota. Existing request
coalescing, caching and rate-limit handling stay in the app. The relay forwards
coordinates and weather parameters. Geocoding and account data stay outside it.

Deploy from this directory using Wrangler on a free Workers account. Run
`npx wrangler deploy --dry-run` first, then `npx wrangler deploy` and
`npx wrangler secret put OPEN_METEO_WORKER_TOKEN`. Supply a random secret via
stdin. Until configured the Worker denies all requests. No custom domain,
storage, scheduled jobs or production routes are required.

Scope both server variables to the intended Vercel preview branch only.
Store the same token as a sensitive variable and set
`OPEN_METEO_WORKER_ORIGIN` to the HTTPS workers.dev origin without a trailing
slash. Redeploy the preview. Verify an unauthenticated request returns 403,
then check forecast, air quality, radar and travel coverage through the app.
A configured customer key takes precedence. A partially configured relay fails
closed. Do not fall through to a second provider IP after a refusal.

To roll back, restore the prior preview or remove both preview variables and
redeploy. Disable the Worker after switching traffic away. Production needs a
separate rollout decision and code change.
