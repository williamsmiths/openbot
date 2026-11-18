# REV-CP-001 — Independent review: V5 Team channel (`harness-project-v1`)

Date: 2026-11-18 · Reviewer: separate agent (read-only) · Scope: files listed in the request (Project Memory files ignored)
Spec: `plans/261118-channel-project-init/spec.md` (DRAFT)

## Gate: NEEDS_REVISION

Core security is sound (no shell, owner gate, capability gating, trusted IPC). Revision is needed for one
data-scope bug on retry, one state-machine bug that blocks valid projects, and a spec that no longer matches
the code (AC-005, AC-006, problem list, new AC-011).

## Commands run (read-only)

| Command | Result |
|---|---|
| `bunx vitest run src/main/harness-project.test.ts src/main/team-api/route-harness-project.test.ts src/renderer/src/features/channels/channel-project-flow.test.ts src/backend/agent/provider-diagnostics.test.ts` | 4 files, 24 tests pass |
| `bun scripts/type-checker.ts --noEmit -p tsconfig.node.json` / `-p tsconfig.web.json` | both exit 0 |
| `bun scripts/i18n-check.ts` (no `--fix`) | exit 1; only pre-existing keys `mobile.server.trending.prompt`, `provider.picker.selectEffort`. No feature key. (A first run 2 min earlier listed `error.team.harnessProject*` as untranslated; `untranslated.json` then changed at 12:58:56 by another session. The tree changed during review.) |
| `bunx biome check <30 feature files>` | 15 errors: see F-09 |
| Not run | full `bun run build`, Team API e2e, browser screenshots, `add_project.py` register (forbidden) |

## Findings

| ID | Sev | Evidence | Problem | Fix |
|---|---|---|---|---|
| F-01 | High | `src/main/harness-project.ts:281`, `:319-321`; harness `add_project.py:94-108,155-158` | Retry on a registered multi-repo project widens the repo scope. `#prepare` returns `repos: []` for a registered project, so `chosen` is empty and no `--repos` goes to `add_project.py`. The tool then adds every child repo of the folder as a repo root, and `instructions`/`kickoff` list them all. Path: register with `repos:["web"]` succeeds, channel `save` fails, user presses Create again in the same dialog (AC-009). The repo the owner left out is now in the agents' sandbox. (Code reading; not executed.) | For a registered project, read `repos` from `--status` (the entry has it) and pass them as `--repos` (names relative to the folder) when they are a subset. Add a test: register subset → register again → same `--repos`. |
| F-02 | High | `channel-project-state.ts:268-273` (`!result.registered`), `ChannelProjectFields.tsx:106-109` | The state machine (spec §3: "not registered **or channel missing** → v5.ready") is not met. Registered + channel missing (or `channelId: null`) shows "Registered" and a disabled "Create" with no exit. Live example: `projects.local.json` has `team-camera` with no repo and no channel. The same happens if the dialog closes after `register` and before `save` (AC-009 across dialogs), or if the user deleted the V5 channel. | `ready()`: allow `registered && !resumable()` when `registered.folder` is set. Then `register` binds the channel (host already uses `registered.channelId ?? input.channelId`). Add a flow/state test. |
| F-03 | Medium | `harness-project.ts:281`, `:311`, `:317` | A registered entry with no `repo` (legacy `{id}` entry, e.g. `team-camera`) gives `folder: ""`. If register runs, `add_project.py` gets `""` and `realpath("")` is the Electron process cwd (from source: the OpenBot repo). | In `#prepare`, return a problem (`refused`, detail "no folder recorded") when `registered.repo` is empty, or use the typed path. |
| F-04 | Medium | Spec `spec.md:40-43,51,89-95` vs `harness-project-v1.ts:3-8,39-47`, `ChannelProjectFields.tsx:82`, tests "AC-011" | Spec drift. Code: folder used in place (no clone to `/var/tmp/kc-work`), uncommitted work is info not a blocker, problems are `bad-name/no-path/not-found/refused`, multi-repo selection (AC-011). Spec still says AC-005 copy, AC-006 dirty blocks, problems `not-dir/not-git/dirty/inside-home/exists`. AC-011 does not exist. | Update spec §3, §4 problem list, AC-005, AC-006; add AC-011; record the owner decision (CR id). Re-review the delta. |
| F-05 | Medium | `harness-project.ts:288`, `:293-294`, `:345-367` | Mode "new" with a typed missing/empty path: `mkdir -p`, `git init`, commit run **before** any folder rule. The harness rules (`resolve`: not `/`, not `$HOME`, not `.ssh`, `.config`, `.local/share/kc-harness`, `OpenBot`, …) run only after. A typo or a remote owner can create a repo in a protected dir (e.g. `~/.config/x`), then the tool refuses it and the repo stays. | Before `#create`, apply the same rules: resolve the nearest existing parent with `realpath`, reject paths that overlap the protected list or equal `/`/`$HOME`. Better: add `--inspect --would-create` to the tool so the rules stay in one place. |
| F-06 | Medium | `harness-project.ts:84`; harness rules now allow `$HOME` | New products go to `/var/tmp/kc-work/<slug>`. Upstream systemd (`tmp.conf`: `q /var/tmp … 30d`, active on Fedora/Arch, commented out on this Ubuntu host) deletes files there after 30 days without use, so the repo can be lost. `/var/tmp` is world-writable: on a shared VPS another user can pre-create `kc-work`. Here it is `kong-lab 700`, so it is safe on this machine. | Use a durable root (for example `~/Projects/<slug>` or an XDG data dir) now that the tool accepts `$HOME`. Or at least `lstat` `kc-work`: owner = current uid, not a symlink, mode 0700. |
| F-07 | Medium | `harness-project.ts:317` + `add_project.py:116-117` (`opt` = first `argv.index`) | Argument confusion. The project name is positional, but the tool looks up options anywhere in argv. A name `--channel`, `--mode`, `--repos` or `--budget-usd` gives slug `channel` etc. and corrupts harness state (binds the folder path as channel id, stores mode = path, or crashes after the project POST). A remote `channelId` is only "1-128 chars" (`harness-project-v1.ts:149`, `admin-wire.ts:23`), so `--mode` is accepted as channelId. No shell, owner-only, so no code execution. | Treat a name that starts with `-` as `bad-name`. Validate `channelId` as a UUID in `parseHarnessProjectRegisterInput`. In the harness, move to `argparse` (or stop parsing at `--`). |
| F-08 | Low | `channel-project-flow.ts:80-83,100-114` | AC-009 says "the missing steps run". A failed kickoff is never resent: the dialog is closed, and a retry finds the channel and only opens it. This is a deliberate choice ("never onboards twice") but it is not in the spec. | Write it into AC-009 (kickoff failure shows in the channel; the owner resends). Or keep a "kickoff pending" flag. |
| F-09 | Low | biome | `organizeImports` in `application-services.ts`, `host-admin-handlers.ts`, `team-api-server.ts`, `client-use.ts`, `dependencies.ts`, `WorkspaceOverlays.tsx`, `WebWorkspace.tsx` (fixable). Test lint: `harness-project.test.ts:15` (`Record<string, object>` plugin), `:43` (unsafe `as`), `:173` (`!`); `channel-project-flow.test.ts:63,85,109,116` (unsafe `as`). | `bunx biome check --write` for imports; replace the assertions with typed builders. |
| F-10 | Low | `host-admin-handlers.ts:643-647`, `WebWorkspace.tsx:1814-1828` | Remote `register` has no explicit `timeoutMs`. The host allows 10 min (`COMMAND_TIMEOUT_MS`). The direct HTTP default is 15 s (`remote-server-http.ts:29`). WebRTC POST is about 10.5 min. Not confirmed which transport a joined desktop uses, or how long `add_project.py` takes. A client timeout and retry runs a second `add_project.py` at the same time on the host. There is no host lock, and `projects.local.json` is written without locking. | Pass `timeoutMs` ≥ 10.5 min for register. Serialize `register` per slug on the host (an in-flight map). |
| F-11 | Low | `channel-project-port.ts:139`, `channel-project-flow.ts:76`, `harness-project.ts:117,222` | Hard-coded English user-visible text: "No server is active." can reach the Alert through `setError`. Detail values `"no result"` / `"status"` sit inside a translated message. | Use i18n keys (or `sourceText`) for these. |
| F-12 | Low | `channel-project-state.ts:250-256` | An `inspect` error stays on screen after a later successful inspect. It clears only when the mode or path changes, not when the name changes or an inspect succeeds. | `setError(null)` on inspect success. |
| F-13 | Low | AGENTS.md "Joined servers"; `route-harness-project.test.ts` | The route test covers only `checkHarnessProjectAccess`. No Team API test (`scripts/team-api-routes-e2e.ts`) for the 3 routes: owner 200, admin/member 403, capability missing 400, codec round-trip. Project Memory has the same gap. | Add an e2e block with a fake `TeamApiHarnessProject`. |
| F-14 | Info | `~/Projects/kongcowork-harness` `git status` | The feature needs the **uncommitted** harness change (`--inspect`, `--repos`, multi-repo). Harness HEAD `a564966` has no `--inspect`. With it, the capability is still advertised (only files are checked), and every folder shows "Not allowed" with the usage text. This is safe, but the two repos are coupled by version. | Commit the harness change first. Optionally probe `--inspect` support in `available()`. |

## Checked and OK

- Commands: `execFile` with an argument array, no shell (`harness-project.ts:88-99`). `python3 -I`. Timeouts 30 s for quick commands and 10 min for register. `maxBuffer` 8 MB. Git identity comes from `-c` flags, so the global config is not changed.
- Paths: typed path must be absolute. Symlinks, `$HOME`, `/`, protected dirs, "inside a repository" and `--repos` escape (`realpath` + `inside`) are checked by `add_project.py resolve()` for existing folders (except F-05).
- Owner gate: `checkHarnessProjectAccess` → capability (400), then `requireOwner` (403), same as `project-memory-v1`. Capability is advertised only when `available()` (tool, leads file, `kch`, owner socket is a socket; 5 s cache). It is in `TEAM_PROTOCOL_V9_ONLY_CAPABILITIES` and out of bootstrap/legacy lists. The client gates on `role === "owner"` plus the capability (desktop and web).
- Local IPC: `handleTrusted` through `scopedHandler`/`handler`. The folder picker is local only. Joined server and web have no Browse button (`canBrowse` local only; web `false`) — AC-010 OK.
- AC-001/AC-002: the switch shows only when `offered()` and all 4 lead ids are in the agent list. The plain form, Create rule and error alert do not change (the `ErrorReference` shows only in plain mode). AC-003: leads in role order, Product = lead, members locked. AC-004/AC-007: argv and kickoff texts tested. AC-006 (as now coded): problem → danger chip, Create disabled. AC-008: resume opens the channel and calls nothing.
- Data: no OpenBot DB migration. No existing channel is changed: the flow opens a channel that already exists instead of saving over it, and it creates only with the minted UUID or the id the harness bound. Logs hold mode, channel and member id only. Error detail is stderr/stdout cut to 400 chars (paths; no secrets seen). Owner-only.
- i18n: new UI strings are keys in `en/channel.ts`, `en/dialog.ts`, `en/error/team.ts`. Agent prompts in Vietnamese are host-built by design (`harness-project-text.ts`).

## `src/backend/claude-client.ts`, `provider-diagnostics.ts` (+test)

**Not related** to `harness-project-v1`. They classify Claude plan-limit messages ("hit your Fable limit · resets …", "…manage usage credits…"), so the turn is held until reset and does not fail as "balance spent". Logic is sound and tested (7 positive, 3 negative). Small risk: the wider `hit your <1-3 words> limit` also matches non-reset texts such as "hit your spending limit" (no balance word), so the turn is held and not failed. Commit these separately (`fix:`) and add 1–2 negative cases (spend/context limit).

## Closure conditions (to reach PASS)

1. Fix F-01, F-02, F-03, with tests.
2. Update the spec for F-04 (and F-08) and record the decision.
3. Fix F-05 and F-07. Decide F-06 (owner).
4. Biome clean (F-09). Full `bun run build` exit 0.

**Status:** DONE_WITH_CONCERNS · Gate: NEEDS_REVISION
