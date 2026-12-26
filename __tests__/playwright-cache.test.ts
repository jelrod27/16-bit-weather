/** @jest-environment node */
import { readFileSync } from 'node:fs';

interface Step {
  id?: string;
  if?: string;
  run?: string;
  with?: { path: string; key: string; 'lookup-only'?: boolean };
}

const load: (source: string) => { jobs: Record<string, { steps: Step[] }> } = require('js-yaml').load;
const warm = load(readFileSync('.github/workflows/ci.yml', 'utf8')).jobs['warm-playwright-cache'].steps;
const shard = load(readFileSync('.github/workflows/e2e-pr.yml', 'utf8')).jobs['e2e-shard'].steps;

it('looks up the same browser archive that Chromium shards restore', () => {
  const lookup = warm.find(step => step.id === 'playwright-cache')?.with;
  const restore = shard.find(step => step.id === 'playwright-cache')?.with;
  expect(lookup?.['lookup-only']).toBe(true);
  expect(restore).toEqual({ key: lookup?.key, path: lookup?.path });
});

it('only installs dependencies and the browser after a cache miss on main', () => {
  const lookup = warm.findIndex(step => step.id === 'playwright-cache');
  const install = warm.findIndex(step => step.run?.includes('npm ci'));
  expect(lookup).toBeGreaterThanOrEqual(0);
  expect(install).toBeGreaterThan(lookup);
  expect(warm[install].if).toBe("steps.playwright-cache.outputs.cache-hit != 'true'");
  for (const steps of [warm, shard]) {
    expect(steps.find(step => step.run?.includes('playwright install '))?.run).toContain('--only-shell chromium');
  }
});
