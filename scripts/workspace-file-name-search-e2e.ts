// Checks that a link with a file name only opens the one file with that name in the agent's workspace
// tree when the caller asks for it (`findFileByName`, the `name=1` query parameter of the Team API
// workspace file route); the route itself is checked in `scripts/team-api-routes-e2e.ts`. It also checks
// that a V5 Lead's link relative to its V5 project folder opens there (`projectRoots`), and only for a
// caller that gets those folders. It uses a real folder on disk, not a mock.
// Run: `bun scripts/workspace-file-name-search-e2e.ts`.
// Writes .openbot-build/workspace-file-name-search-e2e/report.json.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Effect, Result } from "effect";
import { resolveWorkspaceFile, WorkspacePathRefused } from "../src/backend/workspace-paths";

const OUT = resolve(import.meta.dirname, "../.openbot-build/workspace-file-name-search-e2e");
const root = mkdtempSync(join(tmpdir(), "workspace-file-name-search-"));
const outside = mkdtempSync(join(tmpdir(), "workspace-file-name-search-outside-"));
const project = mkdtempSync(join(tmpdir(), "workspace-file-name-search-project-"));
const otherProject = mkdtempSync(join(tmpdir(), "workspace-file-name-search-project-other-"));
const agent = { id: "agent-e2e", workspacePath: root };

/** The opened path, or the reason that the path was refused. */
async function open(
  path: string,
  options: { exactPath?: boolean; findFileByName?: boolean; projectRoots?: Effect.Effect<readonly string[]> } = {},
): Promise<string> {
  const search = { findFileByName: true, ...options };
  const result = await Effect.runPromise(Effect.result(resolveWorkspaceFile(agent, path, search)));
  if (Result.isSuccess(result)) return result.success.path;
  const cause = result.failure.cause;
  return cause instanceof WorkspacePathRefused ? `refused:${cause.reason}` : `error:${String(cause)}`;
}

const checks: { name: string; passed: boolean; actual: string }[] = [];
function check(name: string, actual: string, expected: string) {
  checks.push({ name, passed: actual === expected, actual });
}

try {
  const real = realpathSync(root);
  mkdirSync(join(root, "config", "ui"), { recursive: true });
  mkdirSync(join(root, "a"), { recursive: true });
  mkdirSync(join(root, "b"), { recursive: true });
  mkdirSync(join(root, ".git"), { recursive: true });
  mkdirSync(join(root, "node_modules", "pkg"), { recursive: true });
  writeFileSync(join(root, "config", "ui", "layout.json"), "{}\n");
  writeFileSync(join(root, "a", "notes.md"), "a\n");
  writeFileSync(join(root, "b", "notes.md"), "b\n");
  writeFileSync(join(root, ".git", "hidden.txt"), "hidden\n");
  writeFileSync(join(root, "node_modules", "pkg", "package-only.json"), "{}\n");
  writeFileSync(join(root, "top.md"), "top\n");
  mkdirSync(join(root, "plan"), { recursive: true });
  mkdirSync(join(root, "build"), { recursive: true });
  writeFileSync(join(root, "build", "output-only.json"), "{}\n");
  // macOS writes names in NFD; a link writes them in NFC.
  mkdirSync(join(root, "notes"), { recursive: true });
  writeFileSync(join(root, "notes", "cafe\u0301.md"), "cafe\n");
  // A link in the workspace to a file outside it is not followed.
  writeFileSync(join(outside, "secret.txt"), "secret\n");
  symlinkSync(join(outside, "secret.txt"), join(root, "plan", "secret.txt"));

  check(
    "a name only opens the one file in a subfolder",
    await open("layout.json"),
    join(real, "config/ui/layout.json"),
  );
  check(
    "a line reference after the name still opens it",
    await open("layout.json:12"),
    join(real, "config/ui/layout.json"),
  );
  check("two files with the same name open neither", await open("notes.md"), "refused:missing");
  check("a file in a hidden folder is not found", await open("hidden.txt"), "refused:missing");
  check("a file in a package folder is not found", await open("package-only.json"), "refused:missing");
  check("a path with a folder is not searched", await open("other/layout.json"), "refused:missing");
  check("an exact path is not searched", await open("layout.json", { exactPath: true }), "refused:missing");
  check(
    "a caller that does not ask for the search keeps the released behavior",
    await open("layout.json", { findFileByName: false }),
    "refused:missing",
  );
  check("a file at the root still opens directly", await open("top.md"), join(real, "top.md"));
  check("a folder name does not match a file", await open("plan"), "refused:not-file");
  check("a name that no file has stays missing", await open("absent.json"), "refused:missing");
  check("a file in a build folder is not found", await open("output-only.json"), "refused:missing");
  check("an NFC name opens an NFD file name", await open("caf\u00e9.md"), join(real, "notes", "cafe\u0301.md"));
  check("a link to a file outside the workspace is not followed", await open("secret.txt"), "refused:missing");

  // A V5 Lead works in the project repository and names its files relative to it.
  mkdirSync(join(project, "analysis", "contracts"), { recursive: true });
  writeFileSync(join(project, "analysis", "contracts", "api.yaml"), "openapi: 3.1.0\n");
  writeFileSync(join(project, "both.md"), "project\n");
  writeFileSync(join(otherProject, "both.md"), "other\n");
  let projectReads = 0;
  const projectRoots = Effect.sync((): readonly string[] => {
    projectReads += 1;
    return [project, otherProject];
  });
  check(
    "a path relative to a V5 project folder opens there",
    await open("analysis/contracts/api.yaml", { projectRoots }),
    join(realpathSync(project), "analysis/contracts/api.yaml"),
  );
  check(
    "a caller without the project folders does not open it",
    await open("analysis/contracts/api.yaml"),
    "refused:missing",
  );
  check("a path in two project folders opens neither", await open("both.md", { projectRoots }), "refused:missing");
  projectReads = 0;
  await open("top.md", { projectRoots });
  check("a file in the workspace does not read the project folders", String(projectReads), "0");

  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify({ checks }, null, 2)}\n`);
  for (const entry of checks)
    process.stdout.write(`${entry.passed ? "PASS" : "FAIL"} ${entry.name} (${entry.actual})\n`);
  assert.ok(
    checks.every((entry) => entry.passed),
    "A workspace file name check failed.",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
  rmSync(project, { recursive: true, force: true });
  rmSync(otherProject, { recursive: true, force: true });
}
