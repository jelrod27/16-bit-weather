# 16-Bit Weather design principles

**Pass five, selected for local rollout on 24 December 2026.** Use the Los Angeles forecast at 390px and 1440px as the reference for artwork, density and reading order. Use the Education Hub and Travel Hub to compare a reading page with an interactive tool. The saved comparison gallery belongs with the local rollback snapshots.

## How a weather page should work

1. **Orient the reader.** Lead with the selected place, local time and available actions. Keep location, units, selected day and return links intact across tools. Put actionable warnings ahead of routine information. Distinguish nearby alerts from coverage at the pin.
2. **Show the answer first.** Give each page a primary reading or task. On the forecast that means current weather, next hours and week, followed by observations, updates and climate context. On radar it means the map, time and legend. On a lesson it means an explanation and a diagram.
3. **Use pixel art where it carries meaning.** Use the recognizable sky, landmarks, weather icons and brand for character. Keep all readings and controls real text. Keep artwork out of the screen reader tree. Preserve contrast over bright skies and dark terrain.
4. **Group information by task.** A single surface can contain related readings separated by fine rules. Align headings, units and comparison columns. Use a shared scale for comparable intervals. Keep exact values, units, station attribution and source links with charts. Explain missing readings, stale data and uncertainty. Preserve zero.
5. **Let the layout adapt.** Stack primary tasks in reading order on phones. Use a side column when it clarifies what belongs together. Long names, warning text and translations may expand. Keep controls within reach and avoid page-wide horizontal scrolling.

## Shared visual choices

| Element | Forecast reference | Application |
| --- | --- | --- |
| Page | ResponsiveContainer, 1152px including gutters | Use 16px side gutters and 1120px of content on wide screens. Keep reading text within about 76 characters. Maps can use the viewport. |
| Type | IBM Plex Sans through --font-reading, .forecast-title | Use 18px section titles on phones, 20px on desktop, 14–16px body copy, 12px or larger supporting labels. Use tabular numbers for aligned readings. |
| Color | app/theme.css | Use theme foreground, muted foreground, primary, card, border and focus tokens. Clear Sky uses deep navy, white and blue. Include text or symbols with hazard colors. |
| Surfaces | styles/forecast-surfaces.css | Use 1px subtle borders, theme radius, 8–16px internal gaps, and 16–24px between groups. Use separators within a group. |
| Actions | City switcher, day disclosure, updates list | Prefer labeled actions and 44px touch targets. Use chevrons for disclosure or navigation, external arrows for new windows. Maintain visible keyboard focus, escape and return behavior. |
| States | Forecast brief, observations, warnings | Design loading, empty, offline, stale, denied permission, error and recovery states alongside the populated screen. Respect reduced motion and all supported themes. |

## Growing the artwork library

The pin selects the nearest eligible center in lib/weather/forecast-landscape.ts. Radii describe illustrative coverage. They have no role in geocoding, hazard coverage or observations.

- Start a new city with a reviewed regional scene. Add the center, radius in kilometers and scene name. The catalog type and forecast-visuals tests check the slug and coordinates. Review overlapping neighbors, suburbs and namesakes.
- For a distinctive place, add a silhouette in components/weather/landmarks.tsx or regional-scenes.tsx. Reuse the sky, daylight, precipitation, skyline and water layers in forecast-scene.tsx. Reserve the left side for the reading. Check mobile crops, wide displays, long conditions, day, night, rain and snow.
- Leave unmatched pins on the neutral horizon. As the catalog grows, generate the small index from city coordinates and reviewed scene assignments at build time. If artwork starts adding meaningful script weight, split by region and measure load time and layout shifts. Keep weather text independent of artwork loading.

## Applying pass five across routes

The root layout applies the reading font and shared styles from `styles/site.css`. Use the shared navigation and footer with existing theme tokens. Give a section landing page one real heading inside `SectionTitle` from `components/section-title.tsx`. Choose a subject that describes the page. Reserve dynamic weather and location artwork for the forecast. A storm illustration on the warning center should never communicate alert status.

Keep article headings, warning details, account forms and system messages focused on their content. Map, radar and model viewers need room for the data and use the compact home link. Preserve monospace for code and technical notation, and maintain hazard labels and chart legends. Use `data-notation` to opt a monospace label out of the reading font.

| Order | Surfaces | First checks |
| --- | --- | --- |
| 1 | Navigation, footer, home, search, city directory, forecast and hourly | Location continuity, save and share, density, mobile menu, first visit |
| 2 | Warnings, alerts, severe, radar, map, tropical, winter and GFS | Hazard prominence, accessible legends, update times, playback and map controls |
| 3 | Aviation, stargazer, space weather and travel | Units, time zones, selected day, dense data and specialized controls |
| 4 | Education, glossary, cloud types, weather systems, earth sciences, Read Your Sky, fun facts, climate guides, news, blog and about | Reading width, figures, attribution, deep links, structured content |
| 5 | Authentication, dashboard, profile and system pages | Forms, validation, preferences, saved cities, loading, errors and recovery |

Before closing each group, inventory its routes and compare against the approved reference at 320, 390, 768, 1024 and 1440px. Use matched fixtures and check keyboard, screen reader names and reading order, contrast, zoom, long values and reduced motion. Exercise data, actions and failure states in Chromium and Firefox. Review bundle cost, layout shift and Lighthouse results. Record deliberate exceptions with the reason and screenshots. Recheck shared journeys across the entire site at the end.
