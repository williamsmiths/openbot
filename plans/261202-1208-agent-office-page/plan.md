# Agent Office page — phase 1

Status: built, reviewed, not committed · Owner: kong-lab · Demo source: `plans/visuals/agent-office-demo.html`

## Context
A desktop window page that shows the agents of the active server as pixel people in a 2.5D office.
It reads only data the renderer already has. No IPC, database or Team API change.

## Permission matrix
N/A — read-only view of data the user already sees (agent list, activity, usage). No new action.
The only action is "Open chat", which already exists in the sidebar.

## State machine (per agent, derived each frame)
| App state (source) | Office state | Look |
|---|---|---|
| mood `failed` (`createAgentActivity`) | failed | red `!` |
| mood `waiting` (prompt or approval) | waiting | hourglass |
| mood `working` + activity `reading`/`searching`/`browsing`/`reviewing` | thinking | dots |
| mood `working` + activity `editing`/`working` or none | typing | typing, screen glow |
| mood `working` + activity `running` | running | spinner, sweat |
| mood `working` + activity `delegating` | delegating | envelope to channel screen |
| mood `responded` | done | check, smile |
| none | idle | seated; sometimes a walk to the pantry |

## Data (read)
- Agents: `useAgents().agentList` (name, model, provider, avatar hue/colour). First 15 get desks.
- Activity: `useTurns().turnProgress[agentId]` (`activity`, `detail`).
- Events: `usagePort().agent.onScopedEvent` — `turn-started` (origin) and `turn-completed`.
- Tokens: `getHostAnalytics(last 30 days, serverId)` → `agents[].processedTokens`; refresh on `turn-completed` (debounced).
- Joined server: same stores are scoped to the active server; analytics need `host-analytics` (main proxies). Without it the badges hide.

## Acceptance criteria
- AC-001 Given the rail, when the user opens "Office", the page shows one pixel person per agent (max 15), with the agent name on hover/click.
- AC-002 Given an agent starts a turn, its person types within one frame of the store update; the envelope colour follows `origin`.
- AC-003 Given `turn-progress` activity changes, the status icon follows the table above.
- AC-004 Given analytics are available, each person has a token badge with its 30-day tokens; the header shows the total.
- AC-005 Given a person is clicked, a sheet shows name, provider · model, 30-day tokens, state and the current step detail, and "Open chat" opens that agent's conversation.
- AC-006 Zoom (wheel, buttons), drag and Follow work; Fit returns to the whole floor.
- AC-007 All text comes from `@openbot/i18n` keys (`office.*`, `app.rail.office`).
- AC-008 Web client and mobile are unchanged (phase 2).

## Out of scope (phase 2)
Web client port, mobile, decorative staff, sender-to-receiver envelopes (needs a source agent id on `turn-started`).

## Checks
`bun run typecheck:renderer`, `biome check` on changed files, run `bun run dev` and screenshot the page.

## Result (2026-12-02)
- Checks: `typecheck:renderer` pass; `biome check` on office files clean; `i18n:check` has no office errors (pre-existing unused keys elsewhere).
- Dev app: Office opens from the rail, 4 seeded agents at desks, badges show 30-day tokens, sheet (incl. 0 tokens), Open chat, zoom 100→196→fit verified over CDP.
- Independent review fixed: H1 walking through walls, H2 stale tokens after a server switch, M3 zero tokens, M1 frame budget (~30 fps, paused when hidden), M2 reduced motion, L1/L3/L4/L5.
- Open: AC-002 live turn not run (it spends provider tokens); M4 keyboard path to a person (sidebar still opens each chat).

## Phase 1b (2026-12-02): staff, work list, signs, toasts
- AC-009 Staff (receptionist, waiter, cleaner, cat) walk on room lanes; no badge, not pickable; footer says they use no tokens. Reduced motion: they stand still.
- AC-010 Work list beside the floor: running agents (status, step, start time when seen), then up to 5 just-finished turns (from `turn-completed` or a working→idle change). Click a row → select + follow.
- AC-011 Pixel wood room signs over each door (canvas text from `app.office.room.*`), replace the floating labels.
- AC-012 While Office is mounted, `html[data-office-open]` hides `.provider-update-toast`; other toasts unchanged.
- Result: typecheck:renderer, biome, check:ui pass; dev app over CDP: live turn shows in Work then Just finished, row click opens sheet and follows, toast hidden (computed `visibility: hidden`), no page errors. Screenshots `.openbot-build/dev-automation/office-v3-fit-1.png`, `office-work-live-0.png`, `office-work-pick.png`.
