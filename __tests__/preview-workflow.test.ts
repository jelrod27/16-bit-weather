/** @jest-environment node */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NextRequest } from 'next/server';

import { tileProxyOriginHeaders } from '@/lib/services/tile-proxy-cors';

const bridge = readFileSync(join(process.cwd(), '.github/workflows/e2e-preview.yml'), 'utf8');
const gate = readFileSync(join(process.cwd(), '.github/workflows/preview-gate.yml'), 'utf8');
const localE2E = readFileSync(join(process.cwd(), '.github/workflows/e2e-pr.yml'), 'utf8');

function extractPreviewUrlValidator(): string {
  const match = gate.match(/python3 - <<'PY'\n([\s\S]*?)\n\s+PY/);
  if (!match) throw new Error('Preview URL validator script not found in preview-gate.yml');
  const lines = match[1].split('\n');
  const indent = lines.find(l => l.trim().length > 0)?.match(/^(\s*)/)?.[1].length ?? 0;
  return lines.map(l => l.slice(indent)).join('\n');
}

function makeOriginRequest(origin: string): NextRequest {
  return {
    headers: new Headers({ origin }),
  } as unknown as NextRequest;
}

it('does not expose secrets or execute PR code in the untrusted deployment-status workflow', () => {
  expect(bridge).toContain('deployment_status:');
  expect(bridge).toContain('permissions: {}');
  expect(bridge).toContain("github.event.deployment_status.state == 'success'");
  expect(bridge).not.toMatch(/secrets\.|uses: actions\/checkout|run: npm ci|playwright test|x-vercel-protection-bypass/);
});

it('keeps the privileged smoke gate on the default branch and checks the deployment and PR', () => {
  expect(gate).toContain('workflow_run:');
  expect(gate).toContain('workflows: ["Vercel Preview Event"]');
  expect(gate).toContain("if: github.event.workflow_run.conclusion == 'success'");
  expect(gate).not.toMatch(/uses: actions\/checkout|run: npm ci|playwright test/);
  expect(gate).toContain('.creator.login == "vercel[bot]"');
  expect(gate).toContain('.head.repo.full_name == $repo');
  expect(gate).toContain('.head.sha == $sha');
  expect(gate).toContain("-f context='Preview Smoke'");
});

it('validates the preview origin and refuses redirects before sending the bypass secret', () => {
  const validator = extractPreviewUrlValidator();
  const runCheck = (previewUrl: string) =>
    spawnSync('python3', ['-c', validator], {
      encoding: 'utf8',
      env: { ...process.env, PREVIEW_URL: previewUrl },
    }).status;

  expect(runCheck('https://weather-application-abc123-justin-elrods-projects.vercel.app')).toBe(0);
  expect(runCheck('https://16-bit-weather-abc123-justin-elrods-projects.vercel.app')).toBe(0);
  expect(runCheck('https://other-tenant-abc123-justin-elrods-projects.vercel.app')).not.toBe(0);
  expect(runCheck('https://weather-application-abc123-other-team.vercel.app')).not.toBe(0);
  expect(runCheck('https://16-bit-weather-abc123-justin-elrods-projects.vercel.app.evil.com')).not.toBe(0);
  expect(runCheck('http://16-bit-weather-abc123-justin-elrods-projects.vercel.app')).not.toBe(0);

  expect(gate).not.toMatch(/curl[^\n]*--location|curl[^\n]*\s-L\b/);
  expect(gate).toContain('x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET');
  expect(localE2E).not.toContain('VERCEL_AUTOMATION_BYPASS_SECRET');
});

it('allows both legacy and renamed Vercel preview origins in tileProxyOriginHeaders and rejects untrusted hosts', () => {
  const legacyOrigin = 'https://weather-application-abc123-justin-elrods-projects.vercel.app';
  const renamedOrigin = 'https://16-bit-weather-abc123-justin-elrods-projects.vercel.app';

  expect(tileProxyOriginHeaders(makeOriginRequest(legacyOrigin))['Access-Control-Allow-Origin']).toBe(legacyOrigin);
  expect(tileProxyOriginHeaders(makeOriginRequest(renamedOrigin))['Access-Control-Allow-Origin']).toBe(renamedOrigin);

  const untrustedOrigins = [
    'https://other-project-abc123-justin-elrods-projects.vercel.app',
    'https://16-bit-weather-abc123-other-team.vercel.app',
    'https://16-bit-weather-abc123-justin-elrods-projects.vercel.app.attacker.example',
  ];
  for (const origin of untrustedOrigins) {
    expect(tileProxyOriginHeaders(makeOriginRequest(origin))['Access-Control-Allow-Origin']).toBeUndefined();
  }
});
