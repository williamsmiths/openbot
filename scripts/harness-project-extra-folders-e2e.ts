// Drives the host side of `harness-project-v1` with repositories in several places (`extraPaths`).
// The real `HarnessProjectService` runs the real harness tool `add_project.py --inspect` (a copy in a
// temporary checkout) on real git repositories. Each request goes through the wire codecs as a joined
// server receives it, and each answer through the client decoder. Registering would create a real
// harness project, so that one call is recorded instead of run. Not covered: the HTTP server itself.
// Writes .openbot-build/harness-project-extra-folders-e2e/report.json.
// Run: `bun scripts/harness-project-extra-folders-e2e.ts` (needs ../kongcowork-harness, or
// KC_HARNESS_ADD_PROJECT).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  decodeHarnessProjectInspection,
  decodeHarnessProjectRegistration,
  decodeHarnessProjectState,
  type HarnessProjectInput,
  harnessProjectInputBody,
  harnessProjectRegisterBody,
  parseHarnessProjectInput,
  parseHarnessProjectRegisterInput,
} from "@openbot/contracts/team-protocol/harness-project-v1";
import { Effect } from "effect";
import { HarnessProjectService, type RunCommand } from "../src/main/harness-project";

const TOOL =
  process.env.KC_HARNESS_ADD_PROJECT ??
  join(process.cwd(), "..", "kongcowork-harness", "deploy", "team", "add_project.py");
if (!existsSync(TOOL)) throw new Error(`The harness tool is missing: ${TOOL}`);

const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-extra-")));
const team = join(root, "harness", "deploy", "team");
mkdirSync(team, { recursive: true });
copyFileSync(TOOL, join(team, "add_project.py"));
const leads = { product: "a-product", design: "a-design", engineering: "a-eng", quality: "a-qa" };
writeFileSync(
  join(team, "leads.local.json"),
  JSON.stringify(Object.fromEntries(Object.entries(leads).map(([role, agent]) => [role, { agent, principal: "p" }]))),
);
writeFileSync(join(root, "kch"), "");
const paths = {
  home: join(root, "home"),
  addProject: join(team, "add_project.py"),
  kch: join(root, "kch"),
  ownerSocket: join(root, "owner.sock"),
  workRoot: join(root, "work"),
};
mkdirSync(paths.home);
const socket = createServer();
await new Promise<void>((resolve) => socket.listen(paths.ownerSocket, resolve));

function gitRepo(folder: string, dirty = false): string {
  mkdirSync(folder, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: folder });
  if (dirty) writeFileSync(join(folder, "change.txt"), "x");
  return folder;
}
const be = gitRepo(join(root, "a", "be"));
const fe = gitRepo(join(root, "b", "fe"), true);
const libs = join(root, "c");
const libX = gitRepo(join(libs, "x"));
const libY = gitRepo(join(libs, "y"));
const mono = join(root, "mono");
gitRepo(join(mono, "api"));
gitRepo(join(mono, "web"));

/** The tool's own `--inspect` runs; `--status` reads nothing registered; a registration is recorded. */
const registrations: string[][] = [];
/** What `--status` reads: the registered projects. */
interface StatusEntry {
  id: string;
  repo: string;
  repos: string[];
  mode: string;
  name: string;
}
let status: Record<string, StatusEntry> = {};
const run: RunCommand = async (file, args, options) => {
  if (args[2] === "--status") return { stdout: JSON.stringify(status), stderr: "" };
  if (args[2] !== "--inspect") {
    registrations.push([...args]);
    const extras = args.flatMap((arg, index) => (arg === "--extra" ? [args[index + 1] ?? ""] : []));
    return {
      stdout: `${JSON.stringify({ project: args[2], id: "p1", created: true, channel: "c", repo: args[4], repos: [args[4], ...extras], check: "auto", mode: "existing" })}\n`,
      stderr: "",
    };
  }
  try {
    return { stdout: execFileSync(file, [...args], { cwd: options.cwd, encoding: "utf8", stdio: "pipe" }), stderr: "" };
  } catch (error) {
    const stderr = error instanceof Error && "stderr" in error ? String(error.stderr ?? "") : "";
    throw Object.assign(new Error("exit 1"), { stderr });
  }
};
const service = new HarnessProjectService(paths, run);
/** One request and its answer as JSON on the wire, decoded by the client. */
const wire = (value: unknown) => JSON.parse(JSON.stringify(value));
const inspect = async (input: HarnessProjectInput) =>
  decodeHarnessProjectInspection(
    wire(await Effect.runPromise(service.inspect(parseHarnessProjectInput(wire(harnessProjectInputBody(input)))))),
  );

const checks: Array<{ name: string; ok: boolean; detail: unknown }> = [];
async function check(name: string, body: () => Promise<unknown>) {
  try {
    checks.push({ name, ok: true, detail: await body() });
  } catch (error) {
    checks.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) });
  }
}

await check("the host says it takes extra folders", async () => {
  const state = decodeHarnessProjectState(wire(await Effect.runPromise(service.state())));
  assert.equal(state.extraFolders, true);
  return state.extraFolders;
});

await check("one repository plus a repository and a folder of several elsewhere", async () => {
  const result = await inspect({ name: "Shop", mode: "existing", path: be, extraPaths: [fe, libs] });
  assert.equal(result.problem, null);
  assert.equal(result.multi, false);
  assert.deepEqual(
    result.repos.map((repo) => [repo.path, repo.extra === true]),
    [
      [be, false],
      [fe, true],
      [libX, true],
      [libY, true],
    ],
  );
  assert.equal(result.repos.find((repo) => repo.path === fe)?.uncommitted, 1);
  return result.repos;
});

await check("a missing extra place is refused with the tool's reason", async () => {
  const result = await inspect({ name: "Shop", mode: "existing", path: be, extraPaths: [join(root, "nope")] });
  assert.equal(result.problem, "refused");
  assert.match(result.detail, /is not a directory/);
  return result.detail;
});

await check("an extra place inside the project folder is refused", async () => {
  const result = await inspect({
    name: "Mono",
    mode: "existing",
    path: mono,
    extraPaths: [join(mono, "api", "..", "api")],
  });
  // The same repository twice is one root; a new one inside the folder overlaps it.
  assert.equal(result.problem, null);
  gitRepo(join(mono, "tools", "gen"));
  const inner = await inspect({ name: "Mono", mode: "existing", path: mono, extraPaths: [join(mono, "tools")] });
  assert.equal(inner.problem, "refused");
  assert.match(inner.detail, /overlaps/);
  return inner.detail;
});

await check("a relative extra place is not found", async () => {
  const result = await inspect({ name: "Shop", mode: "existing", path: be, extraPaths: ["b/fe"] });
  assert.equal(result.problem, "not-found");
  return result.problem;
});

await check("register passes each kept repository of another place as --extra", async () => {
  const input = {
    name: "Shop",
    mode: "existing",
    path: be,
    channelId: "11111111-1111-4111-8111-111111111111",
    extraPaths: [fe, libX],
  };
  const parsed = parseHarnessProjectRegisterInput(wire(harnessProjectRegisterBody(input)));
  const answer = decodeHarnessProjectRegistration(wire(await Effect.runPromise(service.register(parsed))));
  const args = registrations.at(-1) ?? [];
  const extras = args.flatMap((arg, index) => (arg === "--extra" ? [args[index + 1]] : []));
  assert.deepEqual(extras, [fe, libX]);
  assert.ok(!args.includes("--repos"));
  assert.deepEqual(answer.repos, [be, fe, libX]);
  return args.slice(2);
});

await check("register of a folder of several keeps the chosen names and the extras apart", async () => {
  const input = {
    name: "Mono2",
    mode: "existing",
    path: mono,
    channelId: "22222222-2222-4222-8222-222222222222",
    repos: ["web"],
    extraPaths: [fe],
  };
  await Effect.runPromise(service.register(parseHarnessProjectRegisterInput(wire(harnessProjectRegisterBody(input)))));
  const args = registrations.at(-1) ?? [];
  assert.equal(args[args.indexOf("--repos") + 1], "web");
  assert.equal(args[args.indexOf("--extra") + 1], fe);
  return args.slice(2);
});

await check("a resume keeps the places outside the folder as --extra", async () => {
  status = {
    resumed: { id: "p9", repo: mono, repos: [join(mono, "web"), fe, libY], mode: "existing", name: "Resumed" },
  };
  const input = { name: "Resumed", mode: "existing", path: "", channelId: "33333333-3333-4333-8333-333333333333" };
  await Effect.runPromise(service.register(parseHarnessProjectRegisterInput(wire(harnessProjectRegisterBody(input)))));
  const args = registrations.at(-1) ?? [];
  const extras = args.flatMap((arg, index) => (arg === "--extra" ? [args[index + 1]] : []));
  assert.equal(args[args.indexOf("--repos") + 1], "web");
  assert.deepEqual(extras, [fe, libY]);
  return args.slice(2);
});

await check("an older harness tool without --extra refuses the places", async () => {
  writeFileSync(paths.addProject, "# an older tool\n");
  const older = new HarnessProjectService(paths, run);
  const result = decodeHarnessProjectInspection(
    wire(await Effect.runPromise(older.inspect({ name: "Shop", mode: "existing", path: be, extraPaths: [fe] }))),
  );
  assert.equal(result.problem, "refused");
  assert.match(result.detail, /--extra/);
  const state = decodeHarnessProjectState(wire(await Effect.runPromise(older.state())));
  assert.equal(state.extraFolders, undefined);
  return result.detail;
});

await new Promise<void>((resolve) => socket.close(() => resolve()));
rmSync(root, { recursive: true, force: true });
const out = join(process.cwd(), ".openbot-build", "harness-project-extra-folders-e2e");
mkdirSync(out, { recursive: true });
const failed = checks.filter((item) => !item.ok);
writeFileSync(join(out, "report.json"), `${JSON.stringify({ ok: !failed.length, checks }, null, 2)}\n`);
for (const item of checks)
  process.stdout.write(`${item.ok ? "PASS" : "FAIL"} ${item.name}${item.ok ? "" : `: ${String(item.detail)}`}\n`);
if (failed.length) process.exit(1);
