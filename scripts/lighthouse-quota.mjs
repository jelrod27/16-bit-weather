// Lighthouse runs a production build. Give it the real quota function in a
// throwaway database, so it measures weather pages rather than HTTP 503 states.
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
await db.exec(`
  CREATE ROLE anon;
  CREATE ROLE authenticated;
  CREATE ROLE service_role BYPASSRLS;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  ${readFileSync('supabase/migrations/20261217_api_rate_limits.sql', 'utf8')}
  SET ROLE service_role;
`)

createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/ready') return response.end('ready')
  if (request.method !== 'POST' || request.url !== '/rest/v1/rpc/claim_api_rate_limit' ||
      request.headers.apikey !== 'lighthouse-local-only') {
    return response.writeHead(404).end()
  }
  try {
    let body = ''
    for await (const chunk of request) {
      body += chunk
      if (body.length > 1024) return response.writeHead(413).end()
    }
    const { p_key_hash, p_hourly, p_burst, p_burst_ms } = JSON.parse(body)
    const { rows } = await db.query('SELECT public.claim_api_rate_limit($1, $2, $3, $4) AS quota',
      [p_key_hash, p_hourly, p_burst, p_burst_ms])
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(rows[0].quota))
  } catch {
    response.writeHead(500).end()
  }
}).listen(3499, '127.0.0.1')
