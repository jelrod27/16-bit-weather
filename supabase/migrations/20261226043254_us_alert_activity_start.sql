-- Retain the first verified observation per definition even after history expires.
set local lock_timeout = '2s';
create table public.us_alert_activity_start (
  version smallint primary key,
  captured_at timestamptz not null
);
alter table public.us_alert_activity_start enable row level security;
revoke all on public.us_alert_activity_start from public, anon, authenticated, service_role;
grant select on public.us_alert_activity_start to service_role;

create function weather_history.record_activity_start() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.us_alert_activity_start (version, captured_at)
  values (new.version, new.captured_at)
  on conflict (version) do nothing;
  return null;
end;
$$;
revoke all on function weather_history.record_activity_start() from public, anon, authenticated;
create trigger us_alert_activity_first_verified
  after insert on public.us_alert_activity
  for each row when (new.quality = 'verified')
  execute function weather_history.record_activity_start();

-- Install the trigger before reading existing rows so no insert can fall between.
insert into public.us_alert_activity_start (version, captured_at)
select version, min(captured_at) from public.us_alert_activity
where quality = 'verified' group by version
on conflict (version) do nothing;
