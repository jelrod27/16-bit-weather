# Newsletter and blog

Read scripts/newsletter/README.md and the workflow changed. Trace the generated article, review marker, merge conditions and published slug. Use fixtures and the existing Jest newsletter-workflows and newsletter suites. Verify the generated head marker, date, source attribution, imagery, links and publication eligibility without dispatching publication.

- `blog.spec.ts` covers /blog and individual articles. Compare date labels across time zones before and after hydration, inspect rendering errors and check the article link from the index.
- For metadata and indexing include [public search](journeys.md). For dynamic feeds see [news](news.md).

Report article rendering and automation eligibility independently. Neither proves a live publication. Only check deployment evidence for an actual authorized release.
