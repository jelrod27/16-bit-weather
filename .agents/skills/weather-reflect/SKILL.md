---
name: weather-reflect
description: Capture a reusable engineering lesson from a verified 16-Bit Weather bug, incident or recurring review finding. Use for retrospectives and explicit requests to update project knowledge.
---

Use the supplied incident, diff, tests and relevant PR. Avoid unrelated session history, personal data and raw operational logs. Separate observed symptoms from the demonstrated cause. For uncertain intent consult [weather-why](../weather-why/SKILL.md).

Choose one durable home. Search it first and consolidate overlapping guidance.

- A reproducible invariant belongs in a regression test when executable changes are requested. Link the test from the [feature page](../weather-verify/references/README.md) when the verification process changes.
- A recurring diagnosis belongs in [API reliability](../../../planning/lessons/api-reliability.md), [map rendering](../../../planning/lessons/map-rendering.md), [database operations](../../../planning/lessons/database.md) or [deployment](../../../planning/lessons/deployment.md).
- A changed subsystem boundary belongs in [architecture](../../../planning/architecture/). Record an accepted design tradeoff under [ADRs](../../../planning/adr/). Keep engineering rules in [CODING.md](../../../CODING.md).

For a retrospective alone, return the proposed lesson. For requested documentation edits, update the smallest relevant section. Include the trigger, mechanism, prevention and a link to regression evidence. A transient outage with no transferable finding needs no permanent rule. Check affected paths and run `npm run test:agents:weather`. Report the lesson, evidence and any uncertainty.
