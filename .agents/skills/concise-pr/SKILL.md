---
name: concise-pr
description: Write or shorten pull request titles and descriptions for 16-Bit Weather. Use when opening a PR, editing its body, or preparing text for GitHub review.
---

Read the diff and check results. Write for the maintainer deciding whether to merge.

- Give the title a concrete verb and outcome. Use the first sentence to explain what changes and why it matters.
- Aim for 30–80 words on routine PRs. A small fix can take one sentence. Add space for a migration, security consequence, or release decision when the reviewer needs it.
- Use one short verification line. Mention a failed or missing check if it changes the decision. GitHub already lists individual CI jobs.
- Include rollout actions, issue links, and editorial warnings where relevant. Leave model versions, token budgets, file inventories, and implementation history in the diff unless they affect the decision.
- When editing an existing body, preserve issue-closing keywords, required attribution, and workflow metadata such as the hidden `newsletter-generated-head` marker. Put long supporting evidence behind a link.

Example for a newsletter change:

> Switches the drafting service for the Sunday and Wednesday newsletters. Each article still gets an editorial review before publication.
>
> Generation tests passed. After merge, confirm the next run opens an article PR.
