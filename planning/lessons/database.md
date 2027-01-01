# Database operations

## Expiring a large set of warnings

A PostgREST exclusion filter containing every active ID can exceed the URL budget. A single page of IDs can also silently omit rows. [Ingestion](../../lib/bitwatch/ingest.ts) pages through active IDs, computes stale IDs locally and updates bounded groups using encoded inclusion filters.

When changing this path, exercise a small page limit, long encoded IDs and an empty active collection. Check that every stale event is processed and valid events survive. [Ingest tests](../../__tests__/bitwatch-ingest.test.ts) exercise pagination, filter length, lease contention and publication under partial failure. For schema changes also consult the [migration notes](../../supabase/migrations/README.md).
