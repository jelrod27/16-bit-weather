// Read-only snapshot. GitHub's PR rules and review threads are checked separately.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const runGh = promisify(execFile);

async function api(path, paginate = false) {
  const { stdout } = await runGh('gh', [
    'api', '--hostname', 'github.com', '--method', 'GET',
    ...(paginate ? ['--paginate', '--slurp'] : []),
    'repos/jelrod27/16-bit-weather/' + path,
  ], { encoding: 'utf8', timeout: 30000, maxBuffer: 32 * 1024 * 1024 });
  return JSON.parse(stdout);
}

async function collect(sha) {
  const [branch, runs, status] = await Promise.all([
    api('branches/main'),
    api(`commits/${sha}/check-runs?filter=latest&per_page=100`, true),
    api(`commits/${sha}/status?per_page=100`, true),
  ]);
  return { branch, runs, status };
}

function outcome(checks) {
  if (!checks.length) return 'missing';
  if (checks.length > 1) return 'ambiguous';
  const [run] = checks;
  return run.status === 'completed' ? (run.conclusion || 'unknown') : (run.status || 'unknown');
}

function rows(response, key, sha) {
  const pages = Array.isArray(response) ? response : [response];
  const total = pages[0]?.total_count;
  if (!Number.isSafeInteger(total) ||
      pages.some(page => page.total_count !== total || !Array.isArray(page[key]))) {
    throw new Error('Incomplete results. Refresh all pages in GitHub.');
  }
  if (key === 'statuses' && pages.some(page => page.sha !== sha)) {
    throw new Error('Mixed revisions. Refresh the PR head and fetch new evidence.');
  }
  const records = pages.flatMap(page => page[key]);
  if (records.length !== total) throw new Error('Incomplete results. Read all pages in GitHub.');
  return records;
}

export function inspect(sha, { branch, runs, status }) {
  const rules = branch.protection?.required_status_checks;
  if (branch.name !== 'main' || !Array.isArray(rules?.contexts) || !rules.contexts.length) {
    throw new Error('Required checks unavailable. Read the live PR rules in GitHub.');
  }
  const checkRuns = rows(runs, 'check_runs', sha);
  const statuses = rows(status, 'statuses', sha);
  if (checkRuns.some(run => run.head_sha !== sha)) {
    throw new Error('Mixed revisions. Refresh the PR head and fetch new evidence.');
  }
  const required = Object.create(null);
  for (const name of rules.contexts) {
    const app = rules.checks?.find(rule => rule.context === name)?.app_id;
    const checks = checkRuns.filter(run =>
      run.name === name && (!(app > 0) || run.app?.id === app));
    const contexts = statuses.filter(s => s.context === name);
    // The trusted preview workflow posts a status, not a check run. The
    // combined status endpoint omits app IDs, so also check PR enforcement.
    if (name === 'Preview Smoke') {
      required[name] = contexts.length === 1 && !checks.length
        ? (contexts[0].state || 'unknown')
        : contexts.length || checks.length ? 'ambiguous' : 'missing';
    } else {
      required[name] = contexts.length ? 'ambiguous' : outcome(checks);
    }
  }
  const rabbit = checkRuns.filter(run =>
    run.name === 'CodeRabbit' && run.app?.slug === 'coderabbitai');
  return {
    sha, required, codeRabbit: outcome(rabbit),
    reviewDetail: rabbit.length === 1 ? rabbit[0].output?.title : undefined,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [sha, mode, ...extra] = process.argv.slice(2);
    if (!/^[0-9a-f]{40}$/.test(sha) || (mode && mode !== '--stdin') || extra.length) {
      throw new Error('Usage: node checks.mjs FULL_HEAD_SHA [--stdin]');
    }
    const data = mode ? JSON.parse(readFileSync(0, 'utf8')) : await collect(sha);
    const result = inspect(sha, data);
    console.info(JSON.stringify(result, null, 2));
    if (result.codeRabbit !== 'success' ||
        Object.values(result.required).some(value => value !== 'success')) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
