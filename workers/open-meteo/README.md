# Weather relay rollout and rollback

Use the free Workers account for non-commercial forecasts and air quality.
The app owns caching, coalescing and provider backoff. A refusal is never
retried through a second origin. Geocoding and account data stay outside the
relay. The provider quota applies across all instances.

## Configure the target independently

Use the default Wrangler target for branch preview, `--env lighthouse` for
the New York-only CI instance or `--env production` for the approved live
target. From this directory, run `npx wrangler deploy --dry-run` followed by
`npx wrangler deploy` with the same target flag. Use
`npx wrangler secret put OPEN_METEO_WORKER_TOKEN` with that flag and supply a
unique random secret on stdin. Never reuse credentials across environments.
A Worker without a token rejects all traffic. No DNS or storage changes are needed.

Before routing traffic, check that an anonymous GET returns 403 and an
authenticated GET to `/v1/forecast?latitude=40.71&longitude=-74.01&current=temperature_2m`
returns 200 with a numeric temperature. Use the deployed HTTPS workers.dev
origin without a trailing slash.

- Vercel preview and production each use their own server-only
  `OPEN_METEO_WORKER_ORIGIN` and sensitive `OPEN_METEO_WORKER_TOKEN`.
  Stage both first. Set `OPEN_METEO_TRANSPORT=worker` last. Verify there is
  no customer API key, which would take precedence. These settings apply to
  new deployments. A missing credential in worker mode fails closed.
- The preview also accepts the pair alone for compatibility with the previous
  preview. Other environments default to direct when transport is unset.
- The GitHub mobile Lighthouse step on main and the forecast branch uses its
  own `LIGHTHOUSE_WEATHER_TOKEN` Actions secret and the CI origin in the workflow.
  Never pass this secret to a PR build. Check new reports with
  `node scripts/check-lighthouse-weather.mjs` from the repository root.

## Release and recovery

Record the last healthy Vercel deployment and Worker version before rollout.
After release verify forecast, air quality, radar tiles and nowcast, sky and all
three travel days. Compare origin counts and status codes in Vercel. Check
canonical URLs and that public pages remain indexable.

For a provider-only rollback set `OPEN_METEO_TRANSPORT=direct` on the affected
environment and redeploy. No secret rotation or source change is needed. For a
site regression restore the prior healthy Vercel deployment. For a relay
regression use Wrangler rollback with the recorded version and exact target.
Keep existing credentials available until the rollback window closes.
