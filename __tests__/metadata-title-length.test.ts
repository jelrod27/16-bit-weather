/**
 * Guards the title and description budget that the root title template makes
 * possible.
 *
 * `app/layout.tsx` sets `title.template = '%s | 16 Bit Weather'`, so a child
 * segment's own title is rendered with a 17-character brand suffix appended.
 * Keeping the segment title at or under 43 characters keeps the rendered
 * `<title>` inside the ~60 characters Google shows. Descriptions are held to
 * 160 for the same reason.
 *
 * Routes whose metadata needs request context (city, blog post, Guide, warning
 * detail, deep-sky object) are covered by their own builder tests.
 */

// This suite reads metadata only. Keep request-time server APIs out of jsdom;
// production rendering is checked against the built Next manifests separately.
jest.mock('next/server', () => ({ connection: jest.fn().mockResolvedValue(undefined) }))

import fs from 'fs'
import path from 'path'
import type { Metadata } from 'next'

/** The suffix `title.template` appends to every child title. */
const BRAND_SUFFIX = ' | 16 Bit Weather'
const MAX_RENDERED_TITLE = 60
const MAX_SEGMENT_TITLE = MAX_RENDERED_TITLE - BRAND_SUFFIX.length
const MAX_DESCRIPTION = 160

/** Layout modules that export a static `metadata` object, discovered from disk. */
function staticMetadataLayouts(): string[] {
  const appDir = path.join(process.cwd(), 'app')
  const found: string[] = []

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === 'api') continue
        walk(full)
      } else if (entry.name === 'layout.tsx') {
        const source = fs.readFileSync(full, 'utf-8')
        if (source.includes('export const metadata')) {
          found.push(path.relative(appDir, full).split(path.sep).join('/'))
        }
      }
    }
  }

  walk(appDir)
  return found.sort()
}

describe('static route metadata fits a search result', () => {
  const layouts = staticMetadataLayouts()

  it.each(['alerts', 'warnings'])('%s sets one canonical, a bare title and a share image', async (route) => {
    const { metadata } = await import(`@/app/${route}/page`) as { metadata: Metadata }
    expect(typeof metadata.title).toBe('string')
    expect(metadata.title).not.toContain('16 Bit Weather')
    expect(String(metadata.title).length).toBeLessThanOrEqual(MAX_SEGMENT_TITLE)
    expect(metadata.alternates?.canonical).toBe(`https://www.16bitweather.co/${route}`)
    expect(metadata.openGraph?.images).toEqual([expect.objectContaining({ url: expect.stringMatching(/^\/api\/og\?/) })])
  })

  it('finds the layouts to check', () => {
    // The root layout plus the hub layouts; a big drop means the walk broke.
    expect(layouts.length).toBeGreaterThan(15)
    expect(layouts).toContain('layout.tsx')
    expect(layouts).toContain('severe/layout.tsx')
  })

  it.each(layouts)('%s fits the title and description limits', async (relativePath) => {
    const { metadata } = (await import(`@/app/${relativePath.replace(/\.tsx$/, '')}`)) as {
      metadata: Metadata
    }
    const { title, description } = metadata
    if (title == null && description == null) {
      // Robots-only layouts are intentionally absent from search results.
      expect(metadata.robots).toMatchObject({ index: false })
      return
    }

    expect.hasAssertions()
    if (typeof title === 'string') {
      expect(title.length).toBeLessThanOrEqual(MAX_SEGMENT_TITLE)
      expect(title).not.toContain('16 Bit Weather')
      expect(title).not.toContain('16-Bit Weather')
    } else if (title && 'template' in title && title.template) {
      expect(title.template).toBe(`%s${BRAND_SUFFIX}`)
      expect(('default' in title ? title.default : title.absolute).length).toBeLessThanOrEqual(MAX_RENDERED_TITLE)
    }
    if (typeof description === 'string') {
      expect(description.length).toBeLessThanOrEqual(MAX_DESCRIPTION)
    }
  })
})
