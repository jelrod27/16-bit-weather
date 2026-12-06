import type { BlogPost } from '@/lib/blog';
import { parseModelJsonArray, parseModelJsonObject } from './model-json';
import { callNewsletterModel } from './openai';

/**
 * Asks the model to extract its own 5-10 most distinctive phrases from a
 * draft. These get added to the deny-list for future runs of the same
 * cadence so the model can see and avoid its own prior framing.
 */
export async function extractKeyPhrases(markdown: string): Promise<string[]> {
  const prompt = `Extract 5 to 10 distinctive phrases or framings from the post below. Distinctive means specific to THIS post — not generic weather vocabulary. Examples of distinctive: "polar vortex hangover", "dryline punch through Texas". Examples of not distinctive: "the storm", "rain expected".

Return a JSON array of strings only. No prose, no markdown fences.

Post:
${markdown}`;

  const raw = await callNewsletterModel({
    prompt,
    maxTokens: 800,
    temperature: 0,
  });
  return parseJsonArray(raw);
}

export interface SimilarityVerdict {
  max: number;
  worstMatch: { slug: string; score: number; reason: string } | null;
  triggerPhrases: string[];
}

/**
 * Model-based similarity check. Pass each prior post's title +
 * first 200 words + key_phrases plus the new draft. Model returns per-post
 * scores 0-1, the highest match's reason, and any specific phrases or
 * framings that triggered the overlap (those feed back into the deny-list).
 *
 * Returns max=0, worstMatch=null when no prior posts exist.
 */
/**
 * Output room for the judge. It answers with one scored entry and a reason
 * per prior post plus trigger phrases, so the ceiling has to grow with the
 * lookback: a flat 1500 was cut off once the Sunday window filled up, and
 * the pipeline silently scored that run as 0 similarity.
 */
const JUDGE_MAX_TOKENS_FLOOR = 2000;
const JUDGE_MAX_TOKENS_BASE = 1000;
const JUDGE_MAX_TOKENS_PER_POST = 300;

function judgeMaxTokens(priorPostCount: number): number {
  return Math.max(JUDGE_MAX_TOKENS_FLOOR, JUDGE_MAX_TOKENS_BASE + JUDGE_MAX_TOKENS_PER_POST * priorPostCount);
}

export async function judgeSimilarity(
  draft: string,
  priorPosts: BlogPost[],
): Promise<SimilarityVerdict> {
  if (priorPosts.length === 0) {
    return { max: 0, worstMatch: null, triggerPhrases: [] };
  }

  const priorBlock = priorPosts
    .map((post) => {
      const opening = post.content.split(/\s+/).slice(0, 200).join(' ');
      const phrases = post.key_phrases?.join(', ') ?? '';
      return `### ${post.slug}\nTitle: ${post.title}\nOpening: ${opening}\nKey phrases: ${phrases}`;
    })
    .join('\n\n');

  const prompt = `You are a similarity judge for a weather and earth-science publication. Below are recent prior posts and a new draft. Score how much the new draft overlaps each prior post in framing, voice, structure, and angle — not topic alone. Two posts about volcanoes can be very different if they take different angles.

Score each on a 0.0 to 1.0 scale where:
- 0.0 = completely distinct
- 0.5 = some shared phrasing or framing
- 0.85 = uncomfortably close, would feel repetitive to a regular reader
- 1.0 = near-duplicate

Return JSON only, with this exact shape:
{
  "scores": [{"slug": "...", "score": 0.0, "reason": "..."}],
  "max": 0.0,
  "worst_slug": "...",
  "trigger_phrases": ["...", "..."]
}

trigger_phrases should list specific phrases or framings from the new draft that drove the highest overlap, so the writer can avoid them on a retry.

PRIOR POSTS:
${priorBlock}

NEW DRAFT:
${draft}`;

  const raw = await callNewsletterModel({
    prompt,
    maxTokens: judgeMaxTokens(priorPosts.length),
    temperature: 0,
  });

  const parsed = parseJsonObject(raw) as {
    scores?: Array<{ slug: string; score: number; reason: string }>;
    max?: number;
    worst_slug?: string;
    trigger_phrases?: string[];
  };
  const scores = parsed.scores ?? [];
  // Defensive: take the larger of the model's reported `max` and what we
  // can derive from `scores`. Models occasionally report inconsistent
  // values; we'd rather over-flag than miss a near-duplicate.
  const reportedMax = typeof parsed.max === 'number' ? parsed.max : 0;
  const derivedMax = scores.reduce(
    (m, s) => (typeof s.score === 'number' && s.score > m ? s.score : m),
    0,
  );
  const max = Math.max(reportedMax, derivedMax);
  const worstSlug = parsed.worst_slug;
  const worstEntry =
    scores.find((s) => s.slug === worstSlug) ??
    scores.reduce<(typeof scores)[number] | undefined>(
      (best, s) => (!best || s.score > best.score ? s : best),
      undefined,
    );
  return {
    max,
    worstMatch: worstEntry
      ? { slug: worstEntry.slug, score: worstEntry.score, reason: worstEntry.reason }
      : null,
    triggerPhrases: parsed.trigger_phrases ?? [],
  };
}

export function checkOpenerCollision(currentHash: string, priorHashes: string[]): boolean {
  return priorHashes.includes(currentHash);
}

const parseJsonArray = parseModelJsonArray;
const parseJsonObject = parseModelJsonObject;
