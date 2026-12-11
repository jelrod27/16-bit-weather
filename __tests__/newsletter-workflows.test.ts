/** @jest-environment node */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

import { load as loadYaml } from 'js-yaml';

import { validateNewsletterAutoMergeHead } from '../scripts/newsletter/check-auto-merge-head';

const WORKFLOW_FILES = [
  '.github/workflows/newsletter-sunday.yml',
  '.github/workflows/newsletter-wednesday.yml',
];
const SHARED_WORKFLOW_FILE = '.github/workflows/newsletter-shared.yml';
const GITLEAKS_VERSION = '8.30.1';
const GITLEAKS_CHECKSUM =
  '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb';
const SHELL_GITLEAKS_VERSION = ['$', '{GITLEAKS_VERSION}'].join('');
const REQUIRED_INSTALLER_COMMANDS = [
  'curl --fail --location --retry 3 --output "$asset" "$url"',
  'sha256sum --check -',
  'tar -xzf "$asset" gitleaks',
  'sudo install -m 0755 gitleaks /usr/local/bin/gitleaks',
  'gitleaks version',
];

function readWorkflow(workflowPath: string): string {
  return readFileSync(join(process.cwd(), workflowPath), 'utf8');
}

function extractInstallerBlock(workflow: string): string {
  const stepStart = workflow.indexOf('      - name: Install gitleaks');

  expect(stepStart).toBeGreaterThanOrEqual(0);

  const nextStep = workflow.indexOf('\n      - ', stepStart + 1);
  return workflow.slice(stepStart, nextStep === -1 ? undefined : nextStep);
}

function expectRequiredInstallerCommands(installerBlock: string): void {
  for (const command of REQUIRED_INSTALLER_COMMANDS) {
    expect(installerBlock).toContain(command);
  }
}

function normalizeInstallerBlock(installerBlock: string): string {
  return installerBlock
    .replaceAll('\r\n', '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

function extractShellStep(workflow: string, name: string): string {
  const stepStart = workflow.indexOf(`      - name: ${name}`);
  const runStart = workflow.indexOf('        run: |\n', stepStart);
  if (stepStart < 0 || runStart < 0) throw new Error(`Shell step not found: ${name}`);
  const scriptStart = runStart + '        run: |\n'.length;
  const nextStep = workflow.indexOf('\n      - ', scriptStart);
  return workflow.slice(scriptStart, nextStep < 0 ? undefined : nextStep)
    .split('\n').map(line => line.startsWith('          ') ? line.slice(10) : line).join('\n');
}

function runPublicationStep(workflow: string, {
  cadence = 'sunday' as 'sunday' | 'wednesday',
  createStatus = '0',
  createStderr = '',
  botToken = 'fixture',
  mergeStatus = '0',
  publicationDate = '2026-11-18',
  event = 'schedule',
  existingPRs = [] as PullRequestFixture[],
} = {}): {
  status: number | null;
  calls: Array<{ command: string; args: string[] }>;
  body: string;
  stdout: string;
  stderr: string;
} {
  const script = extractShellStep(workflow, 'Open PR');
  const root = mkdtempSync(join(tmpdir(), 'newsletter-workflow-'));
  try {
    const bin = join(root, 'bin');
    mkdirSync(bin);
    mkdirSync(join(root, 'newsletter-output'));
    mkdirSync(join(root, 'scripts/newsletter'), { recursive: true });
    copyFileSync('scripts/newsletter/check-edition.sh', join(root, 'scripts/newsletter/check-edition.sh'));
    writeFileSync(join(root, 'newsletter-output/pr-body.md'), 'Generated edition\n');
    const log = join(root, 'calls.jsonl');
    writeFileSync(log, '');
    const stub = `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const command = path.basename(process.argv[1]);
const args = process.argv.slice(2);
fs.appendFileSync(process.env.CALL_LOG, JSON.stringify({ command, args }) + '\\n');
if (command === 'gh' && args[0] === 'api') {
  if (!args.includes('state=all') || !args.includes('base=main')) process.exit(1);
  console.log(process.env.EDITION_PULLS);
}
if (command === 'gh' && args[0] === 'pr' && args[1] === 'create') {
  if (process.env.CREATE_STDERR) process.stderr.write(process.env.CREATE_STDERR + '\\n');
  if (process.env.CREATE_STATUS !== '0') process.exit(Number(process.env.CREATE_STATUS));
  process.stdout.write('https://github.com/jelrod27/16-bit-weather/pull/123\\n');
}
if (command === 'gh' && args[0] === 'pr' && args[1] === 'merge') process.exit(Number(process.env.MERGE_STATUS));
if (command === 'git' && args[0] === 'rev-parse' && args[1] === 'HEAD') process.stdout.write('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\\n');
`;
    for (const command of ['gh', 'git']) writeFileSync(join(bin, command), stub, { mode: 0o755 });
    const result = spawnSync('bash', ['-c', script], {
      cwd: root, encoding: 'utf8', env: {
        PATH: [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter),
        GH_TOKEN: botToken, CALL_LOG: log, CREATE_STATUS: createStatus, CREATE_STDERR: createStderr, MERGE_STATUS: mergeStatus,
        CADENCE: cadence,
        GITHUB_REPOSITORY: 'owner/weather', EDITION_PULLS: JSON.stringify(existingPRs),
        GITHUB_RUN_ID: '42', GITHUB_EVENT_NAME: event, EDITION_DATE: '2026-11-18',
        POST_FILE: `content/blog/${publicationDate}-edition.md`, AUDIT_FILE: 'content/newsletter-audits/edition.json',
        RECEIPT_FILE: 'content/newsletter-audits/edition.review.json', TITLE: 'Weekly weather edition',
      },
    });
    if (result.error) throw result.error;
    return {
      status: result.status,
      calls: readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)),
      body: readFileSync(join(root, 'newsletter-output/pr-body.md'), 'utf8'),
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

interface PullRequestFixture {
  created_at: string;
  head: { ref: string; repo: { full_name: string } };
}

function runEditionCheck({
  date = '2026-11-18 3 17:15',
  cadence = 'wednesday',
  event = 'schedule',
  pages = [[]],
  apiFailure = false,
  runAttempt = '1',
  originalDate = '2026-11-18',
  dryRun = false,
}: {
  date?: string;
  cadence?: string;
  event?: string;
  pages?: PullRequestFixture[][];
  apiFailure?: boolean;
  runAttempt?: string;
  originalDate?: string;
  dryRun?: boolean;
} = {}): { status: number | null; outputs: string } {
  const script = join(process.cwd(), 'scripts/newsletter/check-edition.sh');
  const root = mkdtempSync(join(tmpdir(), 'newsletter-edition-'));
  try {
    const output = join(root, 'output');
    writeFileSync(output, '');
    writeFileSync(join(root, 'date'), '#!/bin/bash\nprintf "%s\\n" "$FIXTURE_DATE"\n', { mode: 0o755 });
    writeFileSync(join(root, 'gh'), `#!${process.execPath}
const args = process.argv.slice(2);
if (process.env.API_FAILURE === 'true') process.exit(1);
if (args[1] === 'repos/owner/weather/actions/runs/42') {
  console.log(process.env.ORIGINAL_DATE);
  process.exit(0);
}
if (!args.includes('state=all') || !args.includes('base=main')) process.exit(1);
const page = Number(args.find(arg => arg.startsWith('page='))?.slice(5));
const fixture = JSON.parse(process.env.FIXTURE_PAGES)[page - 1];
if (!fixture) process.exit(1);
console.log(JSON.stringify(fixture));
`, { mode: 0o755 });
    const result = spawnSync('bash', [script], {
      encoding: 'utf8',
      env: {
        PATH: [root, process.env.PATH].join(delimiter),
        GITHUB_REPOSITORY: 'owner/weather',
        GITHUB_EVENT_NAME: event,
        GITHUB_OUTPUT: output,
        GITHUB_RUN_ID: '42',
        GITHUB_RUN_ATTEMPT: runAttempt,
        CADENCE: cadence,
        NEWSLETTER_DRY_RUN: String(dryRun),
        FIXTURE_DATE: date,
        FIXTURE_PAGES: JSON.stringify(pages),
        API_FAILURE: String(apiFailure),
        ORIGINAL_DATE: originalDate,
      },
    });
    if (result.error) throw result.error;
    return { status: result.status, outputs: readFileSync(output, 'utf8') };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('newsletter edition preflight', () => {
  const earlierWednesdayPR = {
    created_at: '2026-11-18T17:01:00Z',
    head: { ref: 'blog/wed-2026-11-18-42', repo: { full_name: 'owner/weather' } },
  };

  it.each([
    ['wednesday', '2026-11-18 3', '2026-11-18'],
    ['sunday', '2026-11-22 7', '2026-11-22'],
  ])('attempts the %s edition when no PR was opened', (cadence, date, editionDate) => {
    expect(runEditionCheck({ cadence, date })).toEqual({ status: 0, outputs: `date=${editionDate}\n` });
  });

  it('skips generation when a same-edition PR already exists, including older results on another page', () => {
    const unrelated = { ...earlierWednesdayPR, head: { ...earlierWednesdayPR.head, ref: 'other-branch' } };
    expect(runEditionCheck({ pages: [Array(100).fill(unrelated), [earlierWednesdayPR]] }))
      .toEqual({ status: 0, outputs: '' });
  });

  it('ignores a matching branch from a fork', () => {
    const forkPR = { ...earlierWednesdayPR, head: { ...earlierWednesdayPR.head, repo: { full_name: 'fork/weather' } } };
    expect(runEditionCheck({ pages: [[forkPR]] })).toEqual({ status: 0, outputs: 'date=2026-11-18\n' });
  });

  it('skips a scheduled run delayed past the edition day and allows manual dispatch off cadence', () => {
    expect(runEditionCheck({ date: '2026-11-19 4', apiFailure: true })).toEqual({ status: 0, outputs: '' });
    expect(runEditionCheck({ date: '2026-11-19 4', event: 'workflow_dispatch' }))
      .toEqual({ status: 0, outputs: 'date=2026-11-19\n' });
  });

  it.each([
    ['wednesday', '2026-11-18', '3', '2026-11-19 4 17:15', 'wed'],
    ['sunday', '2026-11-29', '7', '2026-11-30 1 17:15', 'sun'],
  ])('recovers a missing %s edition on a main push only after its first slot', (cadence, editionDate, weekday, lateDate, prefix) => {
    const fallback = { cadence, event: 'push' };
    const date = `${editionDate} ${weekday} 12:17`;
    const existing = {
      created_at: `${editionDate}T12:17:00Z`,
      head: { ref: `blog/${prefix}-${editionDate}-42`, repo: { full_name: 'owner/weather' } },
    };
    expect(runEditionCheck({ ...fallback, date })).toEqual({ status: 0, outputs: `date=${editionDate}\n` });
    expect(runEditionCheck({ ...fallback, date, pages: [[existing]] })).toEqual({ status: 0, outputs: '' });
    expect(runEditionCheck({ ...fallback, date: `${editionDate} ${weekday} 12:16`, apiFailure: true }))
      .toEqual({ status: 0, outputs: '' });
    expect(runEditionCheck({ ...fallback, date: lateDate, apiFailure: true })).toEqual({ status: 0, outputs: '' });
  });

  it.each([
    ['wednesday', '2026-11-18 3', 'blog/wed-2026-11-18-42'],
    ['sunday', '2026-11-22 7', 'blog/sun-2026-11-22-42'],
  ])('skips a manual %s publishing run when an edition PR already exists', (cadence, date, branch) => {
    const existing = { ...earlierWednesdayPR, head: { ...earlierWednesdayPR.head, ref: branch } };
    expect(runEditionCheck({ cadence, date, event: 'workflow_dispatch', pages: [[existing]] }))
      .toEqual({ status: 0, outputs: '' });
  });

  it('allows a dry run when a same-edition PR already exists', () => {
    expect(runEditionCheck({ event: 'workflow_dispatch', dryRun: true, pages: [[earlierWednesdayPR]] }))
      .toEqual({ status: 0, outputs: 'date=2026-11-18\n' });
  });

  it.each(['schedule', 'push'])('skips a %s rerun from an earlier edition and checks current PRs again on a same-day rerun', (event) => {
    expect(runEditionCheck({ event, runAttempt: '2', originalDate: '2026-11-11', pages: [] }))
      .toEqual({ status: 0, outputs: '' });
    expect(runEditionCheck({ event, runAttempt: '2', pages: [[earlierWednesdayPR]] }))
      .toEqual({ status: 0, outputs: '' });
  });

  it.each(['schedule', 'push', 'workflow_dispatch'])('fails closed on %s when GitHub cannot confirm whether a PR exists', (event) => {
    expect(runEditionCheck({ event, apiFailure: true })).toEqual({ status: 1, outputs: '' });
  });
});
describe.each(WORKFLOW_FILES)('%s', (workflowPath) => {
  const caller = readWorkflow(workflowPath);
  const shared = readWorkflow(SHARED_WORKFLOW_FILE);
  const cadence: 'sunday' | 'wednesday' = workflowPath.endsWith('-sunday.yml') ? 'sunday' : 'wednesday';
  const prefix = cadence === 'sunday' ? 'sun' : 'wed';

  it('delegates to the shared newsletter workflow with staggered crons and main-push recovery', () => {
    const day = cadence === 'sunday' ? '0' : '3';
    const slots = [...caller.matchAll(/cron: '(\d+) (\d+) \* \* (\d)'/g)];
    expect(slots.map(([, minute, hour, weekday]) => [`${hour}:${minute}`, weekday]))
      .toEqual(['12:17', '13:29', '14:37', '16:43', '18:09', '21:23'].map(time => [time, day]));
    expect(caller).toContain('  push:\n    branches: [main]');
    expect(caller).toContain('cancel-in-progress: false');
    expect(caller).toContain('uses: ./.github/workflows/newsletter-shared.yml');
    expect(caller).toContain(`cadence: ${cadence}`);
    expect(caller).toContain('secrets: inherit');
  });

  it('uses the OpenAI secret for generation and the GitHub bot secret for publishing', () => {
    const generation = shared.slice(shared.indexOf('      - name: Generate'), shared.indexOf('      - name: Preserve'));
    const publishing = shared.slice(shared.indexOf('      - name: Open PR'));
    expect(generation).toContain('OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}');
    expect(generation).not.toContain('CONTENT_BOT_TOKEN');
    expect(shared).not.toContain('ANTHROPIC_API_KEY');
    expect(publishing).toContain('GH_TOKEN: ${{ secrets.CONTENT_BOT_TOKEN }}');
    expect(publishing).not.toContain('secrets.OPENAI_API_KEY');
    const result = runPublicationStep(shared, { cadence, botToken: 'sk-fixture' });
    expect(result.status).toBe(1);
    expect(result.calls).toEqual([]);
  });

  it('runs preflight outside the production environment and re-checks eligibility in generate before npm ci', () => {
    const parsed = loadYaml(shared) as {
      jobs: {
        preflight: { environment?: unknown; steps: Array<{ run?: string }> };
        generate: { needs?: string; if?: string; environment?: unknown; steps: Array<{ id?: string; if?: string; run?: string }> };
      };
    };
    expect(parsed.jobs.preflight.environment).toBeUndefined();
    expect(parsed.jobs.preflight.steps.some(step => step.run === 'bash scripts/newsletter/check-edition.sh')).toBe(true);
    expect(parsed.jobs.generate.needs).toBe('preflight');
    expect(parsed.jobs.generate.if).toBe("needs.preflight.outputs.edition_date != ''");
    expect(parsed.jobs.generate.environment).toBe('production');

    const generateSteps = parsed.jobs.generate.steps;
    const recheckIdx = generateSteps.findIndex(step => step.id === 'edition' && step.run === 'bash scripts/newsletter/check-edition.sh');
    const npmCiIdx = generateSteps.findIndex(step => step.run === 'npm ci');
    expect(recheckIdx).toBeGreaterThanOrEqual(0);
    expect(npmCiIdx).toBeGreaterThan(recheckIdx);
    expect(generateSteps[npmCiIdx].if).toContain("steps.edition.outputs.date != ''");
  });

  it('installs the pinned gitleaks release before generating content', () => {
    const installerBlock = extractInstallerBlock(shared);

    expect(installerBlock).toContain(
      `GITLEAKS_VERSION: '${GITLEAKS_VERSION}'`,
    );
    expect(installerBlock).toContain(
      `asset="gitleaks_${SHELL_GITLEAKS_VERSION}_linux_x64.tar.gz"`,
    );
    expect(installerBlock).toContain(GITLEAKS_CHECKSUM);
    expectRequiredInstallerCommands(installerBlock);
    expect(shared.indexOf('- name: Install gitleaks')).toBeLessThan(
      shared.indexOf('- name: Generate '),
    );
  });

  it('opens a publishing PR for editorial review without requesting auto-merge', () => {
    const { status, calls, body } = runPublicationStep(shared, { cadence });
    expect(status).toBe(0);
    const create = calls.findIndex(call => call.command === 'gh' && call.args[0] === 'pr' && call.args[1] === 'create');
    const merge = calls.findIndex(call => call.command === 'gh' && call.args[0] === 'pr' && call.args[1] === 'merge');
    expect(create).toBeGreaterThanOrEqual(0);
    expect(merge).toBe(-1);
    expect(body).toContain('<!-- newsletter-generated-head: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa -->');
    const ref = calls.find(call => call.command === 'git' && call.args[0] === 'checkout')!.args[2];
    expect(ref).toBe(`blog/${prefix}-2026-11-18-42`);
    const pr = { body, base: { ref: 'main' }, head: { ref, sha: 'a'.repeat(40) } };
    expect(validateNewsletterAutoMergeHead({ pull_request: pr })).toEqual([]);
    expect(validateNewsletterAutoMergeHead({ pull_request: { ...pr, head: { ...pr.head, sha: 'b'.repeat(40) } } }).length).toBeGreaterThan(0);
    expect(shared).not.toContain('--admin');
    const step = shared.slice(shared.indexOf('      - name: Open PR'));
    expect(step).toContain("if: ${{ steps.edition.outputs.date != '' && inputs.dry_run != true }}");
  });

  it('does not request a merge when PR creation fails', () => {
    const { status, calls, stdout } = runPublicationStep(shared, {
      cadence,
      createStatus: '1',
      createStderr: 'pull request create failed: GraphQL: A pull request already exists (createPullRequest)',
    });
    expect(status).not.toBe(0);
    expect(calls.some(call => call.command === 'gh' && call.args.includes('merge'))).toBe(false);
    expect(stdout).not.toContain('CONTENT_BOT_TOKEN cannot create pull requests');
  });

  it('surfaces an actionable token-permission error when CONTENT_BOT_TOKEN cannot open a PR', () => {
    const { status, stdout, stderr } = runPublicationStep(shared, {
      cadence,
      createStatus: '1',
      createStderr: 'pull request create failed: GraphQL: Resource not accessible by personal access token (createPullRequest)',
    });
    expect(status).toBe(1);
    expect(stderr).toContain('Resource not accessible by personal access token (createPullRequest)');
    expect(stdout).toContain('::error::CONTENT_BOT_TOKEN cannot create pull requests');
    expect(stdout).toContain('Pull requests (Read and write)');
    expect(stdout).toContain(`blog/${prefix}-2026-11-18-42`);
  });

  it('does not need merge permission to create an editorial PR', () => {
    const { status } = runPublicationStep(shared, { cadence, mergeStatus: '1' });
    expect(status).toBe(0);
  });

  it('leaves a candidate as an artifact if the scheduled edition day ended during generation', () => {
    const { status, calls } = runPublicationStep(shared, { cadence, publicationDate: '2026-11-19' });
    expect(status).toBe(0);
    expect(calls).toEqual([]);
  });

  it('retains a push-triggered candidate that crosses midnight without opening a different edition', () => {
    const { status, calls } = runPublicationStep(shared, {
      cadence, event: 'push', publicationDate: '2026-11-19',
    });
    expect(status).toBe(0);
    expect(calls).toEqual([]);
  });

  it('uses the candidate date in the branch for a manual run that crosses midnight', () => {
    const { status, calls } = runPublicationStep(shared, { cadence, event: 'workflow_dispatch', publicationDate: '2026-11-19' });
    expect(status).toBe(0);
    const ref = calls.find(call => call.command === 'git' && call.args[0] === 'checkout')!.args[2];
    expect(ref).toBe(`blog/${prefix}-2026-11-19-42`);
  });

  it('keeps a manual candidate as an artifact if its post-midnight date already has an edition PR', () => {
    const { status, calls } = runPublicationStep(shared, {
      cadence,
      event: 'workflow_dispatch',
      publicationDate: '2026-11-19',
      existingPRs: [{ created_at: '2026-11-19T00:01:00Z', head: {
        ref: `blog/${prefix}-2026-11-19-21`, repo: { full_name: 'owner/weather' },
      } }],
    });
    expect(status).toBe(0);
    expect(calls.some(call => call.args[0] === 'push' || call.args[0] === 'pr')).toBe(false);
  });

  it('keeps the Husky secret scan enabled', () => {
    expect(shared).not.toMatch(/\bHUSKY=0\b/);
    expect(shared).not.toContain('--no-verify');
  });

  it('preserves failure artifacts and opens publishing PRs for both coverage outcomes', () => {
    expect(shared).toContain("if: ${{ always() && steps.edition.outputs.date != '' }}");
    expect(shared).toContain('name: newsletter-${{ inputs.cadence }}-${{ github.run_id }}-${{ github.run_attempt }}');
    expect(shared).toContain('newsletter-output/');
    expect(shared).toContain('content/blog/');
    expect(shared).not.toContain('--draft');
    expect(shared).toContain('git add -- "$POST_FILE" "$AUDIT_FILE" "$RECEIPT_FILE"');
    expect(shared).toContain('--body-file newsletter-output/pr-body.md');
    expect(shared).toContain('run: npx tsx scripts/newsletter/workflow-result.ts');
    expect(shared).not.toContain('git add content/blog/');
  });
});

it('runs coverage enforcement in the required Unit Tests job with base history available', () => {
  const workflow = readWorkflow('.github/workflows/ci.yml');
  const job = workflow.split('  unit-tests:')[1].split('  dead-code:')[0];
  expect(job).toContain('fetch-depth: 0');
  expect(job).toContain('npx tsx scripts/newsletter/validate-changes.ts --base "$NEWSLETTER_BASE_SHA"');
  const approvalCommand = 'node --experimental-strip-types scripts/newsletter/check-auto-merge-head.ts';
  expect(job).toContain(approvalCommand);
  expect(job.indexOf(approvalCommand)).toBeLessThan(job.indexOf('npm ci'));
  expect(job).not.toContain('continue-on-error: true');
});

it('uses one shared gitleaks installer block across both newsletter cadences', () => {
  const installerBlock = normalizeInstallerBlock(extractInstallerBlock(readWorkflow(SHARED_WORKFLOW_FILE)));
  expectRequiredInstallerCommands(installerBlock);
});

it('rejects an installer block missing a required command', () => {
  const workflow = readWorkflow(SHARED_WORKFLOW_FILE).replace(
    'tar -xzf "$asset" gitleaks',
    '',
  );

  expect(() =>
    expectRequiredInstallerCommands(extractInstallerBlock(workflow)),
  ).toThrow(/tar -xzf/);
});
