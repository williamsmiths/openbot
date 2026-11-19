# Spec — Subagent card in a channel on a joined server (`channel-subagents-v1`)

Status: REVIEWED (REV-001 PASS_WITH_CONDITIONS, conditions closed) · Type: bug fix on existing product (delta spec) · CR-001

## 0. Change impact (CR-001)
- **Symptom:** in a channel on a joined server, the subagents of a member's turn show as a plain
  bullet list. There is no card, no progress, and no Subagent side pane.
- **Expected:** the same card as in an agent chat (`SubagentGroup`), each row opens the Subagent pane.
- **Evidence (confirmed):**
  - Host DB `projection_channel_messages`: message `a9fd5e35-…:subagents` has `itemType = "subagents"`
    and 3 entries in `message.subagents`.
  - `conversationSubagentsText` (`packages/contracts/src/ipc-conversation-subagents.ts:141`) writes the
    titles as the message text: the fallback for a client without the field.
  - The host adds `subagents` only on agent conversation routes
    (`packages/contracts/src/team-protocol/v8-adapter.ts:257`, `current.ts:698`). The channel codec
    (`side-routes.ts` `CHANNEL_CODEC`) drops it on `POST /v1/channels/read`.
  - The renderer makes a `subagents` row only when the field is present
    (`src/renderer/src/app-message-projection.ts:93`), else a text row.
- **Not confirmed:** no wire capture was made. The local (non-joined) channel path was read in code
  only (`src/backend/channel-service.ts:2949-2957` wraps the whole conversation message). Live
  progress was not observed in the app. By code reading, a changed row of a turn (its `subagents`
  included) is captured again and published (`src/backend/channel-service.ts:2961-2972`), which sends
  `channels-changed`, and the client then reads the page again.
- **Class:** cross-module, additive wire contract. No schema, migration, permission or state change.
- **Risk:** low. Additive and optional; a peer without the capability gets the wire it gets today.
  Main risk: a channel page over the WebRTC frame budget (see BR-03).

| Area | Impact | Evidence |
|---|---|---|
| Team API contract | affected: new optional capability | `side-routes.ts`, `current.ts` |
| Host routes | affected: pass the negotiated flag; advertise only with channels; `limit === 1` fallback | `team-api-server.ts:2334`, `team-api-server.ts:2546` (channel gate), `team-webrtc-host-peer.ts:832`, `team-api/route-channels.ts` |
| Capability lists | affected | `current.ts`: export, `TEAM_CURRENT_CAPABILITIES`, bootstrap and legacy filters, `TEAM_PROTOCOL_V9_ONLY_CAPABILITIES`; `side-routes.ts` `TeamSideRouteOptions.channelSubagents` |
| Clients (desktop joined, web, mobile transport) | affected: accept the field | `remote-server-http.ts:128`, `team-webrtc-client-transport.ts:613`, `team-client/remote-peer.ts:1802` |
| Renderer | card: not affected (drawn when the field is present; pane owner is the channel id). Pane: affected, a channel gave it an empty agent name | `ConversationTimeline.tsx:1294`, `composer-store.ts:26`, `ConversationPanels.tsx:697` |
| Mobile | no UI change: it draws no subagent card and keeps the text. It advertises every capability, so its channel pages and its page cache get larger by the lists | `team-client/remote-peer.ts`, `apps/mobile/.../workspace-cache.ts` |
| Release notes | affected: the server must also be on the new version | `changelog.d/channel-subagents.md` |
| DB / migrations | not affected | host already stores the field |
| Authorization | not affected: same route, same visibility filter | `route-channels.ts` |
| Channel events | not affected: `channels-changed` carries no message | `channels-v1.ts:403` |

## 1. Permission matrix
N/A — no new role, operation or data scope. `POST /v1/channels/read` keeps its checks: a member
reads only a visible channel, and messages of hidden agents are removed before the codec.

## 2. State machine
N/A — no entity state changes. The subagent states (`running/completed/failed/stopped`) are as-built.

## 3. API list
| Method | Path | Change | Rule |
|---|---|---|---|
| POST | `/v1/channels/read` | response message may carry `subagents` | BR-01..BR-04 |

## 4. Module doc
- **Purpose:** a client of a joined server shows the subagents of a channel turn as the card.
- **Capability:** `channel-subagents-v1`, protocol 9 only (`TEAM_PROTOCOL_V9_ONLY_CAPABILITIES`),
  advertised only by a host that has channels.
- **BR-01:** the host adds `subagents` beside the frozen keys of the inner `message` of a channel
  page only for a request that advertises the capability. Other peers get today's wire.
- **BR-02:** the value is the one of subagents-v1 (`ConversationSubagent[]`), with the same clamp and
  a 1 000 000 code-unit budget per page, newest messages first. A list over the budget is left out;
  its message keeps the text. Each channel message gets the list of its own source message, by
  position: a revised turn keeps the inner message id in two channel messages.
- **BR-03:** the page must still fit one WebRTC frame. The route measures the body with the stored
  `subagents` and halves the message limit until it fits. At one message, when the text cut is not
  enough, the message goes without `subagents`.
- **BR-06:** the Subagent pane of a channel names the author of the row that holds the subagent.
- **BR-04:** a client accepts the field whenever present. A present malformed list fails closed.
- **BR-05:** the message text stays the title list, so an older client and mobile show what they show now.
- **Flow:** member turn starts subagents → host stores the `subagents` message in the channel →
  client reads the page with the capability → renderer draws `SubagentGroup` → a row opens the pane.
- **Out of scope:** a subagent card on mobile; channel list previews; any change to subagents-v1.

## 5. Acceptance criteria
```gherkin
AC-001 Client with the capability reads a channel page
  Given a channel message with itemType "subagents" and 2 subagents on the host
  When a protocol 9 client with channel-subagents-v1 posts /v1/channels/read
  Then the inner message has "subagents" equal to the stored list and the title text

AC-002 Client without the capability
  Given the same channel
  When a client without channel-subagents-v1 reads the page
  Then the inner message has no "subagents" key and keeps the title text

AC-003 Host advertises the capability
  When a protocol 9 peer and a protocol 8 peer read the compatibility route of a host with channels
  Then only the protocol 9 peer gets channel-subagents-v1, and a host without channels does not send it

AC-004 Malformed list fails closed
  Given a source page whose message has a "subagents" value that is not a valid list
  When the codec adds the field
  Then it throws and no page is returned

AC-006 Revised turn
  Given two channel messages with the same inner message id and different lists
  When a client with the capability reads the page
  Then each channel message has its own list

AC-007 One message over the frame
  Given a newest message whose valid subagents alone exceed the WebRTC frame budget
  When a client with the capability reads the page
  Then the page has that message without "subagents", with its text, and fits the budget

AC-005 Renderer draws the card (existing behaviour, checked by reading; no renderer E2E was run)
  Given a channel page row with "subagents"
  Then the row kind is "subagents" and SubagentGroup opens the Subagent pane of the channel
```
Roles, data scope, state, idempotency and concurrency scenarios: N/A — the change adds one read-only
field to one existing read route and no write.

Tests: AC-001..004, 006, 007 are checks of `scripts/team-api-routes-e2e.ts` (real `TeamApiServer`
and channel store over HTTP). BR-02 page budget and BR-06 have no automated check.

## 6. Review log
REV-001 (independent reviewer agent, spec against code) — PASS_WITH_CONDITIONS.

| Finding | Level | Resolution |
|---|---|---|
| BR-02/BR-03 had no AC; no Team API E2E named | TB | AC-006, AC-007 added; checks in `team-api-routes-e2e.ts`. The 1 000 000 budget has no check (open) |
| Lists keyed by inner message id collide on a revised turn | TB | Lists go by position; AC-006 |
| Pane shows an empty agent name in a channel | TB | BR-06; pane takes the author of the row. Checked by typecheck only |
| Wrong citation of `channel-service.ts:2949` | Thấp | Corrected |
| Channel gate at `team-api-server.ts:2546` not listed | TB | Listed and implemented; AC-003 |
| Capability lists, option flag, changelog not listed | Thấp | Listed |
| Contract file written before the review ended | Thấp | Accepted: it was rewritten after the review; no existing file changed before it |
| `limit === 1`: text cut does not shrink the lists | TB | Route drops `subagents` of that message; AC-007 |
| Mobile gets larger pages and cache | Thấp | Impact table corrected; no change |
| Live progress on `channels-changed` not confirmed | TB | Open: stated under "Not confirmed" |
| Released peers / frozen adapters | — | Không thấy |

REV-002 (independent reviewer agent, code against spec) — PASS_WITH_CONDITIONS.

| Finding | Level | Resolution |
|---|---|---|
| AC-004 check could pass on an error of the frozen decoder | TB | The check now asserts the message "Invalid channel subagents." |
| Release note says "with progress"; live progress not confirmed | TB | Traced in code (capture → publish → `channels-changed`); not observed in the app (open) |
| After the `subagents` drop, a large text can still be over the frame | Thấp | Accepted: the text of a subagents message is its short title list |
| Peer without the capability gets smaller pages than needed | Thấp | Not a regression; no change |

