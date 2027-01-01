import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const references = new URL('../references/', import.meta.url);
const index = readFileSync(new URL('README.md', references), 'utf8');

test('all Playwright specs are reachable from the feature index and still exist', () => {
  const mapped = new Set();
  for (const [, page] of index.matchAll(/\]\(([\w-]+\.md)\)/g)) {
    const text = readFileSync(new URL(page, references), 'utf8');
    for (const [, file] of text.matchAll(/`([\w./-]+\.spec\.ts)`/g)) mapped.add(file);
  }
  const actual = readdirSync('tests/e2e', { recursive: true })
    .filter(file => file.endsWith('.spec.ts')).map(file => file.replaceAll('\\', '/'));
  assert.deepEqual([...mapped].sort(), actual.sort(), 'Update weather-verify references for added or renamed specs');
});
