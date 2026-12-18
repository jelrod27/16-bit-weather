-- One row per hashed environment, bucket and caller. Only the server can claim
-- a slot. Use the database clock so every application instance shares a window.
CREATE TABLE public.api_rate_limits (
  key_hash text PRIMARY KEY CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  hourly_count integer NOT NULL,
  burst_count integer NOT NULL,
  reset_ms bigint NOT NULL,
  burst_reset_ms bigint NOT NULL
);
CREATE INDEX api_rate_limits_expiry ON public.api_rate_limits (reset_ms);
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_rate_limits TO service_role;

CREATE FUNCTION public.claim_api_rate_limit(
  p_key_hash text, p_hourly integer, p_burst integer, p_burst_ms integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  counters public.api_rate_limits%ROWTYPE;
  now_ms bigint;
  allowed boolean;
  new_window boolean;
BEGIN
  IF p_hourly IS NULL OR p_hourly < 1 OR p_burst IS NULL OR p_burst < 1
    OR p_burst_ms IS NULL OR p_burst_ms NOT BETWEEN 1 AND 3600000 THEN
    RAISE EXCEPTION 'Invalid quota settings';
  END IF;

  -- Lock the current window. On a concurrent first claim, retry the read
  -- after the winning insert commits. Cleanup can also remove an expired row.
  LOOP
    SELECT * INTO counters FROM public.api_rate_limits WHERE key_hash = p_key_hash FOR UPDATE;
    EXIT WHEN FOUND;
    INSERT INTO public.api_rate_limits VALUES (p_key_hash, 0, 0, 0, 0)
      ON CONFLICT DO NOTHING RETURNING * INTO counters;
    EXIT WHEN FOUND;
  END LOOP;

  now_ms := floor(extract(epoch FROM clock_timestamp()) * 1000);
  new_window := counters.reset_ms <= now_ms;
  IF new_window THEN
    counters.hourly_count := 0;
    counters.reset_ms := now_ms + 3600000;
  END IF;
  IF new_window OR counters.burst_reset_ms <= now_ms THEN
    counters.burst_count := 0;
    counters.burst_reset_ms := least(now_ms + p_burst_ms, counters.reset_ms);
  END IF;

  allowed := counters.hourly_count < p_hourly AND counters.burst_count < p_burst;
  IF allowed THEN
    counters.hourly_count := counters.hourly_count + 1;
    counters.burst_count := counters.burst_count + 1;
    UPDATE public.api_rate_limits SET
      hourly_count = counters.hourly_count, burst_count = counters.burst_count,
      reset_ms = counters.reset_ms, burst_reset_ms = counters.burst_reset_ms
    WHERE key_hash = p_key_hash;
  END IF;

  -- Amortize cleanup over new windows. Never evict an active budget.
  IF new_window THEN
    DELETE FROM public.api_rate_limits WHERE key_hash IN (
      SELECT key_hash FROM public.api_rate_limits WHERE reset_ms <= now_ms
      ORDER BY reset_ms LIMIT 16 FOR UPDATE SKIP LOCKED
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', allowed,
    'remaining', greatest(0, p_hourly - counters.hourly_count),
    'burstRemaining', greatest(0, p_burst - counters.burst_count),
    'resetTime', counters.reset_ms,
    'burstResetTime', counters.burst_reset_ms
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_api_rate_limit(text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_api_rate_limit(text, integer, integer, integer) TO service_role;
