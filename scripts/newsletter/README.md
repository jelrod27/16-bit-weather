# Newsletter generator

Generates the 16bitweather.co weekly blog posts on two cadences.

- **Wednesday — topic deep-dive.** Pulls one of 16 topics via weighted-random rotation, finds a current-news angle, writes a 600–900-word piece.
- **Sunday — Rearview + Roadmap.** Recap of past 7 days using real data (Iowa Mesonet, NOAA SPC, NOAA SWPC, USGS), dated NOAA/WPC Lower 48 forecast discussions, and seven UTC days of point forecasts for nine named cities. Source coverage and publication rules are defined by [issue #675](https://github.com/jelrod27/16-bit-weather/issues/675), phase 2.

See [`planning/prds/PRD-newsletter-redesign.md`](../../planning/prds/PRD-newsletter-redesign.md) for the design.

Wednesday titles use a complete opening sentence or section heading when it fits. A short subject or the topic itself is the fallback. The image selector can return fewer than three matches. It keeps only on-topic images with anchors in the draft and uses the generated banner when no inline image fits. Article tags come from the topic.

## Layout

```
scripts/newsletter/
  index.ts                 # CLI entrypoint
  topics.ts                # 16-topic catalog + weighted-random selection
  voice.ts                 # voice spec + forbidden-phrase regex sweep
  state.ts                 # frontmatter-based history queries (12-week lookback)
  images.ts                # 51-entry public-domain image catalog + selectImages
  validate-images.ts       # HEAD/ranged-GET validator for the catalog
  openai.ts                # OpenAI Responses API client
  repetition.ts            # Similarity judge and key-phrase extraction
  news.ts                  # news-angle finder hitting /api/news/rss
  wednesday.ts             # Wednesday topic pipeline
  sunday.ts                # Sunday Rearview + Roadmap pipeline
  publish.ts               # public post, source audit and publication receipt writer
  data/
    mesonet.ts             # Iowa State Mesonet (NWS warnings archive)
    spc-reports.ts         # NOAA SPC daily storm reports
    space-weather.ts       # NOAA SWPC summary
    earthquakes.ts         # USGS FDSN significant/M4.5+ interval queries
    forecast.ts            # Open-Meteo seven UTC days of city point forecasts
    wpc-discussions.ts     # NOAA/WPC short and extended Lower 48 discussions
```

## Run locally

```bash
# Wednesday topic deep-dive (writes a publishable blog post and source audit)
OPENAI_API_KEY=sk-... npx tsx scripts/newsletter/index.ts --cadence wednesday

# Sunday rearview + roadmap
OPENAI_API_KEY=sk-... npx tsx scripts/newsletter/index.ts --cadence sunday

# Dry-run — generates without writing a candidate; preserves run/coverage diagnostics
OPENAI_API_KEY=sk-... npx tsx scripts/newsletter/index.ts --cadence wednesday --dry-run
```

`NEWSLETTER_OPENAI_MODEL` is optional and defaults to `gpt-5.6-luna`. Both editions use medium reasoning effort for drafting and editorial checks. The request budget includes an additional 4,096 tokens for reasoning.

## Validate the image catalog

```bash
npm run validate:images
```

Exits non-zero on any non-200 URL. Run after editing `images.ts`.

## Manual workflow dispatch

Both workflows accept a `dry_run` boolean input.

- `gh workflow run newsletter-wednesday.yml` — schedule a real run
- `gh workflow run newsletter-wednesday.yml -f dry_run=true` — dry run only
- `gh workflow run newsletter-sunday.yml` — create next Sunday outlook candidate for review
- `gh workflow run newsletter-sunday.yml -f dry_run=true`

## Inspect run metadata

Every generated post records its run state in YAML frontmatter:

```yaml
cadence: wednesday_topic
topic_slug: volcanoes
topic_title: Volcanoes & Atmospheric Impact
theme: Mid-Atlantic SO2 plume reaches stratosphere
opener_hash: 7d2f9e10
key_phrases:
  - sulfate aerosol blanket
  - VAAC bulletin radius
similarity_max: 0.42
similarity_judge: gpt-5.6-luna
model_used: gpt-5.6-luna
images_used:
  - st-helens-eruption-1980
  - eyjafjallajokull-2010
generation_retries: 1
word_count: 742
```

Use `rg -l 'cadence: wednesday_topic' content/blog/*.md` to find all Wednesday posts. The 12-week lookback is computed from the `date` field.

## Failure modes

- **Valid empty archive query** → observed zero within that query scope. HTTP failures, absent payloads, malformed records and missing SPC days remain unknown. No usable Sunday evidence means a fatal run with an audit and no narrative.
- **Image catalog starved** → Wednesday can publish without body images if the topic pool is exhausted; Sunday uses partial relevant lanes. Expand catalog (`scripts/newsletter/images.ts`) when a topic repeatedly falls back to the generated OG hero.
- **OpenAI 429 / 5xx** → wrapper bubbles up the status. Re-run after a cool-down or upgrade rate limits.
- **Voice violations** → up to 2 regenerations. After that, post persists with violations recorded — the next run will see them in the deny list.
- **Similarity > 0.85** → up to 2 regenerations with trigger phrases injected into deny list. Persists either way; the score lands in `similarity_max` for trend monitoring.
- **Sunday weekday/date mismatch** → generation calculates weekday labels from explicit valid dates inside the edition's reporting window or covered city forecast days, including after a similarity rewrite. The prompt supplies both reporting-day and forecast-day calendars. Dates, event details, quoted examples and source disclosures are preserved. Invalid dates, unsupported aggregate clock claims and out-of-window contradictions still enter the existing two-retry budget and block publication if unresolved. The publication validator checks saved candidates without repairing them.
- **City forecast request fails** → retry a transient failure once, then try the site's existing forecast API with `timezone=UTC`. The same explicit dates, units and daily-value checks apply to both paths. The audit records both access attempts and the URL that supplied the selected data. Publish/deploy the UTC route support before relying on the fallback. All six U.S. cities need seven validated days, and both WPC discussions must be usable, before Sunday prose or publication proceeds. The pure policy in `lib/newsletter/source-quality.ts` is enforced by generation, shared publication validation, manual review/promotion and PR CI. Draft review skips receipt verification only; missing core sections still block it. Missing core sections hold the edition with a retained audit rather than producing an incomplete publishing PR.

## Curating the topic catalog

`topics.ts` holds 16 entries with extended descriptions used as system prompt context. To add a topic, append a slug to `TOPIC_SLUGS`, add the entry to `TOPICS`, and update `TOPIC_NEIGHBORS` in `images.ts` so the image pool can fall back gracefully.

## Curating the image catalog

`images.ts` holds the verified public-domain/attribution-compatible catalog. To add: append an `ImageEntry`, run `npm run validate:images`, fix any 404s. Sources used: NASA SDO, NOAA NESDIS GOES-16, NOAA SWPC, NOAA OPC, NOAA CPC, NOAA SPC, USGS, USDA Drought Monitor, Wikimedia Commons via `Special:FilePath`.

Both newsletter workflows run a hard post gate before opening a PR:

```bash
npx tsx scripts/newsletter/validate-post.ts content/blog/<post>.md --audit
```

Sunday generation also checks explicit calendar consistency before selecting images or writing a post. `temporalReference` supplies deterministic UTC forecast dates/weekdays and compact clock summaries for every validated SPC report, including reports outside the prompt's 20-example cap. Aggregate local-clock summaries use IANA daylight-saving rules only for unambiguous statewide zones; split-zone or unsupported states remain unknown. The original report timestamp is not a bulletin publication timestamp.

The temporal gate rejects supported explicit forms such as `Wednesday into Thursday (November 12–13)` when the edition's dated evidence implies Thursday–Friday. It also rejects an entire dated SPC report log described as all morning/afternoon when its complete saved clock evidence disagrees or cannot support that assertion. Prefer exact UTC report-time bounds. Contradictions enter the existing two-retry correction budget; exhaustion or a contradictory similarity rewrite fails generation. Changed Sunday posts and the publication CLI repeat the check, so a refreshed receipt does not bypass it.

Sunday drafts also receive per-day SPC counts and coverage, the leading counties across all validated rows, and up to 20 examples sampled across reporting days. Missing days carry a null count. Partial counts are lower bounds. The writer receives earthquake observations without the USGS tsunami flag. Each city audit saves the selected UTC daily values, including after recovery through the site forecast API.

The same retry and publication checks catch single-day storm totals above the available count, counts for unavailable days, unsupported damage rankings, tsunami assessments and local times inferred from daily city temperatures. Simple statements with one city, one weekday and one Fahrenheit value are checked against the saved high or low, allowing rounding. Archive images show the catalog description, year and credit below the image. Changed Sunday articles need a visible archive label and matching year.

These checks cover specific wording. Editors still need to review complex comparisons, historical claims and weather mechanisms. The calendar check infers an unqualified year from the closest edition date. Quoted lines, fenced examples, comments and the exact generated source disclosure are excluded. Existing articles retain their original audits and receipts.

The validator rejects placeholder images, disallowed image hosts, `images_used` mismatches, and missing `image_audit` metadata when a generated post embeds catalog images. Sunday also checks for obvious narrative/image mismatches such as solar or drought imagery in a tornado/earthquake-led post.


## Coverage and publication

Each Sunday run uses seven **completed noon-to-noon UTC SPC days**, with an exclusive end. A run before noon uses the previous noon as its end. Mesonet and USGS queries use that same interval. Kp and X-ray samples are filtered to it; missing cadence slots prevent a complete-period peak claim. NOAA/WPC short and extended discussions are read as text, checked for an issue time within 18 hours and valid forecast dates, and audited against the next 36 hours and days 3–6 respectively. An unavailable, stale or partly covering discussion is disclosed in the published article; unavailable data cannot support a national pattern claim. Forecast dates start at midnight UTC on the run date and cover seven days. The nine city points illustrate local timing; they are not evidence for a regional jet stream, MJO, ridge or trough analysis.

On Wednesdays and Sundays, GitHub Actions attempts the edition at 12:17, 13:29, 14:37, 16:43, 18:09, and 21:23 UTC. A push to `main` can also recover an edition starting at 12:17 UTC on the edition day. Every publishing run, including manual dispatches and reruns, checks for an existing PR of any state for its cadence and UTC edition date before generating. The per-cadence concurrency group serializes attempts so overlapping runs share that PR check. Automatic attempts skip outside the edition weekday. If they cross midnight UTC during generation, the candidate stays in the run artifacts. Manual publishing runs can recover off cadence and recheck the candidate date if it changes during generation. Manual dry runs can still generate a preview for an existing edition.

GitHub can delay or drop scheduled events. The preflight logs the triggering cron expression and its actual start in UTC. Compare that with the run creation time and job start time to distinguish scheduler delays from runner queuing or generation failures. A main push provides a separate trigger on active edition days. Both paths run inside GitHub Actions with the existing credentials. [GitHub's schedule behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

A successful generation opens a publishing PR with the public post, source audit and content-bound publication receipt. An editor reviews the prose and source claims, then merges after the protected branch checks pass. Vercel deploys from `main`. The PR lists source gaps and links to the workflow summary for the full coverage and image checks. Partial side-source coverage does not require a separate promotion. Missing core Sunday forecasts hold the edition. The raw source audit stays in the repository. Its reader-facing coverage disclosure appears in an expandable section on the blog page.

Collectors return validated values plus a source audit. The audit records URL, retrieval time, requested interval, actual contiguous coverage, observation bounds, record count, expected/observed units and reasons for gaps. WPC text snapshots are retained in the audit because the public latest-discussion URLs change after publication. A valid zero is usable evidence. Missing, malformed, stale and unsupported data never become zero, quiet conditions or a complete weekly ranking. NWS totals here cover only unique TO.W/SV.W/FF.W/MA.W/EW.W events issued in the interval; other polygon products, watches and zone warnings are outside the labeled scope. SPC reports are preliminary reports, not a count of confirmed tornadoes.

`newsletter-output/run.json` distinguishes `complete`, `partial` and `fatal`, plus the generation/validation/ready stage. Complete and partial generation return exit 0; fatal generation or validation returns exit 1. `newsletter-output/coverage.json` survives later model/validation failures. Workflows upload the run report, source audits and generated posts even on failure. Failed or invalid output never opens a PR. No key is needed for collection/tests; generation still requires an OpenAI API key.

- **Complete:** writes `content/blog/<post>.md`, a source audit and a content-bound `complete` receipt. The workflow opens a normal PR for editorial review and manual merge.
- **Partial:** when core Sunday requirements pass, writes the same public post, audit and receipt bundle, using the `disclosed-partial` decision and recording each side-source limitation. The post retains its honest `partial` coverage status and reader-visible disclosure. An editor decides whether the article is ready to merge. Automatic receipts identify `newsletter-automation`, not a human reviewer.
- **Fatal:** no evidence-based narrative is generated; the failure report remains an artifact. A later validation failure retains the candidate for inspection but opens no PR.

Wednesday's existing aggregator cannot establish original-source completeness. Its bounded headline sample remains marked partial; the curated topic outline permits an evergreen educational article when headlines fail. Any current-event claims must stay within the supplied evidence, with source links and dates. CI validates the publication bundle; an editorial merge approves the prose for publication.

All new or changed generated public posts must pass the same coverage gate in PR CI. Public loaders accept complete and disclosed-partial posts with valid receipts, and exclude invalid or unreceipted candidates from listings, direct slug lookup, related posts, RSS, sitemap, education highlights and generation history. CI rejects added or edited newsletter drafts without a corresponding public post. `lib/newsletter/legacy-posts.json` contains hashes of pre-gate posts so unchanged historical posts remain visible without editing their frontmatter. It is a fixed compatibility snapshot, not a way to exempt new posts. Changed legacy generated posts still require a valid audit and receipt.

`lib/newsletter/legacy-source-policy.json` preserves read access to the two already-published October 18/25 editions that predate the WPC core-source requirement. Its article and audit hashes were checked against `origin/main`. Both files and the original filename must match exactly, and the normal receipt checks still apply. This fixed snapshot is not extended for new candidates. Publication validation (`requireAudit`) and draft review always enforce current core sources, including for these historical bytes; edited articles/audits cannot acquire an exemption by refreshing their receipt. Historical content and audits are not rewritten.

## Editorial publishing requirements

Store `OPENAI_API_KEY` in the production environment for generation. Use a GitHub fine-grained personal access token for `CONTENT_BOT_TOKEN`. It needs Contents and Pull requests read/write access to push the generated branch and open its PR, as documented in `.github/GITHUB_SECRETS_REQUIRED.md`. No admin bypass, additional token, or weaker branch protection is used.

GitHub's protected `main` branch continues to require passing CI and preview checks, an up-to-date branch and resolved review conversations. Failed checks or unresolved review findings keep the PR open. Failure to create the PR fails the generating workflow. Dry runs never create or merge a PR; normal runs create the PR and leave merging to an editor.

Each workflow records the generated SHA in a `newsletter-generated-head` HTML comment in the PR body. The required Unit Tests job reads the current record through the GitHub API and verifies it against the current PR head before installing dependencies. A merge update from `main`, including Mergify's in-place merge update, carries forward the recorded approval only when Git history proves that every subsequent commit merges history from the GitHub event's `main` snapshot and preserves the exact reviewed PR diff. CI still validates the updated commit. Edits, rebases and unverifiable histories require a new editorial approval. Missing or duplicate records, stale runs and non-PR dispatches on generated branches fail the guard.

For older editions that already have auto-merge enabled, disable it with `gh pr merge <PR> --disable-auto` before editing. After corrections, regenerate the publication receipt if article or audit bytes changed, push and review the changes, then record the reviewed SHA in the generated-head comment and rerun CI. Merge the PR or explicitly queue it after review. The workflow only reads the approval record. Review receipts document source limitations.

## Legacy drafts: optional human review and promotion

New weekly runs already produce publishing PRs. These commands remain available for drafts retained from the previous workflow or for an editor who wants to record a manual review. They are not an extra step for new editions.

1. Read the candidate and its `publication_id` audit. Check source links and exact date windows. Correct unsupported claims in the draft, keeping the generated **Source coverage** disclosure intact. If updating evidence, update the audit and regenerate the disclosure from `coverageDisclosure`; do not turn gaps into complete status without evidence.
2. Create a JSON object mapping **every incomplete source ID** to the disposition taken in the prose. For example:

   ```json
   {
     "swpc-xray": "Retained the available-interval peak, removed the weekly-maximum claim, and disclosed the missing minutes."
   }
   ```

3. Validate and record explicit human review (replace paths/name with the actual candidate, dispositions file and reviewer):

   ```bash
   npx tsx scripts/newsletter/validate-post.ts content/newsletter-drafts/<id>/<post>.md --draft --audit
   npx tsx scripts/newsletter/review.ts record content/newsletter-drafts/<id>/<post>.md --reviewer "Editor name" --acknowledge-limitations --dispositions dispositions.json
   npx tsx scripts/newsletter/review.ts promote content/newsletter-drafts/<id>/<post>.md
   npx tsx scripts/newsletter/validate-post.ts content/blog/<post>.md --audit
   ```

4. Commit the public post, audit and `.review.json` receipt in a reviewed PR. Retain the original audit and reader-visible limitations; promotion does not erase partial coverage. Keep the source candidate for history. The command refuses to overwrite an existing public file. Revisions to already-published posts should be reviewed as candidates, then explicitly replace the public file in the PR with the reviewed bytes.

Every publication receipt binds the **entire candidate (body and frontmatter)** and **exact audit**, normalizing only checkout line endings. Changing either requires a new receipt. Existing human-reviewed `reviewed-partial` receipts remain valid. Receipts are repository records, not cryptographic authentication of a human identity; branch protection and code review remain the authorization boundary. Image catalog/allow-list/narrative checks, gitleaks and existing secret scoping remain required.

## Provider contracts and offline verification

- [SPC daily report window and preliminary report conventions](https://www.spc.noaa.gov/climo/reports/today.html)
- [NOAA planetary K-index](https://www.swpc.noaa.gov/products/planetary-k-index): three-hour observations; the shared full-series parser supports modern `Kp`/`kp`/`kp_index` objects and legacy array rows. The app continues to request its latest eight samples.
- [IEM API](https://mesonet.agron.iastate.edu/api/1/): `vtec/sbw_interval` includes multiple product types/polygon updates; only the labeled warning types are counted, deduplicated by year/WFO/phenomenon/significance/event ID.
- [USGS FDSN query](https://earthquake.usgs.gov/fdsnws/event/1/): exact bounds, M4.5+ and significance >600 as separate queries; truncation and invalid rows require partial status.
- [Open-Meteo forecast API](https://open-meteo.com/en/docs): explicit UTC dates, Fahrenheit and inches; daily array alignment, ranges and units are validated independently for each city.

Recorded payloads in `__tests__/fixtures/newsletter/` include retrieval URLs, UTC times and excerpt limits in `provenance.json`. They prove the inspected NOAA interval had a Kp peak of 7, alongside the actual SPC/IEM/USGS/Open-Meteo schemas. Clearly synthetic cases in `__tests__/newsletter/data-integrity.test.ts` exercise failures and boundary values with a fixed clock. They cover both Kp formats, early-window peaks, zeroes, malformed/stale data, independent failures, missing SPC days, warning identity/window handling, query boundaries and partial city forecasts. `publication.test.ts` exercises both cadences' automatic partial publication, actual public discovery paths, CLI PR preparation, legacy promotion, receipt invalidation and the git-diff PR gate without network or model calls.
