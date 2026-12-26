// Run the mobile routes once against a local build. Next inlines public
// settings at build time, so use the same quota store settings in both steps.
import { execSync } from 'node:child_process'

const options = {
  stdio: 'inherit',
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3499',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'placeholder-anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'lighthouse-local-only',
    NEXT_PUBLIC_BASE_URL: 'http://localhost:3000',
    OPEN_METEO_TRANSPORT: 'direct',
  },
}

execSync('npm run build', options)
// Preload the existing throwaway database so LHCI owns both server lifetimes.
const server = 'node --import ./scripts/lighthouse-quota.mjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000'
execSync(`lhci collect --config=lighthouserc.mobile.js --numberOfRuns=1 --startServerCommand="${server}"`, options)
execSync('node scripts/check-lighthouse-weather.mjs .lighthouseci', options)
