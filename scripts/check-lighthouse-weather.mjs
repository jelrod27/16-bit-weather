// Lighthouse can give an error page a high performance score. Require the
// actual forecast, sky and radar requests on every measured navigation.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.argv[2] ?? 'lighthouseci-reports/mobile'
const required = new Map([
  ['/weather/new-york-ny', ['/api/open-meteo/forecast', '/api/open-meteo/air-quality']],
  ['/radar', ['/api/radar/nowcast', '/api/radar/metadata', '/api/radar/tile/']],
  ['/read-your-sky', ['/api/read-your-sky']],
])
const counts = new Map()
// Local collect writes lhr-*.json. CI uploads named *.report.json files.
const isReport = dir === '.lighthouseci'
  ? name => /^lhr-\d+(-\d+)?\.json$/.test(name)
  : name => name.endsWith('.report.json')
for (const file of readdirSync(dir).filter(isReport)) {
  const report = JSON.parse(readFileSync(join(dir, file), 'utf8'))
  const page = new URL(report.finalUrl)
  const paths = required.get(page.pathname)
  if (!paths) continue
  const requests = report.audits['network-requests'].details.items
  counts.set(page.pathname, (counts.get(page.pathname) ?? 0) + 1)
  for (const path of paths) {
    const matches = requests.filter(item => {
      const url = new URL(item.url)
      return url.origin === page.origin &&
        (path.endsWith('/') ? url.pathname.startsWith(path) : url.pathname === path)
    })
    if (!matches.some(item => item.statusCode === 200) ||
        matches.some(item => item.statusCode >= 400)) {
      console.error(file, path, matches.map(item => item.statusCode))
      process.exitCode = 1
    }
  }
}
for (const path of required.keys()) {
  if (!counts.get(path)) throw new Error('No weather audits for ' + path)
  console.log(path, counts.get(path), 'audits checked')
}
