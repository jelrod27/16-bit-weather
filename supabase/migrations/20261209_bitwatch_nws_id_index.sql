-- Speed up /warnings/[id] canonical lookup by nws_id and recent updated_at fallback scan.
CREATE INDEX IF NOT EXISTS idx_bitwatch_warning_events_nws_id
  ON public.bitwatch_warning_events (nws_id);

CREATE INDEX IF NOT EXISTS idx_bitwatch_warning_events_updated_at
  ON public.bitwatch_warning_events (updated_at DESC);
