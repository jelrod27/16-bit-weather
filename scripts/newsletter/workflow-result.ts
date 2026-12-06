import fs from 'node:fs';
import path from 'node:path';

import { coverageDisclosure, coverageOutcome } from '@/lib/newsletter/coverage';
import { readPublicationBundle } from '@/lib/newsletter/publication';
import { validateGeneratedPost } from './validate-post';
import { sundaySourceErrors } from './source-quality';

function main(): void {
  const report = JSON.parse(fs.readFileSync('newsletter-output/run.json', 'utf8'));
  if (report.stage !== 'ready' || report.dryRun || !['complete', 'partial'].includes(report.outcome)) throw new Error('No validated candidate ready for a PR');
  const postFile = path.relative(process.cwd(), report.filePath).replaceAll('\\', '/');
  if (!postFile.startsWith('content/blog/') || postFile.includes('..')) throw new Error('Ready newsletter must include a publishable post in content/blog');
  const validation = validateGeneratedPost(report.filePath, { publication: true });
  if (!validation.ok) throw new Error(validation.errors.join('\n'));
  const bundle = readPublicationBundle(fs.readFileSync(report.filePath, 'utf8'));
  const sourceErrors = sundaySourceErrors(bundle.audit);
  if (sourceErrors.length) throw new Error(sourceErrors.join('\n'));
  if (report.outcome !== coverageOutcome(bundle.audit)) {
    throw new Error('Run outcome does not match the publication audit');
  }
  const relative = (file: string): string => path.relative(process.cwd(), file).replaceAll('\\', '/');
  const values = {
    outcome: report.outcome, post_file: postFile, audit_file: relative(bundle.auditPath),
    receipt_file: relative(bundle.receiptPath),
    title: String(report.title).replace(/[\r\n]/g, ' '),
  };
  if (!process.env.GITHUB_OUTPUT) throw new Error('GITHUB_OUTPUT is required');
  fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
  const gaps = bundle.audit.sources.filter(source => source.status !== 'complete');
  const coverage = gaps.length
    ? `Source coverage is **${report.outcome}**. Check the disclosures for ${gaps.map(source => source.label).join(', ')}.`
    : `Source coverage is **${report.outcome}**.`;
  const { GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SERVER_URL = 'https://github.com' } = process.env;
  const runLink = GITHUB_REPOSITORY && GITHUB_RUN_ID
    ? ` [Source and image checks](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}#summary)`
    : '';
  const body = [
    '**Editorial merge required.** Review the article in Files changed. Merging publishes it.',
    coverage + runLink,
  ].join('\n\n');
  fs.writeFileSync('newsletter-output/pr-body.md', body + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) {
    const details = [
      values.title, coverageDisclosure(bundle.audit),
      `Audit: \`${values.audit_file}\`\n\nReceipt: \`${values.receipt_file}\``,
      validation.auditMarkdown,
    ].join('\n\n');
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, details + '\n');
  }
}

if (process.argv[1]?.endsWith('workflow-result.ts')) {
  try { main(); } catch (error) { console.error('[newsletter]', error); process.exitCode = 1; }
}
