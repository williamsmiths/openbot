# REV-FP-001 — Finder-style host folder picker

Reviewer: separate code-reviewer agent. Scope: HostFolderPicker.tsx, HostFolderGlyph.tsx, host-folder-path.ts,
styles/agent-folders.css, i18n key `agentSettings.folders.browse.path`, story HostFolderPicker.stories.tsx.
Owner asks: Finder icon view, filled Material folder icons, picker fills the window.

| ID | Sev | Finding | Fix | State |
|---|---|---|---|---|
| 1 | Blocking | Hex colours, then a colour word in a comment, fail `check:ui` | tokens `--openbot-file-blue` + `color-mix` with `--openbot-bg-frame`; comment reworded | Closed |
| 2 | Blocking | Click only selects; screen reader / touch cannot open | click on selected tile opens; dblclick removed; Enter kept | Closed |
| 3 | Medium | Stale selection after click while loading | clear on success; ignore clicks while loading | Closed |
| 4 | Medium | UNC paths lose `\\` in steps | UNC root step `\\server\share\` | Closed |
| 5 | Low | POSIX name with `\` split | split on `/` only for POSIX | Closed |
| 6 | Low | Focus lost after Enter | first tile focused after keyboard open | Closed |
| N1 | Low | focus flag kept after failed / mouse open | flag set per open, reset on error | Closed |
| N2 | Low | `oklch(from)` needs Safari 18 | `color-mix` (Safari 16.2+) | Closed |
| 7 | Low | Disabled Up label names current folder | — | Accepted |

Gate: PASS. Evidence (author): `typecheck:renderer` 0, biome clean, Storybook Chromium 1200 px + 390 px screenshots
in `plans/261119-1107-finder-folder-picker/app-*.png`; second click opens, Enter opens.
Open risks: double tap not checked on a real phone; `check:ui` runs in the pre-commit hook (not run by hand).
