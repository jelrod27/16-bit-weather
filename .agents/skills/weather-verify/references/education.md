# Education and cloud identification

- `read-your-sky.spec.ts` follows a city forecast through /read-your-sky, lesson, Atlas and Guide. Check a missing location, an invalid return destination and the original city after returning.
- `education-corrections.spec.ts` covers taxonomy filters at /cloud-types, lenticular guide navigation, source expansion, metadata and weather systems. Compare visible references with the rendered page source.
- `weather-skills.spec.ts` checks lesson steps at /education/weather-skills and rejects external return destinations. Exercise navigation on a phone as well as desktop.

Use Jest education-guides and education-seo-and-quiz for content changes. Consult planning/adr and scripts/education/README.md before generator work. Run `npm run validate:education-sources` for source changes. Check invariant notation across themes.
