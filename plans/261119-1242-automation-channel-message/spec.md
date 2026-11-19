# Spec — A local script posts a request into a channel (`POST /v1/channels/{id}/messages`)

Status: REVIEWED (REV-001 revised; REV-002 PASS_WITH_CONDITIONS, pre-restart condition closed) · Type: behavior change on existing product (delta spec) · CR-002

## 0. Change impact (CR-002)
- **Symptom:** the V5 harness (`~/Projects/kongcowork-harness`, `kch delegate`) tells the assignee of a
  task through `POST /v1/agents/{id}/messages`. The assignee then works and answers in its own chat.
  The owner, who watches the project channel, sees nothing.
- **Expected:** the notice of a delegated task goes into the project channel, addressed to the
  assignee. The assignee runs a channel task and answers in the channel.
- **Evidence (confirmed):**
  - Delivery `65eb455c-…` to Engineering Lead ended `completed` with a full answer, and the channel
    `f5c723a3-…` has no message after 04:45:55Z (host DB `projection_channel_messages`).
  - The automation API has only `/v1/agents/...` routes (`src/main/automation-server.ts:43-45`).
  - `ChannelService.handoff` (`src/backend/channel-service.ts:349`) posts a request of an agent into a
    channel and starts one root task for each named member (`#applyHandoff`, `requireMember`).
    The agent tool `send_to_channel` uses it (`src/backend/agent/openbot-tool-router.ts:1766`).
  - The harness refuses every `mcp__*` tool in an enrolled workspace (`internal/api/toolguard.go:37`),
    so a Lead cannot call `send_to_channel` itself.
  - The harness knows the conversation of the calling Lead and its project: `c.bound`
    (`internal/api/agent_verbs.go:61,187`).
- **Not confirmed (not run):** a harness hook gives the task packet in a channel turn. By reading,
  `hookContext` builds it from the lease alone (`internal/api/hooks.go:140-172`). Also not confirmed:
  how long a channel command receipt is kept, and the hook timeout against a longer `kch delegate`.
- **Class:** local behavior change, additive. One new loopback route; one new call in the harness.
  No schema, migration, Team API or IPC contract change.
- **Risk:** low to medium. The route lets a local script start channel work as an agent. It has the
  guards of the existing message route (token, loopback, local-scripts setting, hourly limit).

| Area | Impact | Evidence |
|---|---|---|
| Automation server | affected: new route and one new option | `src/main/automation-server.ts` |
| Wiring | affected: pass `service.channels.handoff` | `src/main/application-services.ts:2422` |
| Channel service | affected: `handoff` gets the flag `namedRecipientsOnly` (BR-08) | `channel-service.ts:349`, `#applyHandoff` |
| Team API / contracts / IPC / preload | not affected: the automation API is not a Team API route | `automation-server.ts:101-108` |
| Joined servers | N/A: the automation API is loopback on the computer that runs OpenBot, by design. A script on a server calls the server's own loopback | `docs/automation.md` |
| Renderer, mobile, web | not affected: the message is an ordinary channel request of a member | — |
| DB / migrations | not affected | — |
| Trust boundary (renderer to main) | not affected: no IPC, no navigation, no preload change | — |
| Secrets | not affected: the route logs ids only, as the other routes do | — |
| Docs | affected | `docs/automation.md`, `changelog.d/` |
| Harness (other repo) | affected: `deliver` tries the channel first | `internal/api/notify.go`, `internal/openbot/notifier.go` |

## 1. Permission matrix
| ID | Caller | Operation | Data scope |
|---|---|---|---|
| PM-AC-01 | Local script with the token file | Post a request into a channel as agent S for members R1..Rn | S and every R allow local scripts; S and every R are members of the channel; the channel is open. No other member gets a task |

No other role. A web page (an `Origin` header or a foreign `Host`) is refused before the token, as now.

## 2. State machine
N/A — no new entity state. The request makes channel tasks in their existing first state.

## 3. API list
| Method | Path | Caller | Purpose | Rule |
|---|---|---|---|---|
| POST | `/v1/channels/{channelId}/messages` | PM-AC-01 | Post a request into the channel; start one task for each recipient | BR-01..BR-08 |

Body: `{ "text", "clientMessageId", "senderAgentId", "recipientAgentIds": [1..10 ids] }`. Other keys: 400.
Answer: `202 { "channel": { "id", "name" } }`.

## 4. Module doc
- **Purpose:** a local script gives work to channel members in the channel, so the answer is there.
- **BR-01:** the sender and every recipient must exist (404) and allow local scripts (403), with the
  messages of the agent routes.
- **BR-02:** `recipientAgentIds` has 1 to 10 ids; equal ids count once. `text` has the limit of the
  agent message route (the 32 KiB body is the real limit).
- **BR-03:** each recipient uses one slot of its hourly limit (`automationRunsPerHour`). When one
  recipient is over the limit, the answer is 429, nothing is posted, and the slots taken for the
  other recipients of this request are given back.
- **BR-04:** before the post, the route reads the channel through an injected lookup: no such channel
  gives 404; an archived channel, or a sender or recipient that is not a member, gives 409 with the
  channel's `sourceText` message. Nothing is posted and no slot stays used. A failure of `handoff`
  after these checks (a race, or the store) is a 500, and the slots are given back.
- **BR-05:** the operation id is `automation:<channelId>:<clientMessageId>`. A repeat of the same id
  for the same channel and sender posts nothing new and answers 202. A repeat uses a slot again.
- **BR-06:** the route logs the channel id and the sender id, never the text.
- **BR-08:** only the named recipients get a task. `handoff` gets a new flag `namedRecipientsOnly`;
  with it, an address in the text (`@everyone`, `@Name`) adds no recipient. `send_to_channel` does
  not set the flag and keeps its behavior.
- **BR-07 (harness):** for the notice of `kch delegate`, when the Lead's own conversation is a channel
  bound to the task's project (`c.bound`), the harness posts the notice there with the Lead as sender
  and the assignee as recipient, and does not call `ClearContext` (it clears only the assignee's own
  chat, which the channel task does not use). A final refusal (HTTP 4xx) makes the harness send the
  direct message as before, with `ClearContext` in its current order. A transport error or a 5xx is
  journaled `NOTIFY_FAILED` with no direct message, because the post can have happened. Owner
  assignment and owner feedback have no channel and stay direct. `NOTIFY_SENT` gets
  `via: "channel" | "direct"`. The notifier keeps its interface; the channel call is a second,
  optional interface, so the test fakes do not change.
- **Intended:** the notice is visible to all channel members and joined clients. It holds the task
  key and the brief that the Lead wrote for the assignee.
- **Intended:** the request is a new root task of the channel, not a subtask of the Lead's running
  task. The Lead's turn does not wait for the assignee; the harness lease tracks the work.
- **Out of scope:** attachments; a note with no task; consult messages of the harness (they track a
  delivery id); a CLI command.

## 5. Acceptance criteria
```gherkin
AC-101 Script posts to a channel
  Given agents S and R allow local scripts and are members of open channel C
  When the script posts {text, clientMessageId, senderAgentId: S, recipientAgentIds: [R, R]} to C
  Then the answer is 202 with the channel id and name, and handoff got C, S, [R], the text,
       "automation:<C>:<id>" and namedRecipientsOnly

AC-102 Agent with local scripts off
  Given R, or S, does not allow local scripts
  Then the answer is 403 and handoff is not called

AC-103 Unknown agent or bad body
  When the sender is unknown, or recipientAgentIds is empty, has 11 ids, or the body has another key
  Then the answer is 404 for the unknown agent and 400 for the body, and handoff is not called

AC-104 Channel refuses
  Given no channel C: the answer is 404
  Given C is archived, or S is not a member, or R is not a member: the answer is 409 with the message
  Then handoff is not called and the slot of R is free

AC-105 Hourly limit
  Given R2 has used its hourly limit and R1 has not
  When the script posts to C for [R1, R2]
  Then the answer is 429, handoff is not called, and R1 still has its full limit

AC-106 Wrong method and web page
  When the method is GET, or the request has an Origin header
  Then the answer is 405, or 403 before the token is read

AC-109 Text cannot add a recipient
  Given member M of C with local scripts off
  When handoff runs with namedRecipientsOnly, recipients [R] and a text that starts with "@everyone"
  Then only R gets a task

AC-110 handoff fails after the checks
  Then the answer is 500 and the slot of R is free

AC-107 Harness posts the delegate notice into the Lead's channel
  Given Lead L runs `kch delegate` in channel C bound to project P, for a task of P and worker W
  Then the harness calls the channel route with sender L and recipient W, does not clear W's context,
       and journals NOTIFY_SENT via "channel"

AC-108 Harness falls back
  Given L is not in a channel of P, or the channel route answers 4xx
  Then the harness sends the direct message as before and journals via "direct"
  Given the channel route answers 5xx or does not answer
  Then no direct message goes and the journal has NOTIFY_FAILED
```
Wrong data scope: AC-102, AC-104, AC-109. Wrong state: AC-104 (archived). Idempotent: BR-05, by the
channel command store, not checked again here. Concurrent: N/A — `handoff` serializes a channel.

Tests (all run, all pass):
- AC-101..106, AC-110: `scripts/automation-cli-e2e.ts` (real `AutomationServer` over HTTP; lookup and
  `handoff` injected), 50 checks.
- AC-109: `scripts/team-api-routes-e2e.ts` (real `ChannelService.handoff` on the test database).
- AC-107, AC-108: harness `internal/api/e2e_channel_notice_test.go` (real PostgreSQL, fake host) and
  `internal/openbot/notifier_channel_test.go` (which answers are a refusal).
- Not checked: BR-05 repeat (channel command store); the wiring in `application-services.ts`
  (typecheck only); the live path on the running server.

## 6. Review log
REV-001 (independent reviewer agent, spec against code) — NEEDS_REVISION; revised as below.

| # | Finding | Level | Resolution |
|---|---|---|---|
| 1 | `handoff` fails with a plain `Error`; no 409 mapping exists | Cao | BR-04: checks through an injected lookup before the post; 404 / 409; later failure is 500 |
| 2 | An address in the text adds recipients outside the permission and the limit | Cao | BR-08 flag `namedRecipientsOnly`; AC-109 |
| 3 | "Any failure, then direct" can deliver twice | Cao | BR-07: direct only after 4xx; 5xx or transport error is `NOTIFY_FAILED` |
| 4 | Sender need not be a member; the route writes under an agent's name | TB | PM-AC-01 and BR-04: the sender must be a member (409). `docs/automation.md` Security says that the route posts as an agent |
| 5 | Receipt key has no channel; repeat rules not written | TB | BR-05: channel id in the operation id; repeat rules written |
| 6 | `ClearContext` not specified | TB | BR-07: none on the channel path; unchanged on the direct path |
| 7 | "Exactly one bound channel" was a guess | TB | BR-07 uses `c.bound` of the Lead |
| 8 | Notice becomes visible to the channel | Thấp | Stated as intended |
| 9 | "Different ids", partial 429 | Thấp | BR-02 dedupe; AC-105. 413/415 are the shared body checks, no new AC |
| 10 | Fakes of `Notifier` | Thấp | Optional second interface; fakes do not change |

REV-002 (independent reviewer agent, code against spec) — PASS_WITH_CONDITIONS.

| # | Finding | Level | Resolution |
|---|---|---|---|
| 1 | `namedRecipientsOnly` was set only in untested wiring | TB | The route sets it; AC-101 asserts it |
| 2 | Live path not verified (task packet in a channel turn) | TB | Open: smoke check after the restart |
| 3 | New root task, the Lead's task does not wait | TB | Written under "Intended"; owner to confirm |
| 4 | Early guard of `#applyHandoff` ignored the flag | Thấp | Fixed |
| 5 | A 500 after the commit gives back the slot | Thấp | Accepted: the repeat posts nothing new |
| 6 | Pre-check and `requireMember` could differ | Thấp | Accepted: both need a stored member and an existing agent; the route checks both |
| 7 | Rework and feedback notices stay direct | Thấp | Open: follow-up if the owner wants them in the channel |
| 8 | Test gaps: Origin with no token, unknown recipient | Thấp | Both added. BR-05 repeat still has no check |
| 9 | Docs: repeat uses a slot; 500 | Thấp | Added |
