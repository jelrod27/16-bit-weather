/** @jest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { collectSundayEvidence } from '../../scripts/newsletter/data/sunday-evidence';
import { pickImagesForContent } from '../../scripts/newsletter/content-match';
import { judgeSimilarity } from '../../scripts/newsletter/repetition';
import { callNewsletterModel } from '../../scripts/newsletter/openai';
import { runSunday } from '../../scripts/newsletter/sunday';
import { publishPost } from '../../scripts/newsletter/publish';
import { validateGeneratedPost } from '../../scripts/newsletter/validate-post';
import { readySundayEvidence } from '../fixtures/newsletter/sunday-ready';
import type { SundayEvidence } from '../../scripts/newsletter/data/sunday-evidence';

jest.mock('../../scripts/newsletter/data/sunday-evidence', () => ({ ...jest.requireActual('../../scripts/newsletter/data/sunday-evidence'), collectSundayEvidence: jest.fn() }));
jest.mock('../../scripts/newsletter/state', () => ({ ...jest.requireActual('../../scripts/newsletter/state'), loadHistory: jest.fn(() => []) }));
jest.mock('../../scripts/newsletter/content-match', () => ({ ...jest.requireActual('../../scripts/newsletter/content-match'), pickImagesForContent: jest.fn(async () => []) }));
jest.mock('../../scripts/newsletter/openai', () => ({ callNewsletterModel: jest.fn() }));
jest.mock('../../scripts/newsletter/repetition', () => ({
  ...jest.requireActual('../../scripts/newsletter/repetition'),
  judgeSimilarity: jest.fn(async () => ({ max: 0, worstMatch: null, triggerPhrases: [] })), extractKeyPhrases: jest.fn(async () => []),
}));

const window = { start: '2026-11-01T12:00:00.000Z', end: '2026-11-08T12:00:00.000Z' };
const evidenceWithoutForecasts: SundayEvidence = {
  warnings: null, spcSummary: null, spaceSummary: null, quakeSummary: null, forecast: null, national: null,
  coverage: { version: 1, cadence: 'sunday_rearview', generatedAt: '2026-11-08T17:40:00.000Z', window, sources: [
    { id: 'swpc-kp', label: 'Kp', url: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', requested: window,
      covered: [window], retrievedAt: window.end, usable: true, status: 'complete', records: 1, observationStart: window.start,
      observationEnd: window.start, unit: 'observations', reasons: [] },
    { id: 'forecast', label: 'Forecast', url: 'https://api.open-meteo.com/v1/forecast', requested: window,
      covered: [], retrievedAt: window.end, usable: false, status: 'unavailable', records: 0, observationStart: null,
      observationEnd: null, unit: 'forecast days', reasons: ['Unavailable'] },
  ] },
};
const evidence = readySundayEvidence(evidenceWithoutForecasts.coverage);
const invalid = '## Rearview\n\nA compact set of storm reports was recorded.\n\n## Roadmap\n\nRain arrives Wednesday into Thursday (November 19–20).';
const valid = invalid.replace('Wednesday into Thursday', 'Thursday into Friday');

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(collectSundayEvidence).mockResolvedValue(evidence);
  jest.mocked(judgeSimilarity).mockResolvedValue({ max: 0, worstMatch: null, triggerPhrases: [] });
});

it('holds an edition with no city forecasts before asking the model to write prose', async () => {
  jest.mocked(collectSundayEvidence).mockResolvedValue(evidenceWithoutForecasts);
  jest.mocked(callNewsletterModel).mockResolvedValue(valid);
  await expect(runSunday()).rejects.toThrow(/city forecast/i);
  expect(callNewsletterModel).not.toHaveBeenCalled();
});

it('fails closed before image selection when temporal contradictions exhaust the generation budget', async () => {
  jest.mocked(callNewsletterModel).mockResolvedValue(invalid);
  await expect(runSunday()).rejects.toThrow(/temporal/i);
  expect(callNewsletterModel).toHaveBeenCalledTimes(3);
  expect(pickImagesForContent).not.toHaveBeenCalled();
});

it('feeds a concrete calendar correction into the next generation attempt', async () => {
  jest.mocked(callNewsletterModel).mockResolvedValueOnce(invalid).mockResolvedValue(valid);
  const result = await runSunday();
  expect(result.draft).toContain('Thursday into Friday');
  expect(result.retries).toBe(1);
  expect(callNewsletterModel).toHaveBeenNthCalledWith(2, expect.objectContaining({ prompt: expect.stringMatching(/expected Thursday–Friday/) }));
});

it('retries a source error with specific feedback and accepts the corrected Sunday draft', async () => {
  const wrong = valid.replace('A compact set of storm reports was recorded.', 'USGS marked the event as tsunami-capable.');
  jest.mocked(callNewsletterModel).mockResolvedValueOnce(wrong).mockResolvedValue(valid);
  const result = await runSunday();
  expect(result.retries).toBe(1);
  expect(result.draft).not.toContain('tsunami-capable');
  expect(jest.mocked(callNewsletterModel).mock.calls[1][0].prompt).toMatch(/CORRECTIONS FROM PRIOR ATTEMPT:[\s\S]*USGS/i);
});

it('holds repeated local-night estimates before picking images', async () => {
  jest.mocked(callNewsletterModel).mockResolvedValue(valid + ' Chicago has a Thursday night low near 27°F.');
  await expect(runSunday()).rejects.toThrow(/UTC/);
  expect(callNewsletterModel).toHaveBeenCalledTimes(3);
  expect(pickImagesForContent).not.toHaveBeenCalled();
});

it('checks source claims again after rewriting for similarity', async () => {
  jest.mocked(callNewsletterModel).mockResolvedValueOnce(valid).mockResolvedValue(valid + ' Dallas drops to 54°F Thursday night.');
  jest.mocked(judgeSimilarity).mockResolvedValueOnce({ max: 0.9, worstMatch: null, triggerPhrases: [] });
  await expect(runSunday()).rejects.toThrow(/UTC/);
  expect(pickImagesForContent).not.toHaveBeenCalled();
});

it('recovers the November 15 edition when the writer repeats Tuesday, November 11', async () => {
  const coverage = {
    ...evidenceWithoutForecasts.coverage,
    generatedAt: '2026-11-15T18:31:48.000Z',
    window: { start: '2026-11-08T12:00:00.000Z', end: '2026-11-15T12:00:00.000Z' },
  };
  jest.mocked(collectSundayEvidence).mockResolvedValue(readySundayEvidence(coverage));
  jest.mocked(callNewsletterModel).mockResolvedValue('## Rearview\n\nStorm reports arrived Tuesday, November 11.\n\n## Roadmap\n\nThe forecast is unavailable.');

  const result = await runSunday();
  expect(result.draft).toContain('Wednesday, November 11');
  expect(result.retries).toBe(0);
  expect(callNewsletterModel).toHaveBeenCalledTimes(1);
});

it('corrects edition weekdays again after a similarity rewrite and validates the publication bundle', async () => {
  const coverage = { ...evidenceWithoutForecasts.coverage, generatedAt: '2026-11-15T18:31:48.000Z',
    window: { start: '2026-11-08T12:00:00.000Z', end: '2026-11-15T12:00:00.000Z' } };
  jest.mocked(collectSundayEvidence).mockResolvedValue(readySundayEvidence(coverage));
  const readyCoverage = readySundayEvidence(coverage).coverage;
  const draft = '## Rearview\n\nStorm reports arrived Wednesday, November 11.\n\n## Roadmap\n\nThe forecast is unavailable.';
  jest.mocked(callNewsletterModel).mockResolvedValueOnce(draft).mockResolvedValue(draft.replace('Wednesday', 'Tuesday'));
  jest.mocked(judgeSimilarity).mockResolvedValueOnce({ max: 0.9, worstMatch: null, triggerPhrases: [] });
  const result = await runSunday();
  expect(result.draft).toContain('Wednesday, November 11');
  expect(result.retries).toBe(1);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'newsletter-calendar-recovery-'));
  try {
    const published = await publishPost({
      cadence: 'sunday_rearview', body: result.draft, openerHash: result.openerHash, keyPhrases: result.keyPhrases,
      similarityMax: result.similarity.max, similarityJudge: 'test', modelUsed: 'test', images: result.images,
      imageAudit: result.imageAudit, spotlight: null, retries: result.retries, wordCount: result.wordCount, closerUsed: 'test',
    }, { coverage: readyCoverage, root });
    expect(validateGeneratedPost(published.filePath, { publication: true, root }).errors).toEqual([]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

it('rechecks a similarity rewrite instead of allowing it to reintroduce a contradiction', async () => {
  jest.mocked(callNewsletterModel).mockResolvedValueOnce(valid).mockResolvedValue(invalid);
  jest.mocked(judgeSimilarity).mockResolvedValueOnce({ max: 0.9, worstMatch: null, triggerPhrases: [] });
  await expect(runSunday()).rejects.toThrow(/temporal/i);
  expect(pickImagesForContent).not.toHaveBeenCalled();
});

it('rejects a contradictory edited post even with a freshly valid publication receipt', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'newsletter-temporal-gate-'));
  try {
    const result = await publishPost({
      cadence: 'sunday_rearview', body: invalid, openerHash: 'test', keyPhrases: [], similarityMax: 0,
      similarityJudge: 'test', modelUsed: 'test', images: [], imageAudit: [], spotlight: null,
      retries: 0, wordCount: 30, closerUsed: 'test',
    }, { coverage: evidence.coverage, root });
    expect(validateGeneratedPost(result.filePath, { publication: true, root }).errors.join(' ')).toMatch(/expected Thursday–Friday/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

it('validates source claims on saved posts independently of the receipt and model', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'newsletter-source-gate-'));
  try {
    const result = await publishPost({
      cadence: 'sunday_rearview', body: valid + ' USGS marked the event as tsunami-capable.',
      openerHash: 'test', keyPhrases: [], similarityMax: 0, similarityJudge: 'test', modelUsed: 'test',
      images: [], spotlight: null, retries: 0, wordCount: 30, closerUsed: 'test',
    }, { coverage: evidence.coverage, root });
    const validation = validateGeneratedPost(result.filePath, { publication: true, root });
    expect(validation.errors).toEqual([expect.stringMatching(/tsunami/i)]);
    expect(callNewsletterModel).not.toHaveBeenCalled();
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
