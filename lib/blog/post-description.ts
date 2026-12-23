import { clampDescription } from '@/lib/seo/clamp-description'
import type { BlogPost } from '@/lib/blog'

// Historical posts are verified against their original publication records.
// Correct the snippet without editing the archived post, slug or approval.
const archiveDescriptions = new Map<string, string>([
  ['cryosphere-2026-10-21',
    'Explore how the ice sheets of Greenland and Antarctica store fresh water and what their changing ice mass means for sea level.'],
  ['marine-2026-10-14',
    'What does an eight-foot wave forecast mean on a small boat? Learn how significant wave height is calculated and why individual waves can be taller.'],
  ['tropical-2026-10-07',
    'Explore how unusually warm Gulf waters off Louisiana in October 2026 shaped the conditions for tropical storms.'],
  ['severe-storms-2026-09-12',
    'What does a Slight Risk mean in a severe weather outlook? Read the September 12, 2026 forecast for the central US and how to interpret it.'],
  ['2026-04-19-this-week-in-weather-lyrids-severe-pattern-earth-day',
    'The April 19 weather outlook covers viewing conditions for the Lyrid meteor shower, the next Plains storm system and the Northeast forecast.'],
  ['2026-04-12-super-el-nino-severe-weather-week',
    'The April 12 dispatch examines the potential for a strong El Niño in the Pacific and a multi-day severe weather outbreak across the US.'],
  ['2026-03-29-spring-storms-solar-flares-late-freeze',
    'The March 29 dispatch covers severe thunderstorms in the Ohio Valley, an M-class solar flare and a late-season freeze.'],
])

export function postDescription(post: Pick<BlogPost, 'slug' | 'summary'>): string {
  return archiveDescriptions.get(post.slug) ?? clampDescription(post.summary)
}
