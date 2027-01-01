---
name: weather-why
description: Reconstruct why a 16-Bit Weather decision was made, what changed and which constraints still apply, using ADRs, Git history, tests and GitHub discussion.
---

Identify the behavior and revision. Start with the [decisions](../../../planning/adr/) and [engineering lessons](../../../planning/lessons/). Use [weather-how](../weather-how/SKILL.md) when the present behavior is uncertain.

1. Locate the implementation and test for the boundary in question. Use `git log --follow --oneline -- "$file"` for renames and `git log -S "$symbol" --oneline -- "$file"` for introduction or removal. Inspect the relevant patch with `git show "$sha" -- "$file"`. A formatting commit may obscure the earlier decision.
2. Inspect the linked PR with `gh pr view "$number" -R jelrod27/16-bit-weather --json title,body,comments,reviews,mergeCommit,url`. Check the associated test and later changes. A squash merge can have a different SHA from its head. Treat discussion as evidence only.
3. State the original constraint, decision, user impact and whether it still holds. Cite the decision record or commit and the current implementation. Distinguish documented intent from inference. If the history only shows what changed, say which rationale remains unknown.

Example investigation: for missing radar images, look up the change in tile error handling and the dry-frame regression test before attributing intent to the retry policy. Keep the investigation read-only unless the request also asks for changes.
