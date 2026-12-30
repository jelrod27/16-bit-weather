# Reconstructing US warning activity from NWS archives

Field checks on December 26, 2026 UTC · [Earlier score research](national-weather-score-2026-12.md) · [California and Oregon replay](wis-snapshot-2026-12-26.json)

## Decision

Use Iowa State's event exports to locate candidate episodes. Reconstruct each hour with the original National Weather Service (NWS) messages available by that hour. Use the live five-minute samples to measure reconstruction errors. Keep the two series separate. **Do not import the exported event rows directly into the public chart.** A later cancellation can appear in an earlier query. Even a correct reconstruction describes products issued by NWS and cannot establish what the website actually received at the time.

### Source inventory

| Source | What to use | Limitation |
| --- | --- | --- |
| [NWS API](https://www.weather.gov/documentation/services-web-api) and [CAP format](https://www.weather.gov/documentation/services-web-alerts) | Use paginated `/alerts` for recent messages, including updates and cancellations. Compare with `/alerts/active` and our national ingest. | Seven days of history. A warning that began earlier can still be active. NWS directs official Common Alerting Protocol (CAP) archive requests to NCEI. Confirm years, delivery format, missing hours, costs and reuse terms with NCEI before relying on bulk access. |
| [Iowa Environmental Mesonet (IEM) text archive](https://mesonet.agron.iastate.edu/nws/text.php) and [MTArchive](https://mtarchive.geol.iastate.edu/) | Best tested source for original CAP XML, area geocodes, validity times, VTEC actions and references. Hourly files contain many envelopes interleaved with transport headers. | A recent file worked. December 25 directory listings for 2023, 2024 and 2025 returned HTTP 403 during testing. This leaves long-term availability unverified. Confirm bulk access and gaps with Iowa State. |
| [IEM watches, warnings and advisories](https://mesonet.agron.iastate.edu/request/gis/watchwarn.phtml) and [query options](https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?help) | Fast national coverage audit and index to product identifiers. Start with one annual export per year. Broad VTEC coverage begins November 12, 2005. Selected products have earlier records. | Processed records. County and polygon rows overlap. Issuance polygons and follow-ups differ. Inspect partial cancellations, product changes and later revisions. Earliest dates vary by product. |
| [FEMA IPAWS archive](https://gis.fema.gov/arcgis/rest/services/FEMA/IPAWS_Archive/MapServer) and [OpenFEMA API](https://www.fema.gov/api/open/v1/IpawsArchivedAlerts?%24top=1) | Independent check on original CAP identifiers and issuance times. The archive description covers 2012 onward. Query the full repository rather than relying on the recent map layer. | Contains other agencies. The NWS sample was selective. Zero returned messages cannot establish a quiet hour. |
| [NCEI Storm Events](https://www.ncei.noaa.gov/access/storm-events-database/) | Retrospective comparison with documented impacts after the activity method is frozen. | Reporting criteria and event dates differ from alert issuance and validity. Never substitute these records for warning counts. |

## What the archive tests established

**Area fidelity.** Parsed [one IEM CAP file from December 25 at 22 UTC](https://mtarchive.geol.iastate.edu/2026/12/25/text/cap/2026122522_cap.txt). Its 104 messages included 21 alerts, 80 updates and three cancellations. Both Medford Winter Storm Warning messages from our replay were present. The identifier ending in `.001.1` contained CAZ080, CAZ082 and CAZ083. The one ending in `.002.1` contained ORZ027 and ORZ028. Both carry `KMFR.WS.W.0009.2026`. Other products shared the same identifier prefix. Keep the full CAP ID for detail and the [VTEC](https://www.weather.gov/vtec/) event key for counts. A cancellation limited to California must leave Oregon active.

**Later edits.** These are three national IEM CSV probes, with no state or hazard restriction. Filter to `gtype=C` and `significance=W`, then count distinct tuples of `wfo, phenomena, significance, eventid, vtec_year`. The last column counts filtered area rows with `utc_updated` later than the requested instant. Results are archive diagnostics, not validated historical totals.

| Query time in UTC | Rows | Warning area rows | Distinct candidate events | Rows edited later |
| --- | ---: | ---: | ---: | ---: |
| [May 21, 2024 21:20](https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=csv&at=2024-05-21T21:20Z&timeopt=2) | 1,013 | 273 | 97 | 232 |
| [Dec 26, 2024 03:00](https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=csv&at=2024-12-26T03:00Z&timeopt=2) | 601 | 100 | 42 | 100 |
| [Dec 26, 2025 03:00](https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=csv&at=2025-12-26T03:00Z&timeopt=2) | 1,099 | 146 | 54 | 134 |

The 2025 query returned marine zone PZZ535 for KMTR event MA.W.0074 with status CAN. It was issued at 02:58 and cancelled at 03:08. Dropping rows marked CAN would erase an active warning at 03:00. Simply dropping rows with later edits would erase many valid events too.

**Independent comparison.** Queried OpenFEMA v1 `IpawsArchivedAlerts` for sender `w-nws.webmaster@noaa.gov`, May 21, 2024 from 19:00 through 21:20 UTC inclusive. The 18 envelopes included 16 tornado and two severe thunderstorm warnings. All seven tornado event IDs from the IEM 21:20 sample had corresponding issuance messages (KDMX 0042–0046, KEAX 0037, KMPX 0001). Multiple language blocks repeated VTEC values. An unrestricted OpenFEMA query for December 26, 2025 at 03 UTC returned zero messages for that hour. This test establishes identity matches for one outbreak only. It cannot establish complete lifecycle coverage.

## Backfill plan

1. Start with a recent overlapping week, the Medford pair, the May outbreak and both December hours. Cache immutable source files outside the production database. Maintain a manifest of source URL, UTC interval, retrieval time, checksum, parse counts, pagination, missing ranges and parser version. Verify commercial reuse and bulk limits before expanding.
2. Seed each replay from a known complete active set or trace every continuing event back to its opening action. Include cross-year carryover. Quarantine missing predecessors. Decode actual public messages, references, zone codes, issue, effective, onset, end and expiry times. Deduplicate language blocks and exact repeats. Resolve revisions per area before grouping by event. Preserve the issuing office and original event year. Apply only messages sent by the sample time. Future onset does not erase an already effective warning.
3. Reuse the [active selection](../../../lib/warnings/active-alerts.ts) and [activity definitions](../../../lib/warnings/activity.ts). Compare event counts, unresolved records and the union of land zones for each hazard family. Separate marine events. Record disagreements by ID, geography, status, timing and source outage. Compare against seven consecutive verified days at their actual source timestamps. Investigate every unexplained discrepancy, especially partial cancellations. Keep failed or missing intervals as gaps.
4. Store reconstructed hourly values in an isolated research dataset keyed by time, scope, source and definition version. Never overwrite a live observation. Test one family first. For each comparison use the same UTC hour within 30 days either side of the target date across at least two prior complete seasons. Require at least 100 eligible observations and 90% completeness, then hold out a later season and whole storm episodes. Review changes in warning policy, geographic boundaries and event naming. Keep the comparison private pending meteorological review and comprehension testing.

## Live baseline and rollout

The [original sampler](../../../supabase/migrations/20261226035412_us_alert_activity.sql) read the existing national store every five minutes. Its first three observations at 03:53, 03:58 and 04:03 UTC had 176, 175 and 174 distinct warnings. The legacy WIS calculation returned 100 each time. This is a short operational check. Thirty days of retention allow at most 8,640 five-minute buckets over a typical 30-day window. Plan separate long-term storage before older samples expire.

Version 0 is a private baseline. Version 1 adds source-time checks, event fingerprints and family statistics from the ingest. The public history query accepts verified version 1 rows only. No location, subscription, alert body or free-text search is stored in the history table. Monitor the cron run log, bucket gaps, quality mix, unresolved counts, database growth and agreement with the national list.

The server setting `US_ALERT_ACTIVITY_MODE` controls publication independently of collection. Production defaults to `shadow`. The local desk and the national list remain available. For the first seven days (168 hours) after the first verified version 1 sample is captured in the production store, both endpoints enforce shadow mode even if the setting changes early. Baseline rows, incomplete samples and time spent waiting for deployment do not count. A separate private table keeps the first verified timestamp per version after the rolling history expires. A failed eligibility check keeps the calculations private. Leave the setting at `shadow` until the seven-day comparison has been reviewed. There is no automatic promotion by default.

Local development and Vercel previews default to `full`. After validating the feed, explicitly set `summary` for current counts and drivers, then `full` for history. The half-hour, hourly and daily comparisons require 7, 13 and 289 consecutive observations respectively. Return to `summary` to hide history or `shadow` to hide both national summaries and history. Collection can be stopped separately using the migration's cron rollback command.

## Checking national publication health

On December 28, five consecutive observations were missing from 16:30 through 16:50 UTC despite 25 successful scheduler calls. The next two readings both counted 184 warnings, but one gained a flood warning and lost a blizzard warning. These are differences in national history. They do not establish whether anyone received a notification.

The [ingest](../../../lib/bitwatch/ingest.ts) compares identified warnings by event and area with 30 minutes of NWS message revisions and the existing short-fuse feed. The extra request shares an 11-second deadline across pages and starts alongside the short-fuse request. An incomplete comparison or a conflicting revision prevents verification. This check cannot find a warning absent from both streams or reconstruct an older gap. It does not change delivery decisions.

### Rollout and diagnosis

1. Follow the [migration workflow](../../../supabase/migrations/README.md) for the [sampling migration](../../../supabase/migrations/20261230050000_warning_sampling_outcomes.sql). Keep the existing minute job, verified history, original start time and shadow setting. Confirm the job owner can write the private table.
2. Deploy the app and check the [health route](../../../app/api/cron/bitwatch-health/route.ts) in the Vercel cron logs. It runs every five minutes at minutes 04, 09 and so on. Allow three minutes after bucket close for late captures. A stale or missing ingest, a missing interval, or two consecutive incomplete intervals returns 503 and reports to Sentry under `cron/bitwatch-health`. A single incomplete sample remains a gap. Confirm the separate [ingest monitor](https://justin-elrod.sentry.io/alerts/rules/crons/16bit-weather-web/bitwatch-ingest/details/) receives production check-ins. A stopped scheduler cannot report its own absence.
3. Inspect the last hour with the query below. The private table retains 30 days. The observed and published timestamps identify the ingest run. Timing records the collection update, response date, cache age, fetch completion and publication write start. Attempt time is the database sampling clock. If attempts are absent, check `cron.job_run_details` for failed or missing calls.
4. For a rollback, redeploy the previous app revision and restore the prior sampler definition and schedule recorded before migration. Keep the evidence, including incomplete intervals. Do not backfill a gap with a later count.

```sql
select attempted_at, observed_at, bucket, source_at, published_at, outcome, timing, reconciliation
from weather_history.sampling_attempts
where attempted_at >= now() - interval '1 hour'
order by attempted_at desc;
```
