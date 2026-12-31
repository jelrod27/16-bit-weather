-- After the old flight lookup is retired, disable its counter.
-- Preserve the RLS-protected monthly totals for historical reconciliation.
DROP FUNCTION IF EXISTS public.increment_aeroapi_usage(integer);
