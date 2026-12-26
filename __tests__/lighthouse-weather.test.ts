/** @jest-environment node */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const pages = [
  ['/weather/new-york-ny', '/api/open-meteo/forecast', '/api/open-meteo/air-quality'],
  ['/radar', '/api/radar/nowcast', '/api/radar/metadata', '/api/radar/tile/1'],
  ['/read-your-sky', '/api/read-your-sky'],
];

it.each(['.lighthouseci', 'lighthouseci-reports/mobile'])('rejects quota errors and missing pages in %s', dir => {
  const cwd = mkdtempSync(join(tmpdir(), 'weather-lighthouse-'));
  const validator = resolve('scripts/check-lighthouse-weather.mjs');
  const local = dir === '.lighthouseci';
  const check = () => spawnSync(process.execPath, local ? [validator, dir] : [validator], { cwd }).status;
  try {
    mkdirSync(join(cwd, dir), { recursive: true });
    function report(index: number, statusCode: number) {
      const [path, ...requests] = pages[index];
      const origin = 'http://localhost:3000';
      const items = requests.map(url => ({ url: origin + url, statusCode }));
      const file = local ? `lhr-123-${index}.json` : `page-${index}.report.json`;
      writeFileSync(join(cwd, dir, file), JSON.stringify({
        finalUrl: origin + path,
        audits: { 'network-requests': { details: { items } } },
      }));
    }
    report(0, 200);
    report(1, 200);
    expect(check()).toBe(1);
    report(2, 429);
    expect(check()).toBe(1);
    report(2, 200);
    expect(check()).toBe(0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
