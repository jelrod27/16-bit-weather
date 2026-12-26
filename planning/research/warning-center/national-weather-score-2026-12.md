# What should a weather score tell you?

**16-Bit Weather × Ryan Hall, Y’all · Product research · December 26, 2026**

This report describes the Warning Center before the coverage fix. Code links point to the research baseline `10835649`. The accompanying change addresses warning coverage. The score redesign remains a proposal.

## Decision

**Retire the public red 100 for now. Put the warning for the selected place first. Give the national view a headline, the evidence behind it and a way to see what changed.** Test whether a calibrated number improves that experience before bringing it back.

Ryan’s live page helps viewers decide whether to follow national coverage now or come back later. [Our desk](https://www.16bitweather.co/warnings) promises to check a place. For someone who has set a pin, the most valuable result we can give them is the official warning that covers it, when it applies and what the issuing office says to do. National context deserves a separate section for people tracking a wider event.

Three findings drive this decision.

1. **The current scale lost all ability to distinguish two very different scenes.** In a production snapshot, Flood Warnings alone scored 100. Everything left after removing those same warnings also scored 100.
2. **The national summary can crowd out a local answer that is itself incomplete.** At a Mount Shasta test pin, the official feed and our point API returned a Winter Storm Warning while the unfiltered desk showed zero local matches. It appeared on a second visit. Treat this as the first engineering priority.
3. **Ryan makes the reading interpretable.** At 29.15, his page showed that activity had risen over an hour, was well below the 24-hour peak, and involved specific hazards in specific states. Our 100 couldn't answer any of those questions.

## One weather scene across both products

I inspected [Ryan’s live scores](https://ryanhallyall.com/live#scores) and [our production Warning Center](https://www.16bitweather.co/warnings) in Chromium at 390 × 844 and 1440 × 1020. I expanded the score explanations, tested two city pins, sampled the public endpoints and replayed the [NWS active collection](https://api.weather.gov/alerts/active?status=actual) through the checked-in functions. The [evidence file](./wis-snapshot-2026-12-26.json) preserves the key counts and two source messages. These are historical observations, not current conditions.

| Surface around 01:27 UTC on Dec 26 | Reading | What a person could learn |
|---|---|---|
| [Ryan’s WIS](https://ryanhallyall.com/live#scores) | 29.15/100, Significant | 26.63 half an hour earlier, up 2.50 in one hour, 54.57 daily high. The explanation cited heavy snow reports in New York and a California coastal flood warning. |
| Ryan’s Daily Outlook Score (DOS) | Today at least 4.0/10, Thursday 3.0+ with a ceiling of 7.5 | Today led the central estimates. Thursday had more room to change. Missing data was visible. The separate chances of streaming were 25% and 35%. |
| [Our navbar API](https://www.16bitweather.co/api/weather/wis) | 100/100, EXTREME | 602 active records. 252 warning products, 27 watches, 323 others. Desktop showed the score. |
| [Our desk API](https://www.16bitweather.co/api/weather/alerts?detail=1) | 100/100, EXTREME | 419 rows. 197 warnings, 8 watches, 214 others. Only one record carried the NWS Extreme severity, a Lake Effect Snow Warning. |

The measurements were seconds apart, with different source clocks. Ryan’s active desk also showed 482 nationwide alerts. His grouping rules are unknown. These totals cannot be treated as competing counts of an identical unit. Neither 29.15 nor 100 is an independent measure of actual damage.

### Can we correlate the two scores?

I took six paired readings of Ryan’s displayed WIS and our badge endpoint at roughly one-minute intervals. The API response date repeated once, so these samples are neither independent nor exactly synchronized. Times below are UTC.

| Sample time | Ryan WIS | Our HTTP date, time only | Our active records | Our WIS |
|---|---:|---|---:|---:|
| 01:28:01 | 29.15 | 01:27:06 | 602 | 100 |
| 01:28:59 | 29.15 | 01:28:17 | 602 | 100 |
| 01:29:57 | 29.15 | 01:29:20 | 602 | 100 |
| 01:30:55 | 29.08 | 01:30:32 | 551 | 100 |
| 01:31:53 | 28.90 | 01:30:32 | 551 | 100 |
| 01:32:51 | 28.73 | 01:31:53 | 551 | 100 |

**The correlation is undefined.** Our WIS has zero variance across these observations. The record count fell by 51 between the third and fourth samples, yet our display never moved. This proves a loss of sensitivity in this window. It cannot establish the usual correlation, frequency of saturation or relative forecast skill.

### How Ryan creates utility

These are observations and first-party methodology claims from the **rendered** [live page and its two expanded explanations](https://ryanhallyall.com/live#scores). An indexed copy of the same URL described an older, open-ended DOS and different WIS labels. The product visible in the browser used the scales below. The exact weights, source joins and calibration code were not available.

| Design choice | How it works | What it buys the visitor |
|---|---|---|
| A consistent entry point | Compact WIS in the header, a larger dial with the current band highlighted, a sentence about local relevance, then history and expandable reasons. On mobile WIS precedes DOS. | A quick glance can turn into an explanation without learning a formula. |
| A defined scale | WIS boundaries at 0, 5, 25, 50, 70 and 90 progress through Quiet, Active, Significant, Major, Extreme and Historic. The team describes a 15-second update target. | Ordinary national activity has room to move. Top readings have named historical reference points. |
| Multiple kinds of evidence | The team describes peak severity, geographic reach and people affected, using warnings, radar, lightning, reports and hazard-specific observations. It excludes audience size and camera activity from WIS. | A concentrated violent event and several simultaneous events can both matter. The page describes conditions beyond alert issuance. |
| Time and attribution | A 24-hour trace, earlier reading, hourly difference, high, update time and named causes accompany the value. | A returning reader can distinguish a rebound from a peak. An example of a driver explains what matters, even when point contributions are unavailable. |
| A separate planning product | DOS shows seven weather days rolling over at 12 UTC. The leading hazard dominates. A different hazard in other states can add less than a point. Official storm, fire, rainfall, winter and tropical outlooks inform it. | Today’s activity and a potential event later this week can diverge without contradiction. |
| Explicit uncertainty | DOS distinguishes expected magnitude from a plausible upper scenario. Its standby guide starts at 5, with the strongest live posture above 7 limited to Days 1–3. Missing inputs get a lower-bound marker. No usable forecast means no value. | The range tells people when to revisit. A ceiling is neither a probability nor a guaranteed maximum. |
| A next step | Coverage status, live programming, local warning lookup, radar, recent reports and notification signup sit on the same page. | The score serves an actual decision. Stream scheduling remains separate from meteorology. |

**What Ryan does unusually well.** His examples acknowledge the limits of a national number. He reports 65.92 for the Joplin area alone and distinguishes Helene’s retrospective 99.02 from 83.48 using information available at the time. A retrospective reconstruction can look better than a live system. Our evaluations should freeze what was actually known at each timestamp.

**Where to be skeptical.** The DOS explainer reports streaming on 16/403, 24/41 and 13/14 same-morning severe forecast days across its three bands. That is evidence about programming decisions in a small high-end sample. It establishes neither local forecast accuracy nor improved safety. The page also described heat, cold and wind integration as incomplete while naming wind on later days. The source behind that distinction was unclear. Two decimal places can imply more certainty than is documented. On a phone the reasons are below the initial view and collapsed. Put our first reason in plain sight.

The visible hierarchy and decision paths explain why this experience *could* be useful. No interviews, audience analytics or independent validation of Ryan’s proprietary scores were available.

## Why our number stops working

The [original WIS commit](https://github.com/jelrod27/Weather-application-/commit/b0e18c6b404dd7dfa166d34482a3f1c47337c237) credits Ryan’s indicator. Our [About page](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/app/about/page.tsx#L112-L125) accurately describes a US alert summary. The [calculation](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/services/nws-alerts-service.ts#L503-L569) still uses the original fixed weights. I found no empirical basis for the normalization in either source.

```text
points = 12 × Extreme + 9 × Severe + 4 × Moderate + 1 × Minor
display = min(100, round(points / 600 × 100))
LOW 0–24     MODERATE 25–49     HIGH 50–74     EXTREME 75–100
```

The inputs are Common Alerting Protocol (CAP) severity fields. Unknown adds zero. Urgency is collected but unused. Hazard, certainty, affected place, time remaining, onset, change, reports and outlooks have no effect once a row qualifies. The three [product counts](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/services/nws-alerts-service.ts#L200-L225) instead use words in the event name. That is why the numbers beside the score cannot explain it.

| Replay from the same snapshot | Weighted points | Before rounding and cap | Shown |
|---|---:|---:|---:|
| Navbar, 1 Extreme / 177 Severe / 163 Moderate / 254 Minor / 7 Unknown | 2,511 | 418.5 | 100 |
| Desk, 1 / 156 / 84 / 171 / 7 | 1,923 | 320.5 | 100 |
| Only the 123 Flood Warnings, all Severe | 1,107 | 184.5 | 100 |
| Other 296 desk rows | 816 | 136 | 100 |
| Also remove 39 Gale Warnings and 129 Small Craft Advisories | 531 | 88.5 | 89 |

The last three rows are sensitivity tests. All those products matter to the people affected. Flood Warnings and Flash Flood Warnings are [distinct NWS products](https://www.weather.gov/safety/flood-watch-warning). The desk sample contained 123 of the former and zero of the latter. Ryan’s “0” for flash flooding on his active desk was compatible with substantial river flooding.

**Two more tests expose the design problem.** One Extreme record and twelve Minor records both yield 2 LOW. A set of 150 Moderate records yields 100 and adding an Extreme changes nothing. Raising the divisor would move the ceiling while preserving the false equivalence. Equally, a low score during one serious warning can be valid for national volume. It is dangerous to infer anything about a specific place from it.

**Issued now can mean expected later.** Joining all 419 desk IDs back to the NWS collection showed 153 (36.5%) with an onset after capture. Those rows alone contributed 653 points, enough for 100. The [mapper](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/services/nws-alerts-service.ts#L127-L187) retains effective, expires and ends but drops onset. Keep issued warnings visible immediately. Distinguish their validity, expected hazard window and actual observations in the copy.

### Three signals compete for attention

- On a 390 × 844 phone the first screen showed the pin control, sharing buttons, national 100 and count chips. Local detail came after the national maximum outlook, ticker and filters. The [page sequence](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/app/warnings/warnings-client.tsx#L90-L319) undercuts the pin-first promise. [Our navigation](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/components/navigation.tsx#L173-L198) also gives the badge different visibility across layouts.
- A [row](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/components/warnings/alert-lane.tsx#L42-L53) adds a decimal such as 5.3 beside a countdown. This [individual Priority](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/bitwatch/priority.ts) is separate from WIS and [sorting](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/warnings/priority.ts). A standard Flash Flood Warning scores 6.2 yet ranks above a Severe Thunderstorm Warning at 6.8. Replace it with the hazard, official threat evidence where available and labeled timing.
- We already have the building blocks Ryan’s national score cannot supply for a person. Preserve [point and polygon matching](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/bitwatch/match.ts), [nearby separation](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/warnings/local-ranking.ts), [official instructions and radar](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/components/warnings/warning-detail-body.tsx), and the [separate takeover](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/components/alerts/warning-takeover.tsx) for [three short-fuse products](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/services/severe-alert-filter.ts). Keep [Protected Places and public browsing](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/CONTEXT.md) separate.

## Fix first — one event can cover several places

**Production reproduction.** With default filters and no account, I set the pin to Mount Shasta, CA. At 01:28:20 UTC our [point response](https://www.16bitweather.co/api/weather/alerts?detail=1&point=41.40932%2C-122.19501) included the same [California warning message](https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.849a765857d19ef8d8670a235a8a8e8b810ce498.001.1) as the [NWS point lookup](https://api.weather.gov/alerts/active?status=actual&point=41.40932,-122.19501) checked at 01:28:41. The screen showed “On you 0” and reported no matches. At 01:29:21 the point result was unchanged and the desk showed one. An Oswego, NY control showed its Lake Effect Snow Warning on both visits. No delivery or subscriber behavior was tested.

**Why the 602 and 419 diverged.** The [badge](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/components/wis-badge.tsx) polls [direct active data](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/app/api/weather/wis/route.ts) every five minutes. The [desk](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/hooks/useWarningsDesk.ts#L47-L115) requests [canonical data with a live fallback](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/app/api/weather/alerts/route.ts#L46-L115) every 15 seconds. More frequent polling cannot fix a difference in the unit counted.

| Step at 01:27:02 UTC | Result |
|---|---|
| Capture the NWS national response, updated 01:25:59 UTC | 718 features |
| Run [live selection](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/services/nws-alerts-service.ts#L414-L435) with the clock fixed | 602 surviving source records, matching all badge counts |
| Run [reconciliation](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/bitwatch/ingest.ts#L111-L145) with an empty prior map | 419 event keys, matching **all 419** desk source IDs |
| Compare unique pairs of event ID and geographic code (UGC) | 1,330 before and 878 after. 87 event keys had multiple rows. The 452 absent pairs included 165 for warning products. These are coverage differences, not a count of missed people or deliveries. |

The [active selector](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/warnings/active-alerts.ts) handles revisions by segment. Reconciliation then stores one display record per event key, so the last segment wins. The [desk hook](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/hooks/useWarningsDesk.ts#L117-L169) keeps only confirmation keys from the point query. If the exact segment is absent from national rows, there is nothing to confirm. A broader event-ID match would risk displaying another region’s text. See the [NWS CAP documentation](https://www.weather.gov/documentation/services-web-alerts) and [VTEC reference](https://www.weather.gov/vtec/) for the underlying products and tracking codes.

### Regression case before the fix

Use the two original features in [replaySubset](./wis-snapshot-2026-12-26.json), the saved clock and city pin. Map each feature via `mapNwsFeatureToDetail`, run `selectActiveAlerts`, and create `pointConfirmationKeys` from the California message. Compare `splitLocalWarnings` on both rows with the display rows returned by `reconcileWithActiveSnapshot` in each order.

| Both messages share event KMFR.WS.W.0009.2026 | Pre-fix local matches | Required |
|---|---:|---|
| Both independent segments retained | 1 | 1 California |
| California then Oregon | 0 | 1 California |
| Oregon then California | 1 | 1 California |

I verified all three results against the saved file. This proves order sensitivity. It does not establish what changed on the server between browser visits.

**Fix criteria.** Keep every surviving segment and its own instructions through storage, APIs, matching, detail links and maps. Group by verified event ID only for national totals. Keep provisional identifiers separate. Reconcile current point records directly into the unfiltered local result, respecting polygon precedence, segment identity, cancellations and stale revisions. If sources disagree and coverage cannot be resolved, show an explicit uncertainty state with a link to NWS. Never silently return zero. Test both states, reversed input, a cancellation in just one state, missing geometry, expired records, a stale point response after a pin switch and a national filter that excludes a matching warning. Audit other consumers of the shared store separately.

## Proposed visitor experience

The following sketches use the archived example. They illustrate a proposed interface, not live guidance.

```text
MOUNT SHASTA, CA                          Change place
Winter Storm Warning                       NWS Medford
Issued Dec 25 at 2:36 pm PST
Expected Dec 26 from 1 am to 10 pm PST
[Read official instructions]  [View warning area]

Nearby                                      View list

U.S. ALERT ACTIVITY                         5:27 pm PST
Flood Warnings span 21 states.
Lake Effect Snow Warning in New York.
[See flood warnings]   [See winter warnings]   [Sources]

THUNDERSTORM OUTLOOK                        Days 1–3
[View SPC outlooks]
```

The 21 states come from distinct state prefixes on the 123 Flood Warning records. Do not label a whole state as covered. The example warning's message expired at 4 am, while the forecast hazard ended at 10 pm. The [current countdown](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/components/warnings/warning-detail-body.tsx#L55-L79) uses message expiry. Show the expected interval separately and revalidate on message expiry. An expired message cannot establish that the hazard ended.

| Visitor | First answer | Next action |
|---|---|---|
| Matching pin | Place, named product, source, timing and official instructions before sharing, national counts or filters | Read the correct segment, inspect coverage or radar |
| Supported pin with no match | “No matching NWS warning for this pin as of [time].” Keep watches and advisories visible by name. | Inspect nearby warnings or change the pin |
| No pin | “Check a place for warnings” with manual search. National summary directly below. | Set a pin without an account or browse the US |
| Outside supported coverage, delayed or incomplete data | State which check could not be completed, when it last succeeded and where to verify | Retry or open the relevant official source. Never show zero as a substitute. |
| National follower | Direct link to a US section with named hazards and changes since last hour | Select a driver to open the matching rows and map without changing the pin |

**Navigation.** Replace the pulsing national number with a stable “US alerts” link to the national section. For a verified matching warning, prioritize a separate place-specific link labeled with the warning type. Avoid bouncing counters, color-only meaning or repeated screen-reader announcements. Keep sharing and educational content below the local result. Use absolute local timestamps with time zones.

**Why and what changed.** Select one urgent named hazard and one widespread pattern using verified event and geographic data. For example, a single Tornado Warning should take the first line even while 123 Flood Warnings dominate volume. Give marine products their own visible category. Explain which alerts are new, updated or ended, with links to underlying records. Label trend units explicitly, e.g. “3 new warnings, 2 ended in the last hour” instead of a net +1. Show an accessible text equivalent of the 24-hour history. Only use comparable, complete snapshots. Omit comparisons during a gap. Use deterministic copy based on the same data as the drill-down.

**Planning.** Start with the existing [SPC Days 1–3 tabs](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/components/severe/SPCOutlookTabs.tsx) and [Day 1 strip](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/components/warnings/spc-day1-strip.tsx). State the forecast hazard, geography, issue and validity times. The national convective maximum tells little about winter storms. Do not infer a pin’s risk from it. The [SPC service](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/services/spc-outlook-service.ts) maps a 404 to an empty collection, so validate availability before calling any day quiet. Expand to other outlooks only when each source has validated coverage. A seven-day broadcast staffing index has no clear decision to serve here.

## If we keep a number, give it a testable meaning

| Candidate | Advantage | Principal weakness | Decision |
|---|---|---|---|
| Change 600 or add a logarithm | Cheapest way to reduce clipping | Still sensitive to issuance volume, segment order and missing data | Reject as a stand-alone fix |
| Copy a multi-sensor intensity index | Could capture hazards before a warning appears | Requires validated radar, lightning, exposure, historic replay and source health. Our alert records cannot reproduce Ryan’s score. | Defer |
| Show named hazards, places and change | Understandable immediately, checkable against the list | Less compact for experienced national followers | Ship first after coverage fixes |
| Add a historical activity percentile | Answers “Is this an unusually busy time for US warnings?” | Needs consistent history and may be read as personal probability | Test alongside the text-only version |

**Prototype in shadow mode.** Compare two simple baselines, distinct active warning events and distinct affected land zones per hazard family. For the latter, count the union of current land zones within each family. Keep marine products separate and report missing geometry or identifiers. Avoid adding overlapping zones across families. Calculate the percentile of each family against comparable complete snapshots for that season and hour, with explicit treatment of ties and zero. Start by showing a comparison for the leading named family only, for example “More flood warnings than in 9 of 10 comparable hours.” This example is illustrative. Do not use it without the historical denominator. Show sample size, scope and dates in a disclosure.

Test whether a national roll-up adds anything beyond the top two families. If tested, rank the **maximum family percentile against the historical distribution of that maximum** so more families do not automatically inflate the result. Keep the individual urgent hazard visible regardless of percentile. Do not label a percentile as danger, likelihood or a percentage of people affected. Exclude the [flat 36 people/km² estimate](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/bitwatch/coverage.ts#L3-L67). Any later population weighting needs independently validated geographic exposure, overlap removal and rural-event safeguards.

### Delivery order and release gates

| Order | Work | Required evidence |
|---|---|---|
| P0 · Correctness | Fix segment retention and local results. Isolate optional map/report failures from warning retrieval. | Both order tests pass. No known false-empty fixture. No local warning suppressed by a browse filter or optional feed outage. |
| P1 · Immediate utility | Move pin status and official detail first. Replace WIS and per-row decimals with named evidence. Use one versioned national snapshot for summary, counts and links. | Same snapshot ID yields identical totals. Every driver opens the correct set. Mobile readers can find the local result before national content. |
| P2 · Return visits | Retain compact time-stamped national aggregates and lifecycle changes. Add hour comparison, daily high, gaps and separate SPC planning. | Delayed, partial, fallback and missing inputs visibly differ. No invented zero or trend across gaps. |
| P3 · Conditional number | Replay candidate measures across seasons and held-out events, then test with users. | Publish only if a number improves interpretation over the text version without making local decisions worse. |

For P1 expose source observation time, retrieval time, scope, completeness, freshness, revision and driver IDs. Both routes should read the same published national snapshot. Keep filtered and point responses out of national totals. Preserve the legacy API during migration. [Canonical loading](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/bitwatch/ingest.ts#L443-L475) already has an observation time that the desk drops. The [bounded snapshot helper](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/services/nws-alerts-service.ts#L299-L368) needs review before reuse because it truncates pages above 500 and we observed 718 features in one response. The [historic collection](https://github.com/jelrod27/16-bit-weather/blob/108356496d00c1149e3f20cb7172408c21b57fcb/lib/bitwatch/ingest.ts#L330-L399) covers selected short-fuse products, so validate a broader archive or accumulate history before making comparative claims.

## How to know whether this works

1. **Baseline the current system.** Log complete national snapshots every five minutes for at least 30 days. Track minutes pinned at 100, time in each band, stale intervals, distinct readings, badge/desk disagreement and changes missed at the ceiling. Do not log personal coordinates. Extend across seasons before calibration.
2. **Measure agreement honestly.** Pair comparable timestamps with permitted public observations of Ryan’s WIS, separating methodology versions. Report coverage, rank correlation and direction of change by hazard and day, with uncertainty grouped by weather day. Compare DOS only to forecast outcomes at matching lead times. Ryan’s number is a benchmark for behavior, never the truth target.
3. **Replay hard cases.** Include a quiet period, a rural tornado, prolonged river flooding, active marine zones, a winter system with future onset, a tropical event, duplicate updates, partial cancellation and outages. Use only evidence available at each time. Have reviewers grade prominence and explanation independently. Hold out entire storms and seasons.
4. **Run a comprehension test.** Start with 12 participants split between local checkers and weather followers, including mobile and assistive technology users. Counterbalance the current view, text-first view and text plus percentile on archived scenarios. Ask “Does this cover your place?”, “When?”, “What changed nationally?” and “Where is the official instruction?” Record time, correctness and any false reassurance. Never withhold a live warning for an experiment.
5. **Proposed gates.** Require zero known false-empty replay results, no use of an unavailable state as reassurance, and at least 11/12 correctly distinguishing national from local within ten seconds in the formative round. Any safety misunderstanding triggers review. Validate with a larger study before broad rollout. Keep the number only if it improves correct national comparisons over text alone without slowing access to official instructions. Treat repeat use and click-through as secondary.

**Verification and limits.** Six existing Jest suites passed, 45 tests total, covering NWS alerts, active selection, Bitwatch desk, local ranking, warning coverage and feed failures. The paired-message replay exposed behavior outside those passing tests. I also checked live desktop and mobile layouts and verified the saved subset with the actual functions. The study used read-only production checks and local replays. It did not test notification delivery. A short live sample cannot establish how often the score saturates, how many users encountered a mismatch or whether a new design improves outcomes.
