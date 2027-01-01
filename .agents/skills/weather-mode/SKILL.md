---
name: weather-mode
description: Coordinate multi-step 16-Bit Weather engineering work or resume an interrupted task. Use when asked for Weather Mode or when choosing among investigation, repair, verification and release workflows.
---

Read [AGENTS.md](../../../AGENTS.md) and [CODING.md](../../../CODING.md). Confirm the target checkout, revision and requested outcome. Pick the narrowest matching row. Open the linked skill only when needed. A request to investigate stays read-only. Preserve the user's limits across transitions.

| Request | Workflow |
| --- | --- |
| Explain behavior or rationale | Use [How](../weather-how/SKILL.md) for present behavior and [Why](../weather-why/SKILL.md) for historical intent. Ground both in the requested revision. |
| Fix a defect | Reproduce with a real entry point or fixture, identify the failing boundary, add a regression case and verify the scoped fix with [Verify](../weather-verify/SKILL.md). |
| Design or build a feature | Identify the user outcome, existing [decisions](../../../planning/adr/) and data owner. Define missing, stale and out-of-coverage outcomes where applicable. Implement in verifiable steps and update the [feature map](../weather-verify/references/README.md). |
| Refactor | Trace callers, pin existing behavior with tests and compare before and after. For a cleanup request identify unused paths and preserve unrelated work. |
| Improve performance | Establish the route, device, cache state and baseline metric. Trace the bottleneck and repeat the same measurement. Use the Lighthouse guidance in CODING.md for full comparisons. |
| Investigate production | Identify the affected time, route and deployment SHA. Correlate available Sentry events with Vercel and provider evidence. Reproduce with sanitized inputs. Distinguish a failed feed from an empty result. See [deployment evidence](../../../planning/lessons/deployment.md). |
| Review, monitor or ship a PR | Use the [Weather PR loop](../16bit-weather-pr/SKILL.md). Use [concise-pr](../concise-pr/SKILL.md) for PR text. Check authorization for each external operation. |
| Inventory or organize checkouts | Use [Worktrees](../weather-worktrees/SKILL.md) for a read-only inventory and a scoped proposal before any requested cleanup. |
| Resume work | Match the request to a worktree, branch and PR. Read status, local and staged diffs, and the latest checks for that SHA. Identify what changed since the handoff. Continue only the outstanding authorized steps. |
| Capture a lesson | Use [Reflect](../weather-reflect/SKILL.md) to trace the evidence to a test or one maintained document. |

Report the outcome, changed files, checks actually run, skipped coverage and remaining risks. For a handoff include the worktree, revision, uncommitted changes and next unresolved step. Never infer permission to delete, reset, bypass hooks, contact others, push or merge from the selected workflow.
