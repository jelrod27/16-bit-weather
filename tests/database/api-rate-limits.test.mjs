import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { before, after, beforeEach, it } from 'node:test'
import assert from 'node:assert/strict'

const migration = readFileSync('supabase/migrations/20261217_api_rate_limits.sql', 'utf8')
const key = 'a'.repeat(64)
const db = new PGlite()

before(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    ${migration}
  `)
})
after(() => db.close())
beforeEach(() => db.exec('RESET ROLE; TRUNCATE public.api_rate_limits; SET ROLE service_role'))

async function claim(hash = key, hourly = 3, burst = 2) {
  const { rows } = await db.query('SELECT public.claim_api_rate_limit($1, $2, $3, 300000) AS quota', [hash, hourly, burst])
  return rows[0].quota
}

for (const role of ['anon', 'authenticated']) {
  it(`denies ${role} access to counters and claims`, async () => {
    await db.exec(`SET ROLE ${role}`)
    await assert.rejects(claim(), /permission denied/)
    await assert.rejects(db.query('SELECT * FROM public.api_rate_limits'), /permission denied/)
    await assert.rejects(db.query('DELETE FROM public.api_rate_limits'), /permission denied/)
  })
}

it('shares counters, refuses excess claims, and resets burst and hourly windows independently', async () => {
  const requests = await Promise.all([claim(), claim(), claim(), claim()])
  assert.equal(requests.filter(r => r.allowed).length, 2)
  assert.equal(new Set(requests.map(r => r.resetTime)).size, 1)
  assert.equal((await claim()).remaining, 1)
  await db.exec('UPDATE public.api_rate_limits SET burst_reset_ms = 0')
  const last = await claim()
  assert.equal(last.allowed, true)
  assert.equal(last.remaining, 0)
  assert.equal((await claim()).allowed, false)
  await db.exec('UPDATE public.api_rate_limits SET reset_ms = 0')
  const next = await claim()
  assert.equal(next.remaining, 2)
  assert.equal(next.burstRemaining, 1)
})

it('cleans expired keys without disturbing other callers', async () => {
  await claim()
  await db.exec('UPDATE public.api_rate_limits SET reset_ms = 0')
  const other = 'b'.repeat(64)
  assert.equal((await claim(other)).remaining, 2)
  assert.deepEqual((await db.query('SELECT key_hash FROM public.api_rate_limits')).rows, [{ key_hash: other }])
  assert.equal((await claim()).remaining, 2)
  assert.equal((await claim(other)).remaining, 1)
})

it('rejects invalid limits and unhashed identifiers', async () => {
  await assert.rejects(claim(key, 0), /Invalid quota settings/)
  await assert.rejects(claim('raw'), /check constraint/)
})
