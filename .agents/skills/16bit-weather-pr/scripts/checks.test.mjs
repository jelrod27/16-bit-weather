import assert from 'node:assert/strict';
import test from 'node:test';
import { inspect } from './checks.mjs';

const sha = 'a'.repeat(40);
function snapshot() {
  const contexts = ['Build', 'Preview Smoke'];
  const checks = contexts.map(context => ({ context, app_id: 10 }));
  const run = { head_sha: sha, status: 'completed', conclusion: 'success' };
  return {
    branch: { name: 'main', protection: { required_status_checks: { contexts, checks } } },
    runs: { total_count: 2, check_runs: [
      { ...run, name: 'Build', app: { id: 10 } },
      { ...run, name: 'CodeRabbit', app: { slug: 'coderabbitai' } },
    ] },
    status: { sha, total_count: 1, statuses: [{ context: 'Preview Smoke', state: 'success' }] },
  };
}

test('read required jobs and commit statuses separately from CodeRabbit', () => {
  const data = snapshot();
  data.runs.check_runs[1].conclusion = 'skipped';
  const result = inspect(sha, data);
  assert.equal(result.required.Build, 'success');
  assert.equal(result.required['Preview Smoke'], 'success');
  assert.equal(result.codeRabbit, 'skipped');
});

test('a successful deployment or same-named check cannot substitute for preview smoke', () => {
  const data = snapshot();
  data.status.statuses[0].context = 'Vercel';
  assert.equal(inspect(sha, data).required['Preview Smoke'], 'missing');
  data.runs.check_runs[0].name = 'Preview Smoke';
  assert.equal(inspect(sha, data).required['Preview Smoke'], 'ambiguous');
});

test('read new requirements from main and preserve pending and failed states', () => {
  const data = snapshot();
  data.branch.protection.required_status_checks.contexts.push('New gate');
  data.runs.check_runs[0].status = 'in_progress';
  data.status.statuses[0].state = 'failure';
  const result = inspect(sha, data);
  assert.equal(result.required['New gate'], 'missing');
  assert.equal(result.required.Build, 'in_progress');
  assert.equal(result.required['Preview Smoke'], 'failure');
  assert.equal(result.codeRabbit, 'success');
});

test('reject check runs from other apps and ambiguous duplicate results', () => {
  const data = snapshot();
  data.runs.check_runs[0].app.id = 99;
  data.runs.check_runs[1].app.slug = 'other';
  assert.equal(inspect(sha, data).required.Build, 'missing');
  assert.equal(inspect(sha, data).codeRabbit, 'missing');
  data.status.statuses.push({ context: 'Preview Smoke', state: 'failure' });
  data.status.total_count++;
  assert.equal(inspect(sha, data).required['Preview Smoke'], 'ambiguous');
});

test('reject stale check runs or stale status data', () => {
  const data = snapshot();
  data.runs.check_runs[0].head_sha = 'b'.repeat(40);
  assert.throws(() => inspect(sha, data), /Mixed revisions/);
  data.runs.check_runs[0].head_sha = sha;
  data.status.sha = 'b'.repeat(40);
  assert.throws(() => inspect(sha, data), /Mixed revisions/);
});

test('fail closed on truncated results and inaccessible rules', () => {
  const data = snapshot();
  data.runs.total_count++;
  assert.throws(() => inspect(sha, data), /Incomplete results/);
  data.runs.total_count--;
  data.status.total_count++;
  assert.throws(() => inspect(sha, data), /Incomplete results/);
  data.branch.protection = {};
  assert.throws(() => inspect(sha, data), /Required checks unavailable/);
});

test('find required checks, preview failures and CodeRabbit beyond the first page', () => {
  const data = snapshot();
  data.status.statuses[0].state = 'failure';
  data.runs = [
    { total_count: 102, check_runs: Array.from({ length: 100 }, (_, i) => ({
      head_sha: sha, name: 'Optional ' + i,
    })) },
    { ...data.runs, total_count: 102 },
  ];
  data.status = [
    { sha, total_count: 101, statuses: Array.from({ length: 100 }, (_, i) => ({
      context: 'Optional ' + i, state: 'success',
    })) },
    { ...data.status, total_count: 101 },
  ];
  const result = inspect(sha, data);
  assert.equal(result.required.Build, 'success');
  assert.equal(result.codeRabbit, 'success');
  assert.equal(result.required['Preview Smoke'], 'failure');
});

test('reject inconsistent totals, empty page lists and mixed status revisions', () => {
  const data = snapshot();
  const next = { sha, total_count: 1, statuses: [] };
  data.status = [data.status, { ...next, sha: 'c'.repeat(40) }];
  assert.throws(() => inspect(sha, data), /Mixed revisions/);
  data.status[1] = { ...next, total_count: 2 };
  assert.throws(() => inspect(sha, data), /Incomplete results/);
  data.status = [];
  assert.throws(() => inspect(sha, data), /Incomplete results/);
});
