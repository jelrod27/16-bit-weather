---
name: weather-how
description: Explain how a 16-Bit Weather feature works today, from route and user action through data, caching, rendering and failure handling. Use for walkthroughs and onboarding.
---

Start read-only. Identify the branch and revision. If the question concerns a deployed or main version, verify that revision separately from local changes. Choose the closest entry point.

| Question | Start here |
| --- | --- |
| Forecast, city, cache, hourly | [Weather data](../../../planning/architecture/weather-data.md) |
| Tiles, overlays, forecast radar | [Radar](../../../planning/architecture/radar.md) |
| Flight selection, clocks, routes | [Aviation](../../../planning/architecture/aviation.md) |
| Warning identity, delivery, ingestion | [Bitwatch](../../../planning/architecture/bitwatch.md) and [domain terms](../../../CONTEXT.md) |
| Newsletter or education generation | [Newsletter](../../../scripts/newsletter/README.md) or [Guide](../../../scripts/education/README.md) runbook |
| Other user flows | [Feature index](../weather-verify/references/README.md) and [subsystem map](../../../CLAUDE.md) |

Pick one representative request. Trace its real callers with rg, following the identifier that connects each step, such as coordinates plus units, frame valid time, callsign plus leg, or Warning Event ID. Check the current implementation and a relevant test. Identify where cached or delayed data diverges from the successful path and what the user sees. Separate local flags and fixtures from confirmed production behavior.

Answer with the result first, a short trace with file and symbol links, and the most relevant failure boundary. For historical intent use [weather-why](../weather-why/SKILL.md). For an explicitly requested verification use [weather-verify](../weather-verify/SKILL.md).
