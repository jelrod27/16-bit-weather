-- Preserve the production minute retry schedule and the original shadow start.
-- No triggers or writes on the delivery path. Never manufacture a missing sample.
set local lock_timeout = '2s';

create table weather_history.sampling_attempts (
  id bigint generated always as identity primary key,
  attempted_at timestamptz not null default now(),
  observed_at timestamptz,
  bucket timestamptz,
  source_at timestamptz,
  published_at timestamptz,
  timing jsonb,
  reconciliation jsonb,
  outcome text not null
);
create index sampling_attempts_time on weather_history.sampling_attempts (attempted_at);
alter table weather_history.sampling_attempts enable row level security;
revoke all on weather_history.sampling_attempts from public, anon, authenticated, service_role;

create or replace function weather_history.sample_activity() returns void
language sql security invoker set search_path = '' set statement_timeout = '10s'
as $$
  delete from weather_history.sampling_attempts where attempted_at < now() - interval '30 days';
  delete from public.us_alert_activity where bucket < now() - interval '30 days';
  with state as materialized (
    -- One attempt even when the ingest row is absent or ineligible.
    select s.last_success_at observed, s.activity a, h.quality previous,
      date_bin('5 minutes', s.last_success_at, timestamptz '2000-01-01') bucket,
      case
        when s.last_error is not null then 'ingest_error'
        when s.last_success_at is null or s.activity is null then 'no_publication'
        when s.last_success_at not between now() - interval '3 minutes' and now() then 'stale_ingest'
        when h.quality = 'verified' then 'already_verified'
        when h.quality = 'baseline' or h.version <> 1 then 'other_version'
        when h.observed_at >= s.last_success_at then 'no_new_publication'
      end skipped
    from (values (1)) seed(n)
    left join public.bitwatch_ingest_state s on s.id = 'nws-alerts'
    left join public.us_alert_activity h on h.bucket =
      date_bin('5 minutes', s.last_success_at, timestamptz '2000-01-01')
  ), segments as materialized (
    select e.id, e.updated_at, item->>'event' product, item->>'severity' severity,
      e.id ~ '^[A-Z0-9]{4}\.[A-Z]{2}\.[A-Z]\.[0-9]{4}\.[0-9]{4}$' identified,
      item->'ugc' zones
    from public.bitwatch_warning_events e
    cross join lateral jsonb_array_elements(jsonb_build_array(e.display - 'additionalSegments')
      || coalesce(e.display->'additionalSegments','[]'::jsonb)) item
    where e.status = 'active' and exists (select from state where skipped is null)
  ), totals as (
    select count(distinct id) filter (where identified and product ~* 'Warning$') w,
      array_agg(distinct id order by id) filter (where identified and product ~* 'Warning$') ids,
      count(*) n, count(*) filter (where not identified) u,
      least(100, round(coalesce(sum(case severity when 'Extreme' then 12 when 'Severe' then 9
        when 'Moderate' then 4 when 'Minor' then 1 else 0 end),0)::numeric / 6)) wis,
      min(updated_at) oldest, max(updated_at) newest
    from segments
  ), products as (
    select product, count(distinct id) events, count(distinct zone) areas
    from segments left join lateral jsonb_array_elements_text(zones) zone on true
    where identified and product is not null group by product
  ), decision as materialized (
    select state.*, totals.*,
      case
        when skipped is not null then skipped
        when n > 0 and (oldest <> observed or newest <> observed) then 'mixed_writes'
        when a->>'version' is distinct from '1' or a->>'complete' is distinct from 'true'
          or (a->>'publishedAt')::timestamptz is distinct from observed then 'incomplete'
        when ((a->>'sourceAt')::timestamptz between now() - interval '3 minutes' and now()) is not true then 'stale_source'
        when (a->>'segments')::int is distinct from n or (a->>'unresolved')::int is distinct from u
          or (a->'counts'->>'warning')::int is distinct from w then 'count_mismatch'
        when jsonb_typeof(a->'members') is distinct from 'object' then 'membership_mismatch'
        when ids is distinct from (select array_agg(key order by key) from jsonb_object_keys(a->'members') as m(key))
          then 'membership_mismatch'
        when previous = 'incomplete' then 'recovered'
        else 'verified'
      end outcome
    from state cross join totals
  ), saved as (
    insert into public.us_alert_activity
      (bucket, observed_at, version, quality, warnings, segments, unresolved, legacy_wis, products, metrics)
    select bucket, observed, coalesce((a->>'version')::smallint,0),
      case when outcome in ('verified','recovered') then 'verified' else 'incomplete' end,
      w,n,u,wis,
      coalesce((select jsonb_object_agg(product,jsonb_build_array(events,areas)) from products),'{}'::jsonb),
      a - 'drivers'
    from decision where skipped is null and outcome <> 'mixed_writes'
      and (n > 0 or a->>'segments' = '0')
    on conflict (bucket) do update set
      observed_at = excluded.observed_at, captured_at = excluded.captured_at,
      quality = excluded.quality, warnings = excluded.warnings, segments = excluded.segments,
      unresolved = excluded.unresolved, legacy_wis = excluded.legacy_wis,
      products = excluded.products, metrics = excluded.metrics
    where us_alert_activity.quality = 'incomplete' and excluded.quality = 'verified'
      and us_alert_activity.version = excluded.version
      and us_alert_activity.observed_at < excluded.observed_at
    returning bucket
  )
  insert into weather_history.sampling_attempts
    (observed_at, bucket, source_at, published_at, timing, reconciliation, outcome)
  select observed, bucket, (a->>'sourceAt')::timestamptz, (a->>'publishedAt')::timestamptz,
    a->'timing', a->'reconciliation',
    case when outcome in ('verified','recovered') and not exists (select from saved)
      then 'write_skipped' else outcome end
  from decision;
$$;
revoke all on function weather_history.sample_activity() from public, anon, authenticated, service_role;

create or replace trigger us_alert_activity_recovered
  after update of quality on public.us_alert_activity
  for each row when (old.quality = 'incomplete' and new.quality = 'verified')
  execute function weather_history.record_activity_start();

do $$
declare
  sampler_id bigint;
begin
  select jobid into strict sampler_id from cron.job where jobname = 'us-alert-activity-v1';
  perform cron.alter_job(sampler_id, schedule := '* * * * *');
end;
$$;
