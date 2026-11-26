# Spec — V5 project in New channel (`harness-project-v1`)

Status: DRAFT for owner visual check · Type: new feature on existing product (channel creation)

## 1. Context
- Today a V5 project starts from the `/init-project` skill (agent "New agent"): it runs
  `~/Projects/kongcowork-harness/deploy/team/add_project.py`, creates channel `<name> · V5` with the
  four V5 Leads, binds it to the harness project, then sends the onboarding / discovery kickoff.
- Goal: the same result from the New channel dialog, without a CLI or an agent in between.
- Reuse: `add_project.py` (idempotent: project, limits, delegate policy, memberships, enroll,
  channel binding), the existing channel `save` and `send` commands, the leads in
  `deploy/team/leads.local.json`. No new agent, no harness change.
- Plain channels (no harness) keep the current dialog unchanged.

## 2. Permission matrix
| Actor | See "V5 Team" | Inspect folder | Initialize / Resume |
|---|---|---|---|
| Local user (this computer is the host) | ✓ when harness is installed | ✓ | ✓ |
| Joined server, owner | ✓ when host advertises `harness-project-v1` | ✓ | ✓ |
| Joined server, admin / member | — (hidden) | — (403) | — (403) |
Reason for owner-only: the host runs `git` and `add_project.py` on its machine and the harness treats the host as its Owner (same gate as `project-memory-v1`).

## 3. State machine (dialog, V5 Team mode)
| From | Event | To | Effect |
|---|---|---|---|
| closed | open dialog | plain | load harness state once (local) / if capability (remote) |
| plain | pick "V5 Team" | v5.editing | members = 4 Leads, lead = Product |
| v5.editing | name / mode / folder change (debounced) | v5.checking | `inspect` |
| v5.checking | result: problems | v5.blocked | chips in danger tone, primary disabled |
| v5.checking | result: no problems, not registered or channel missing | v5.ready | primary = Create |
| v5.checking | result: registered and channel exists | v5.resume | primary = Open channel |
| v5.ready | Create | v5.registering | `register` (prepare repo + add_project.py) |
| v5.registering | ok, channel missing | v5.creating | channel `save` (create) with returned instructions |
| v5.creating | ok | v5.kickoff | channel `send` kickoff → Product Lead |
| v5.kickoff | ok | closed | channel opens |
| v5.registering / creating / kickoff | error | v5.ready | Alert; retry keeps the same channelId (idempotent) |
| v5.resume | Open channel | closed | select channel; nothing re-run, no onboarding |
| any | Cancel / close | closed | nothing written after the last finished step |

Repo preparation (host): existing + path outside `$HOME`, git, clean → use · existing + path inside
`$HOME`, git, clean → `git clone` to `/var/tmp/kc-work/<slug>` (reuse when it is already a git repo) ·
new + no path → create `/var/tmp/kc-work/<slug>` (git init, README, first commit) · new + path → same
rules as existing, an empty or missing folder outside `$HOME` is created and initialized.

## 4. API list (`harness-project-v1`, owner-only, POST)
| Route | Request | Response |
|---|---|---|
| `/v1/admin/harness-project/state` | `{}` | `{available, leads{product,design,engineering,quality}, projects[{slug,name,repo,mode,channelId}]}` |
| `/v1/admin/harness-project/inspect` | `{name, mode, path?}` | `{slug, repo, action: use\|copy\|create, problems[], registered{channelId}\|null}` |
| `/v1/admin/harness-project/register` | `{name, mode, path?, channelId}` | `{slug, repo, check, created, channelId, channelName, instructions, kickoff}` |
Problems: `bad-name`, `not-found`, `not-dir`, `not-git`, `dirty`, `inside-home`, `exists`.
IPC: `hostAdmin.getHarnessProjects`, `inspectHarnessProject`, `registerHarnessProject` (scoped, local + remote),
`hostAdmin.chooseHarnessFolder` (local only: native folder picker; a joined server has no picker on this computer).

## 5. Module doc
- Host: `src/main/harness-project.ts` (`HarnessProjectService`), route `src/main/team-api/route-harness-project.ts`.
- Contract: `packages/contracts/src/team-protocol/harness-project-v1.ts`.
- UI: `ChannelCreateDialog.tsx` + `ChannelProjectFields.tsx`; flow in `channel-project-flow.ts`.
- Paths: `add_project.py` from `KC_HARNESS_ADD_PROJECT`, else `~/Projects/kongcowork-harness/deploy/team/add_project.py`;
  advertised only while `add_project.py`, `leads.local.json`, `~/.local/share/kc-harness/bin/kch` and the owner socket exist.
- Data: N/A — no OpenBot database change (harness and `projects.local.json` own the project state).
- Channel instructions and kickoff texts are agent prompts from the `/init-project` skill, built on the host.

## 6. Acceptance criteria (Gherkin)
```gherkin
AC-001 Plain channel unchanged
  Given the New channel dialog
  When I keep "Channel" (or the host has no harness)
  Then I see Channel name and Add agents only, and Create makes a normal channel

AC-002 V5 Team mode visible only with the harness
  Given a host without add_project.py, leads file, kch or owner socket
  Then the "Channel | V5 Team" switch is not shown
  And on a joined server it is shown only to the owner when the host advertises harness-project-v1

AC-003 Four Leads chosen automatically
  When I pick "V5 Team"
  Then Product, Design, Engineering and Quality Lead are selected and locked
  And Product Lead is the channel lead

AC-004 Existing project in a folder
  Given "Existing project" and a clean git folder outside $HOME
  When I press Create
  Then add_project.py runs with --mode existing and --channel <new id>
  And channel "<name> · V5" is created, isolated, with the 4 Leads
  And Product Lead gets the read-only onboarding kickoff ("Chỉ đọc, không sửa code")

AC-005 Folder inside $HOME is copied, never moved
  Given a clean git folder under $HOME
  Then the dialog shows "Copy → /var/tmp/kc-work/<slug>"
  And Create clones it there and registers the copy

AC-006 Folder problems block Create
  Given a folder that is missing, not a folder, not git, or has uncommitted changes
  Then a danger chip names the problem and Create is disabled

AC-007 New project
  Given "New project" and no folder
  Then the repo /var/tmp/kc-work/<slug> is created with one commit
  And Product Lead gets the discovery kickoff

AC-008 Resume without onboarding again
  Given the name of a registered project whose channel exists
  Then the primary button is "Open channel"
  And pressing it opens the channel, runs nothing and sends no kickoff

AC-009 Safe retry
  Given register, channel creation or kickoff failed
  When I press Create again
  Then no second project or channel is created (same channelId) and the missing steps run

AC-010 Joined server
  Given a joined server whose owner I am, with harness-project-v1
  Then I type the folder path (no Browse button) and the same flow runs on that server
  And admins and members get 403 from the routes
```

## 7. Spec review
N/A now — owner rule: review after the owner checks the feature visually.

## 8. Not in scope
Sync (`/init-project <name> sync`), budget input, editing the check command, mobile app (N/A — channel
creation of V5 projects is a desktop/web task; mobile keeps the plain channel form).

## 9. As built (2026-11-18, after REV-CP-001)
Supersedes §3–§6 where they differ; recorded so the spec matches the code.
- Folders are used where they are, inside `$HOME` or not; nothing is cloned (AC-005 replaced). The folder rules
  are `add_project.py --inspect` (protected dirs, `/`, `$HOME`, inside another repo); a new folder is checked
  against the same protected list before it is created (F-05).
- Uncommitted changes are shown per repository as information, not a blocker (AC-006 replaced).
- Problems: `bad-name` (also a name that starts with `-`, F-07), `no-path`, `not-found`, `refused` (tool
  refusal; also a registered project with no recorded folder, F-03).
- AC-011: a folder that holds several git repositories lists them; the owner keeps a subset (`--repos`). A retry
  of a registered project passes the repositories it was registered with (F-01).
- A registered project whose channel is missing finishes with Create and binds the new channel (F-02).
- A failed kickoff is not resent by a retry; the owner resends it in the channel (F-08).
- Register runs once per project at a time on the host; a joined client waits 11 min (F-10). Channel ids from
  a client must be UUIDs (F-07). New products go to `/var/tmp/kc-work/<slug>`, which must be a private folder of
  this user (F-06; owner may later choose another root).

## 10. Delta CR-CP-002 (2026-11-19): Start button in an empty V5 channel
Owner request: a V5 channel whose kickoff was never sent (made by `/init-project`, or F-08) shows a button
that sends it, instead of a pasted text.
- Permission: same as §2 (local user; joined-server owner with `harness-project-v1`). Others see no button.
- State: empty channel + bound project with `kickoff` → button · click → sending (disabled) → first message
  appears → empty state gone. Send error → the controller's own error, button again.
- API: `state` rows get an optional `kickoff` (the §5 text built on the host from the project's mode, name,
  repo and repos). An older host omits it → no button (no new route, no new capability).
- UI: `ChannelEmptyState` gets the port through `ChannelConversationEnvironment.project` (desktop + web client).
  Mobile N/A (§8). Data: N/A.

```gherkin
AC-012 Start an empty V5 channel
  Given a channel bound to a registered V5 project, with no message, and I may use V5 Team on this host
  Then its empty screen shows "Start onboarding" (existing) or "Start discovery" (new)
  When I press it
  Then the project kickoff is sent once to the channel lead, and the button is disabled while it is sent
  And a channel that is not bound, has messages, or a host without `kickoff` shows no button
```
