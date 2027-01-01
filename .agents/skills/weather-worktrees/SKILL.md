---
name: weather-worktrees
description: Inventory 16-Bit Weather Git worktrees, identify stale registrations and merged branches, estimate disk use, and plan or perform explicitly requested worktree cleanup.
---

Run from the Weather repo root. Use `npm run worktrees` for local status or `npm run worktrees -- --github --sizes` for a cleanup review. For JSON use `npm run --silent worktrees -- --github --sizes --json`. The script only reads. It compares against local origin/main. Compare that SHA with `gh api repos/jelrod27/16-bit-weather/commits/main --jq .sha` before relying on ancestry.

- **Keep** covers active, dirty, locked, detached, main, primary and uncertain checkouts. The inventory checks registered nested worktrees and top-level symlinks between checkouts. Inspect deeper links and outside dependents manually. An incomplete link scan blocks the shortlist. Ahead counts include squash merges. Check `git -C "$path" log --oneline origin/main..HEAD` for unique work. A matching PR requires the same branch and full SHA. GitHub lookup covers open PRs and the most recent 300 merged PRs. Investigate older branches individually with `gh pr list -R jelrod27/16-bit-weather --state all --head "$branch"`. Never infer abandonment from age.
- **Inspect metadata** means Git marked a missing directory prunable. Check for offline mounts, moved directories, unique detached commits and recoverable index data. Use `git worktree prune --dry-run --verbose` to see the actual scope. Pruning is global and may affect other registrations.
- **Inspect ignored** isolates otherwise integrated checkouts with ignored data. Check names locally via `git -C "$path" status --short --ignored=matching`. Protect local credentials, drafts and unique artifacts. Do not print their contents.
- **Review** means clean and reachable from the baseline or matched to a merged PR. Confirm the session has ended and inspect ignored data before proposing removal. Sizes from du include dependencies and build outputs. Shared storage, nested trees and hard links make these estimates approximate.

Report counts, candidate paths, heads, PRs, estimated space and blockers. Keep machine-specific reports outside the repository. For new isolated tasks prefer a sibling directory named weather-<topic> with branch codex/<topic> from verified main. Reuse a clean dedicated checkout when appropriate.

Only remove worktrees or prune metadata on explicit request covering those targets. Recheck path, SHA, status, locks, open PRs and dry-run scope immediately beforehand. Stop on changes or uncertainty. Use ordinary `git worktree remove -- "$path"` for a confirmed checkout. Never force, delete branches as a side effect, or run a broader prune than authorized. Re-inventory afterwards.
