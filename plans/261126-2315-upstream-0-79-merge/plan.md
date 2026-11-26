# Merge upstream OpenBot 0.79.0 into the kongCowork fork

Status: PROPOSED (not started). Owner decision is necessary before Phase 1.

## Facts (measured 2026-11-26, read-only)

- Upstream: `nightly-labs/openbot` `main` at `b44343224` (0.79.0). Fork base: `87555705b` (0.70.0, 2026-11-14).
- Fork `main`: 1999 commits behind, 36 ahead. 9 local commits are not pushed to `origin`.
- Working tree: 18 changed files and 12 untracked paths. 13 of them are also changed upstream.
- Dry-run merge (`git merge-tree`): 798 conflict files.
  - 681 are `packages/i18n/src/messages/**`. Cause: `scripts/fork/rename-product-text.py` changed
    each catalog. Upstream also deleted `diagram.ts` in each language (15 files).
  - 117 are code and configuration: [conflict-files-non-i18n.txt](reports/conflict-files-non-i18n.txt).
    `src/renderer` 31, `apps/mobile` 23, `src/main` 16, `packages/ui` 15, `packages/contracts` 10,
    `src/backend` 6, others 16.
- The fork has no database migration. Upstream changed 118 migration and schema files.
- The fork added four optional Team API capabilities: `harness-project-v1`, `project-memory-v1`,
  `kong-github-v1`, `machine-resources-v2`. Upstream rewrote
  `packages/contracts/src/team-protocol/current.ts` (1353 lines changed).
- The fork deleted the Help menu (`HelpMenu.tsx`, `RailHelpMenu.tsx`); upstream changed the two files.

## Method

One `git merge` of the upstream commit on `main` (the owner's rule: no new branch). A merge keeps
the 36 fork commits as they are; a rebase would replay each of them against 1999 commits.

## Phases

| # | Phase | Result | Status |
|---|---|---|---|
| 0 | Prepare | Clean tree, backups, upstream remote | pending |
| 1 | Merge and resolve | No conflict marker; product rename applied again | pending |
| 2 | Fork features on the new code | Four capabilities and fork UI work | pending |
| 3 | Checks | Focused typecheck, tests, lint pass | pending |
| 4 | Independent review | REV report with gate decision | pending |
| 5 | Builds and install | Server, account API, Mac app, iPhone app | pending |

### Phase 0 - Prepare

1. Commit or stash the working-tree changes (owner decides which). The merge must start clean.
2. Push the 9 local commits to `origin`, so the fork state before the merge has a remote copy.
3. Add the remote `upstream` (`https://github.com/nightly-labs/openbot.git`) and fetch it.
4. Stop OpenBot, then copy each `openbot.db` (this computer: `~/.config/OpenBot`; server:
   `~/.config/openbot-server`). Upstream migrations are irreversible and OpenBot makes no backup.
5. Record the tag `pre-upstream-0.79` on the current `main` commit (a tag, not a branch).

### Phase 1 - Merge and resolve

1. `git merge upstream/main`.
2. i18n catalogs: take the upstream version of each file under `packages/i18n/src/messages/`, then add
   the fork's own keys again (`agentSettings.ts`, `channel.ts`, and the keys of the fork features),
   then run `scripts/fork/rename-product-text.py`. Update `untranslated.json`.
3. `bun.lock`: take upstream, then `bun install`.
4. Resolve the 117 code files by area, in this order: `packages/contracts`, `src/backend`,
   `src/main`, `src/preload`, `packages/ui`, `src/renderer`, `apps/auth-api`, `apps/mobile`, others.
5. Help menu: keep the fork decision (no Help menu). Upstream 0.79 can hide Help from the left rail;
   use that mechanism if it gives the same result with less fork code.

### Phase 2 - Fork features on the new code

- Register the four fork capabilities in the rewritten `current.ts` and `optional-routes.ts`. Do not
  change a released upstream adapter.
- Check each fork feature against the upstream feature that overlaps it:
  theme and Appearance page (upstream Motion section, video backdrop), usage HUD and plan limits
  (upstream pace mark, credits rail item), sidebar (upstream tabs and filter), channel start and
  folder picker, fixed sign-in code in `apps/auth-api`, iOS 15 build in `apps/mobile`.
- Where upstream now has the same function, remove the fork code and use upstream.

### Phase 3 - Checks (focused, one at a time; broad checks stay with CI)

`bun install --frozen-lockfile`, `bun run typecheck:node`, `bun run typecheck:renderer`, the
`typecheck` script of each changed package, `bun run test:changed`, the schema parity test,
`scripts/team-api-routes-e2e.ts`, Biome on changed files.

### Phase 5 - Builds and install

Server (`dist/linux-unpacked`, also the `openbot_exe` that `kc-harness` attests), account API build,
Mac app, iPhone iOS 15 app. A joined client needs the server on the new version for the new features.

## Risks

| Risk | Mitigation |
|---|---|
| Database upgrade cannot go back | Phase 0 step 4; do not start the new build before the copy exists |
| A fork capability breaks on the new protocol code | Phase 2; Team API route E2E |
| iOS 15 build fails on upstream mobile changes (23 conflicts) | Do mobile last; the old app keeps working with optional capabilities |
| `kc-harness` hooks reject the new `openbot` executable | Run `kch enroll` again after the server build |
| Upstream credits, Stripe and analytics features call the upstream account service | Decide per feature: keep off on the self-hosted stack, as the fork did before |

## Done when

- `git status` shows no conflict and `git grep -n '^<<<<<<<'` finds nothing.
- The Phase 3 commands exit 0.
- The server starts on a copy of the real `openbot.db` and the agents, chats and channels are there.
- The four fork capabilities work from the desktop on the joined server `kong-lab`.
- REV report gate is PASS or PASS_WITH_CONDITIONS with the conditions closed.

## Open questions

1. Working-tree changes: commit them before the merge, or stash them?
2. Credits, invite and Chrome extension features: keep visible, or hide in the fork?
3. Merge to 0.79.0 (release tag) or to the newest upstream `main`?
