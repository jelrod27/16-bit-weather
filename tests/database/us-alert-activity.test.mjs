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
