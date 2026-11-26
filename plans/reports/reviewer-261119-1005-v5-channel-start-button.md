# REV-CP-002 — Start button in an empty V5 channel (CR-CP-002, AC-012)

Reviewer: separate code-reviewer agent (not the author). Scope: uncommitted diff, 12 files + ChannelProjectStart.tsx.

## Round 1 — PASS_WITH_CONDITIONS
| ID | Sev | Finding | Fix |
|---|---|---|---|
| F-1 | Medium | Button shows while the New channel flow still sends its kickoff → 2nd kickoff | module signal `kickoffInFlight`, set in try/finally around flow send |
| F-2 | Medium | Button re-enabled after a sent kickoff; new operationId per press | one operationId per component; stays disabled after `perform` ok |
| F-3 | Low | Late `state()` answer not dropped | `live` flag + effect cleanup |
| F-4 | Low | Kickoff > 20 000 chars breaks the whole state decode | host omits kickoff over `HARNESS_PROJECT_TEXT_MAX` |

Checked OK: permission (`offered()`, host `requireOwner`), wire compat (optional field, old host → no button), i18n, Joined servers (desktop remote + web), mobile N/A (spec §8).

## Round 2 — PASS
F-1..F-4 closed (diff read). Evidence by author: `typecheck:renderer` 0, `typecheck:node` 0, `harness-project.test.ts` + `channel-project-flow.test.ts` 16 passed.

## Open risks (Low, accepted)
- Flow send ok but every refresh fails → mark cleared, empty page, button enabled with another operationId → possible 2nd kickoff. Needs send ok + all refreshes failed.
- `#register` kickoff has no length guard (pre-existing).
- No Team API E2E covers `harness-project` state (pre-existing gap). No browser screenshot taken yet.
