/** @jest-environment node */
import path from 'node:path';

import { coverageDisclosure, DAY_MS, reportingWindow } from '../../lib/newsletter/coverage';
import { sundayClaimErrors } from '../../scripts/newsletter/sunday-claims';
import { validateGeneratedPost } from '../../scripts/newsletter/validate-post';
import { readySundayEvidence } from '../fixtures/newsletter/sunday-ready';
import type { CoverageAudit } from '../../lib/newsletter/coverage';

const generatedAt = '2026-12-20T12:20:55.915Z';
const window = reportingWindow(new Date(generatedAt));
const sources = [25, 42, 2, 0, 0, 0, null].map((records, i): CoverageAudit['sources'][number] => {
  const start = new Date(Date.parse(window.start) + i * DAY_MS);
  const interval = { start: start.toISOString(), end: new Date(start.getTime() + DAY_MS).toISOString() };
  return {
    id: 'spc-' + interval.start.slice(0, 10), label: 'SPC preliminary reports', url: 'https://www.spc.noaa.gov/',
    status: records === null ? 'malformed' : 'complete', usable: records !== null, records: records ?? 0,
    requested: interval, covered: records === null ? [] : [interval], retrievedAt: generatedAt,
    observationStart: null, observationEnd: null, unit: 'report days', reasons: records === null ? ['Missing'] : [],
  };
});
const { coverage } = readySundayEvidence({ version: 1, cadence: 'sunday_rearview', generatedAt, window, sources });
const dallas = coverage.sources.find(source => source.label.includes('Dallas'))!;
dallas.snapshot = JSON.stringify({ kind: 'forecast-daily-v1', daily: [{ date: '2026-12-24', tMaxF: 53.5, tMinF: 39.6 }] });

describe('Sunday editorial checks', () => {
  it('accepts the corrected December 20 edition including its historical captions and original audit', () => {
    const article = path.resolve('content/blog/2026-12-20-this-week-in-weather-2026-12-20.md');
    expect(validateGeneratedPost(article, { publication: true }).errors).toEqual([]);
  });

  it.each([
    ['A severe-weather episode on Sunday, December 13, produced **69 preliminary SPC reports** across Texas and Florida.', /25 validated/],
    ['The SPC logged 69 storm reports Monday.', /42 validated/],
    ['SPC logged 69 preliminary reports on 2026-12-13.', /25 validated/],
    ['The December 19 SPC file lists zero reports.', /missing or invalid/],
    ['The most concentrated damage reports came from the Houston area.', /rankings/],
    ['USGS marked the event as tsunami-capable.', /USGS/],
    ['The earthquake triggered a tsunami.', /USGS/],
    ['No tsunami was generated.', /USGS/],
    ['No tsunami signal was listed for either.', /USGS/],
    ['USGS flagged tsunami potential for the event.', /USGS/],
    ['The Pacific Tsunami Warning Center issued a warning after the earthquake.', /USGS/],
    ['No advisory was issued by the Pacific Tsunami Warning Center.', /USGS/],
    ['Chicago expects a Thursday night low near 27°F.', /UTC daily/],
    ['New York City warms from 43°F Tuesday night to a 61°F high Thursday.', /UTC daily/],
    ['Dallas falls to 54°F Thursday night.', /UTC daily/],
    ['Dallas drops to 54°F Thursday (UTC).', /high or low label/],
    ['Dallas overnight lows climb into the 50s.', /UTC daily/],
    ['The WPC issued a bulletin at 12:00 UTC.\n\nDallas has a high of 54°F Thursday.', /State.*UTC/],
    ['Dallas has a low of 54°F Thursday (UTC).', /39.6°F/],
    ['Dallas peaks at 90°F Thursday (UTC).', /53.5°F/],
    ['Dallas reaches 90°F Thursday (UTC).', /53.5°F/],
    ['Dallas tops out at 40°F Thursday (UTC).', /53.5°F/],
    ['Dallas bottoms out at 54°F Thursday (UTC).', /39.6°F/],
    ['Dallas has a high near 54°F Thursday.', /State.*UTC/],
    ['Dallas has a high of 54°F Friday (UTC).', /No usable daily value/],
  ])('catches %s', (sentence, expected) => {
    expect(sundayClaimErrors(sentence, coverage).join('\n')).toMatch(expected);
  });

  it.each([
    'Across December 13–18 the SPC logged 69 preliminary storm reports.',
    'The SPC recorded 25 reports on Sunday, December 13. There were no SPC reports on December 16.',
    'Charleston County accounted for 30 wind reports.',
    'At 12:54 UTC a magnitude 7.1 earthquake struck east of Hokkaido.',
    'The Pacific Tsunami Warning Center publishes official bulletins.',
    'The Pacific Tsunami Warning Center issues warnings for coastal areas.',
    '*Archive photo of Ōtsuchi after the March 2011 Tōhoku tsunami. U.S. Navy.*',
    'The city forecasts use UTC calendar days. Dallas has a high of 54°F Thursday and rain is possible Thursday night.',
    'Dallas has a low of 40°F Thursday (UTC).',
    'Dallas peaks at 54°F Thursday (UTC).',
    'Dallas bottoms out at 40°F Thursday (UTC).',
    'The Dallas low reaches 40°F Thursday (UTC).',
    'The WPC expects snow in the Cascades Thursday night.',
    '> Chicago could hit 27°F Thursday night.\n\n~~~\nUSGS marked it tsunami-capable.\n~~~',
  ])('preserves %s', sentence => {
    expect(sundayClaimErrors(sentence + '\n\n' + coverageDisclosure(coverage), coverage)).toEqual([]);
  });

  it('distinguishes a legacy recovery record from a broken or missing forecast', () => {
    const sentence = 'Dallas has a high of 54°F Thursday (UTC).';
    const check = (snapshot: string, usable = true) => sundayClaimErrors(sentence, {
      ...coverage, sources: [{ ...dallas, usable, snapshot }],
    });
    expect(check(JSON.stringify({ kind: 'forecast-recovery-v1', attempts: [] }))).toEqual([]);
    expect(check('{invalid')).toContainEqual(expect.stringMatching(/No usable daily value/));
    expect(check(dallas.snapshot!, false)).toContainEqual(expect.stringMatching(/No usable daily value/));
  });

  it('uses each seven-day interval across year boundaries', () => {
    const interval = { start: '2026-12-31T12:00:00.000Z', end: '2027-01-01T12:00:00.000Z' };
    const audit = { ...coverage, generatedAt: '2027-01-03T12:00:00.000Z',
      sources: [{ ...sources[0], id: 'spc-2026-12-31', requested: interval }] };
    expect(sundayClaimErrors('On December 31, SPC logged 56 reports.', audit).join(' ')).toMatch(/2026-12-31/);
  });
});
