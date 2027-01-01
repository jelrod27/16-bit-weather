# Warning publication and delivery

Use [the alerting vocabulary](../../CONTEXT.md) to separate a Source Message, a Warning Event and a Place Match. Two jobs share warning data. Trace them separately when diagnosing a missed alert.

1. [Ingestion](../../app/api/cron/bitwatch-ingest/route.ts) calls [runBitwatchIngest](../../lib/bitwatch/ingest.ts). Check the lease, overlap start, [lifecycle](../../lib/bitwatch/lifecycle.ts) and affected geographic segments. Inspect active events and publication state before the optional source-message history. A successful publication can coexist with a failed history upsert.
2. [Canonical reads](../../lib/bitwatch/ingest.ts) distinguish available, empty and retained results. Compare the publication timestamp to the event rows. For local display also check the point-specific source and [ranking](../../lib/warnings/local-ranking.ts). A national feed alone cannot establish point coverage.
3. [Severe alerts](../../app/api/cron/severe-alerts/route.ts) invokes the [monitor](../../lib/services/severe-alert-monitor.ts). Follow [matching](../../lib/bitwatch/match.ts) and [delivery policy](../../lib/bitwatch/delivery-policy.ts) for the relevant place and lifecycle phase. In the [shared monitor](../../lib/services/severe-alert-monitor-shared.ts), distinguish an [outbox claim](../../lib/bitwatch/outbox.ts) from provider acceptance and eventual receipt.

For delayed data, compare the last successful publication with the last attempted job before tracing individual deliveries. See [database lessons](../lessons/database.md) and the [Bitwatch checks](../../.agents/skills/weather-verify/references/bitwatch.md).
