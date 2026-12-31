-- Apply after the old flight lookup is retired. Removes its monthly counts.
DROP FUNCTION IF EXISTS public.increment_aeroapi_usage(integer);
DROP TABLE IF EXISTS public.aeroapi_usage;
