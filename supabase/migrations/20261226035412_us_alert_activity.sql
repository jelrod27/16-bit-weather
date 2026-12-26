-- Sample independently of the safety-critical ingest. Existing writers leave
-- activity null. Only a versioned, page-checked publication can enter a chart.
set local lock_timeout = '2s';
alter table public.bitwatch_ingest_state add column activity jsonb;
create table public.us_alert_activity (
  bucket timestamptz primary key,
  observed_at timestamptz not null unique,
  captured_at timestamptz not null default now(),
  version smallint not null,
  quality text not null check (quality in ('baseline','verified','incomplete')),
  warnings integer not null,
  segments integer not null,
  unresolved integer not null,
  legacy_wis smallint not null,
  products jsonb not null,
  metrics jsonb
);
alter table public.us_alert_activity enable row level security;
revoke all on public.us_alert_activity from public, anon, authenticated, service_role;
grant select on public.us_alert_activity to service_role;

create schema if not exists weather_history;
revoke all on schema weather_history from public, anon, authenticated;
create function weather_history.sample_activity() returns void
language sql security invoker set search_path = '' set statement_timeout = '10s'
as $$
  delete from public.us_alert_activity where bucket < now() - interval '30 days';
  with state as (
    select last_success_at as observed, activity as a
    from public.bitwatch_ingest_state
    where id = 'nws-alerts' and last_error is null
      and last_success_at between now() - interval '3 minutes' and now()
  ), segments as materialized (
    select e.id, e.updated_at, item->>'event' product, item->>'severity' severity,
      e.id ~ '^[A-Z0-9]{4}\.[A-Z]{2}\.[A-Z]\.[0-9]{4}\.[0-9]{4}$' identified,
      item->'ugc' zones
    from public.bitwatch_warning_events e
    cross join lateral jsonb_array_elements(jsonb_build_array(e.display - 'additionalSegments')
      || coalesce(e.display->'additionalSegments','[]'::jsonb)) item
    where e.status = 'active'
  ), totals as (
    select count(distinct id) filter (where identified and product ~* 'Warning$') w,
      count(*) n, count(*) filter (where not identified) u,
      least(100, round(coalesce(sum(case severity when 'Extreme' then 12 when 'Severe' then 9
        when 'Moderate' then 4 when 'Minor' then 1 else 0 end),0)::numeric / 6)) wis,
      min(updated_at) oldest, max(updated_at) newest
    from segments
  ), products as (
    select product, count(distinct id) events, count(distinct zone) areas
    from segments left join lateral jsonb_array_elements_text(zones) zone on true
    where identified and product is not null group by product
  )
  insert into public.us_alert_activity
    (bucket, observed_at, version, quality, warnings, segments, unresolved, legacy_wis, products, metrics)
  select date_bin('5 minutes', observed, timestamptz '2000-01-01 00:00:00+00'), observed,
    coalesce((a->>'version')::smallint,0),
    case when a is null then 'baseline'
      when a->>'version' = '1' and a->>'complete' = 'true'
        and (a->>'publishedAt')::timestamptz = observed
        and (a->>'sourceAt')::timestamptz between now() - interval '3 minutes' and now()
        and (a->>'segments')::integer = n and (a->'counts'->>'warning')::integer = w
      then 'verified' else 'incomplete' end,
    w,n,u,wis,
    coalesce((select jsonb_object_agg(product,jsonb_build_array(events,areas)) from products),'{}'::jsonb),
    a - 'drivers'
  from state cross join totals
  where (oldest = observed and newest = observed) or (n = 0 and a->>'segments' = '0')
  on conflict do nothing;
$$;
revoke all on function weather_history.sample_activity() from public, anon, authenticated;
select weather_history.sample_activity();

-- Supabase Cron. Rollback stops sampling without touching Bitwatch or the archive:
-- select cron.unschedule('us-alert-activity-v1');
create extension if not exists pg_cron;
select cron.schedule('us-alert-activity-v1','4-59/5 * * * *','select weather_history.sample_activity()');
