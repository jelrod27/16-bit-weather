import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

test('private history samples a complete ingest once and keeps baseline data separate', async () => {
  const db = new PGlite()
  try {
    const sql = file => readFileSync('supabase/migrations/' + file, 'utf8')
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      ${sql('20260818_bitwatch_warning_events.sql')}
      insert into bitwatch_ingest_state(id,last_success_at) values ('nws-alerts',now());
      insert into bitwatch_warning_events(id,nws_id,event,status,display) values
      ('KMFR.WS.W.0009.2026','ca','Winter Storm Warning','active',
      '{"id":"ca","event":"Winter Storm Warning","severity":"Severe","ugc":["CAZ082"],
        "additionalSegments":[{"id":"or","event":"Winter Storm Warning","severity":"Severe","ugc":["ORZ027"]}]}'),
      ('provisional:a','a','Statement','active','{"id":"a","event":"Statement"}');`)
    await db.exec('begin; ' + sql('20261226035412_us_alert_activity.sql').split('-- Supabase Cron')[0] + 'commit;')
    await db.exec('begin; ' + sql('20261226043254_us_alert_activity_start.sql') + 'commit;')
    const starts = async () => (await db.query('select version,captured_at from us_alert_activity_start')).rows
    const sample = 'select weather_history.sample_activity()'
    await db.exec(sample)
    const rows = async () => (await db.query('select quality,warnings,segments,unresolved,legacy_wis,products from us_alert_activity')).rows
    assert.deepEqual(await rows(), [{quality:'baseline',warnings:1,segments:3,unresolved:1,legacy_wis:3,products:{'Winter Storm Warning':[1,2]}}])
    assert.deepEqual(await starts(), [])
    await db.exec(`truncate us_alert_activity;
      update bitwatch_ingest_state set activity=jsonb_build_object('publishedAt',last_success_at,
        'sourceAt',last_success_at,'version',1,'complete',true,'segments',3,'counts','{"warning":1}'::jsonb);
      ${sample};`)
    assert.equal((await rows())[0].quality,'verified')
    const first = await starts()
    assert.equal(first.length, 1)
    assert.equal(first[0].version, 1)
    assert.deepEqual(first[0].captured_at, (await db.query('select captured_at from us_alert_activity')).rows[0].captured_at)
    // Simulate pruning followed by a new capture. The rollout clock must survive.
    await db.exec(`update us_alert_activity set bucket=now()-interval '31 days'; ${sample};`)
    assert.equal((await rows()).length, 1)
    assert.deepEqual(await starts(), first)
    await db.exec(`truncate us_alert_activity; update bitwatch_warning_events set updated_at=now()-interval '1 minute' where nws_id='ca'; ${sample};`)
    assert.equal((await rows()).length,0)
    for (const role of ['anon','authenticated']) {
      await db.exec('set role ' + role)
      await assert.rejects(rows(), /permission denied/)
      await assert.rejects(starts(), /permission denied/)
      await assert.rejects(db.query(sample), /permission denied/)
      await db.exec('reset role')
    }
  } finally { await db.close() }
})

test('each sampler attempt records a private outcome, even if the publication is missing', async () => {
  const db = new PGlite()
  const sql = file => readFileSync('supabase/migrations/' + file, 'utf8')
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      ${sql('20260818_bitwatch_warning_events.sql')}
      create schema cron;
      create table cron.job (jobid bigint primary key, jobname text, schedule text);
      insert into cron.job values (20, 'us-alert-activity-v1', '4-59/5 * * * *');
      create function cron.alter_job(bigint, schedule text) returns void language sql as
        $$ update cron.job set schedule = $2 where jobid = $1 $$;
      begin;
      ${sql('20261226035412_us_alert_activity.sql').split('-- Supabase Cron')[0]}
      ${sql('20261226043254_us_alert_activity_start.sql')}
      ${sql('20261230050000_warning_sampling_outcomes.sql')}
      commit;`)
    assert.equal((await db.query('select schedule from cron.job')).rows[0].schedule, '* * * * *')
    const attempt = async expected => {
      await db.exec('select weather_history.sample_activity()')
      const rows = (await db.query('select outcome from weather_history.sampling_attempts order by id desc limit 1')).rows
      assert.equal(rows[0].outcome, expected)
    }
    await attempt('no_publication')
    await db.exec("insert into bitwatch_ingest_state (id,last_success_at,activity) values ('nws-alerts',now()-interval '4 minutes','{}')")
    await attempt('stale_ingest')
    assert.equal((await db.query('select * from us_alert_activity')).rows.length, 0)

    // Choose a fixed clock so the retries never straddle a bucket boundary.
    const [{ def }] = (await db.query("select pg_get_functiondef('weather_history.sample_activity()'::regprocedure) def")).rows
    await db.exec(def.replaceAll('now()', "timestamptz '2026-12-28 16:59:00+00'"))
    await db.exec(`insert into bitwatch_warning_events(id,nws_id,event,status,display)
      values ('KXYZ.FL.W.0002.2026','flood','Flood Warning','active','{"event":"Flood Warning"}');`)
    async function publish(minute, member, source, complete = true) {
      await db.exec(`update bitwatch_ingest_state set last_success_at='2026-12-28 16:${minute}:00+00';
        update bitwatch_ingest_state set activity=jsonb_build_object('publishedAt',last_success_at,
          'sourceAt','2026-12-28 16:${source}:00+00','version',1,'segments',1,'unresolved',0,'complete',${complete},
          'members',jsonb_build_object('${member}','fingerprint'),'counts',jsonb_build_object('warning',1));
        update bitwatch_warning_events set updated_at=(select last_success_at from bitwatch_ingest_state);`)
    }
    const flood = 'KXYZ.FL.W.0002.2026'
    await publish(56, flood, 55)
    await db.exec("update bitwatch_warning_events set updated_at=updated_at+interval '1 second'")
    await attempt('mixed_writes')
    assert.equal((await db.query('select * from us_alert_activity')).rows.length, 0)
    await publish(56, flood, 55)
    await attempt('stale_source')
    await publish(57, 'KXYZ.BZ.W.0003.2026', 57)
    await attempt('membership_mismatch')
    await publish(58, flood, 58, false)
    await attempt('incomplete')
    await publish(59, flood, 59)
    await attempt('recovered')
    await attempt('already_verified')
    assert.deepEqual((await db.query('select quality,warnings from us_alert_activity')).rows, [{ quality: 'verified', warnings: 1 }])
    assert.equal((await db.query('select * from us_alert_activity_start')).rows.length, 1)
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await db.exec('set role ' + role)
      await assert.rejects(db.query('select * from weather_history.sampling_attempts'), /permission denied/)
      await db.exec('reset role')
    }
  } finally { await db.close() }
})
