/** Check specific statements the Sunday data can (and cannot) support.
 * Generation and review use the same saved evidence, never a refreshed forecast.
 */
import { z } from 'zod';

import { stripImageMarkdown } from './markdown-images';
import { splitSentences } from './post-header';
import { proseOnly, temporalClaimErrors } from './temporal-claims';
import type { CoverageAudit } from '@/lib/newsletter/coverage';

type Source = CoverageAudit['sources'][number];
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = new RegExp('\\b(?:' + weekdays.join('|') + ')\\b', 'gi');
const monthDay = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}\b/gi;

function reportCountError(text: string, days: Source[]): string | undefined {
  if (!days.length || !/\b(?:SPC|Storm Prediction Center|storm reports?)\b/i.test(text)) return;
  const count = /\b(\d[\d,]*|no|zero)\s+(?:(?:preliminary|validated|severe|weather|SPC|storm|local)\s+)*reports?\b/i.exec(text);
  if (!count) return;
  // Do not compare a range, a weekly summary or a breakdown to just its first day.
  const isoDates = text.match(/\b\d{4}-\d\d-\d\d\b/g);
  if (/\b(?:week(?:ly)?|reporting period|multiple days|(?:report|reporting) days)\b/i.test(text)) return;
  if (!isoDates && /\d\s*(?:[-–—]|to\b|through\b)\s*\d/i.test(text)) return;
  const dates = isoDates ?? text.match(monthDay) ?? text.match(weekday) ?? [];
  if (dates.length !== 1) return;
  const label = dates[0].toLowerCase();
  const source = days.find(day => {
    const date = new Date(day.requested.start);
    return day.id.slice(4) === label || weekdays[date.getUTCDay()].toLowerCase() === label ||
      date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' }).toLowerCase() === label;
  });
  if (!source) return;
  const number = /^(?:no|zero)$/i.test(count[1]) ? 0 : Number(count[1].replaceAll(',', ''));
  if (!source.usable) return source.id + ' is missing or invalid. Omit its report count, including zero.';
  if (number > source.records) {
    return source.id + ' has ' + source.records + ' validated reports. Attribute combined counts to the covered noon-to-noon UTC report days.';
  }
}

const forecastSnapshot = z.object({
  kind: z.enum(['forecast-daily-v1', 'forecast-recovery-v1']),
  daily: z.array(z.object({ date: z.string().date(), tMaxF: z.number(), tMinF: z.number() })).max(7),
});

function forecastDays(source: Source) {
  // Older editions saved coverage and recovery attempts without the values.
  if (!source.snapshot) return;
  try {
    const data: unknown = JSON.parse(source.snapshot);
    if (data && typeof data === 'object' && 'kind' in data && data.kind === 'forecast-recovery-v1' && !('daily' in data)) return;
    const snapshot = forecastSnapshot.safeParse(data);
    return snapshot.success ? snapshot.data.daily : [];
  } catch { return []; }
}

const cities = /\b(?:Atlanta|Chicago|Dallas|Denver|London|New York(?: City)?|NYC|San Francisco|Sydney|Tokyo)\b/gi;
const temperature = /[-−]?\d+(?:\.\d+)?\s*(?:°\s*F\b|°(?![A-Z])|degrees?(?:\s+Fahrenheit)?\b)/gi;
const daypart = /\b(?:overnight|tonight|morning|afternoon|evening|night(?:time)?)\b/i;
const timedExtreme = /\b(?:overnight|morning|afternoon|evening|night(?:time)?)\s+(?:highs?|lows?|temperatures?)\b/i;

function tsunamiAssessment(sentence: string): boolean {
  // An educational reference to the warning center is distinct from an event assessment.
  const text = sentence.replace(/\bTsunami Warning Cent(?:er|re)s?\b/gi, '');
  if (text !== sentence && /\b(?:warnings?|watches|watch|alerts?|advisories|advisory|bulletins?)\b/i.test(text) &&
      /\b(?:issued|posted|released|cancelled|canceled|lifted|withdrawn|extended|upgraded|downgraded|in effect)\b/i.test(text)) return true;
  return /\btsunami[- ](?:capable|generating|potential|threat|risk|warning|watch|alert|advisory|flag|signal|danger)/i.test(text) ||
    /\b(?:generated?|triggered?|produced?|caused?|generating|producing)\s+(?:a\s+)?tsunami\b/i.test(text) ||
    /\btsunami (?:was |was not |has been )?(?:generated|observed|reported|detected|expected|occurred|followed)\b/i.test(text);
}

function temperatureError(sentence: string, forecasts: Source[]): string | undefined {
  const values = sentence.match(temperature);
  if (timedExtreme.test(sentence)) return 'Use UTC daily highs and lows without inferring local times of day.';
  if (!values) return;
  // Check the clause containing the value, allowing separately timed rain/snow.
  for (const clause of sentence.split(/[,;]|\b(?:but|while|and)\b/i)) {
    if (clause.match(temperature) && daypart.test(clause)) {
      return 'Use UTC daily highs and lows. A daily city forecast cannot establish a local time of day or night.';
    }
  }
  // Only compare a single, unambiguous high or low to an exact city and weekday.
  const points = sentence.match(cities);
  const dates = sentence.match(weekday);
  // An explicit label takes precedence in phrases like "the low reaches 40°F".
  const labels = sentence.match(/\b(?:high|low|maximum|minimum)\b/gi) ??
    sentence.match(/\b(?:reaches|peaks|tops out|bottoms out)\b/gi);
  if (values.length !== 1 || points?.length !== 1 || dates?.length !== 1) return;
  const city = points[0].replace(/^New York(?: City)?$/i, 'NYC');
  const source = forecasts.find(item => item.label.toLowerCase().includes(city.toLowerCase()));
  if (!source) return;
  const daily = source.usable ? forecastDays(source) : [];
  if (!daily) return;
  const day = daily.find(row => weekdays[new Date(row.date).getUTCDay()].toLowerCase() === dates[0].toLowerCase());
  if (!day) return 'Omit the ' + dates[0] + ' temperature for ' + city + '. No usable daily value was saved.';
  if (!labels) {
    return city + ' on ' + day.date + ' UTC needs a daily high or low label for ' + values[0] + '.';
  }
  if (labels.length !== 1) return;
  const high = !/low|minimum|bottoms out/i.test(labels[0]);
  const expected = high ? day.tMaxF : day.tMinF;
  const value = parseFloat(values[0].replace('−', '-'));
  if (Math.abs(value - expected) > 0.5) {
    return city + ' on ' + day.date + ' UTC has a high of ' + day.tMaxF + '°F and a low of ' + day.tMinF + '°F. Check the value and label.';
  }
}

export function sundayClaimErrors(markdown: string, audit: CoverageAudit): string[] {
  const errors = new Set(temporalClaimErrors(markdown, audit));
  const days = audit.sources.filter(source => /^spc-\d{4}-\d\d-\d\d$/.test(source.id));
  const forecasts = audit.sources.filter(source => source.id.startsWith('forecast-'));
  const prose = stripImageMarkdown(proseOnly(markdown, audit)).replace(/[*_]/g, '');
  const roadmap = prose.search(/^##\s+Roadmap\b/im);
  const outlook = roadmap < 0 ? prose : prose.slice(roadmap);
  for (const paragraph of prose.split(/\n\s*\n/)) {
    for (const sentence of splitSentences(paragraph)) {
      const countError = reportCountError(sentence, days);
      if (countError) errors.add(countError);
      if (/\b(?:most concentrated (?:damage|storm|wind|hail) reports|hardest[- ]hit (?:area|region)|highest concentration of (?:storm |damage )?reports)\b/i.test(sentence)) {
        errors.add('Replace area rankings with a named county and its validated report count. Report counts cannot rank damage.');
      }
      if (tsunamiAssessment(sentence)) {
        errors.add('Omit tsunami assessments. USGS catalog metadata supplies no NOAA tsunami bulletin.');
      }
    }
  }
  for (const paragraph of outlook.split(/\n\s*\n/)) {
    if (!paragraph.match(cities) || (!paragraph.match(temperature) && !timedExtreme.test(paragraph))) continue;
    if (!/\bUTC\b/i.test(paragraph) && !/\bUTC (?:calendar|(?:forecast )?(?:days?|dates?))\b/i.test(outlook)) {
      errors.add('State that city highs and lows use UTC calendar days in the Roadmap.');
    }
    for (const sentence of splitSentences(paragraph)) {
      const error = temperatureError(sentence, forecasts);
      if (error) errors.add(error);
    }
  }
  return [...errors];
}
