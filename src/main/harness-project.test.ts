import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCauseEffect } from "../backend/effect-boundary";
import { type HarnessProjectPaths, HarnessProjectService, type RunCommand } from "./harness-project";
import { harnessKickoff, harnessProjectSlug } from "./harness-project-text";

let root: string;
let paths: HarnessProjectPaths;
let socket: Server;
/** One entry of `add_project.py --status`, as the harness writes it. */
interface StatusEntry {
  id?: string;
  repo?: string;
  repos?: string[];
  mode?: string;
  name?: string;
  channel?: string;
}
let status: Record<string, StatusEntry>;
let scriptCalls: string[][];

const realRun: RunCommand = (file, args, options) =>
  Promise.resolve({
    stdout: execFileSync(file, [...args], { cwd: options.cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }),
    stderr: "",
  });

/** The real harness tool: its `--inspect` is read-only, so the folder rules under test are its own. */
// Tests run with a hermetic HOME, so the checkout is found next to this repository.
const REAL_ADD_PROJECT =
  process.env.KC_HARNESS_ADD_PROJECT ??
  join(process.cwd(), "..", "kongcowork-harness", "deploy", "team", "add_project.py");
const haveTool = existsSync(REAL_ADD_PROJECT);

/**
 * Real git and the real `--inspect`; `--status` and a registration are faked, as registering would
 * create a real harness project.
 */
const run: RunCommand = async (file, args, options) => {
  if (file !== "python3") return realRun(file, args, options);
  scriptCalls.push([...args]);
  if (args[2] === "--status") return { stdout: JSON.stringify(status), stderr: "" };
  if (args[2] === "--inspect") {
    try {
      return realRun("python3", ["-I", REAL_ADD_PROJECT, ...args.slice(2)], options);
    } catch (error) {
      const stderr = error instanceof Error && "stderr" in error ? String(error.stderr ?? "") : "";
      throw Object.assign(new Error("exit 1"), { stderr });
    }
  }
  const [, , slug, , repo] = args;
  const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const repos = option("--repos")
    ?.split(",")
    .map((name) => join(repo ?? "", name)) ?? [repo];
  return {
    stdout: `${JSON.stringify({ project: slug, id: "p1", created: !status[slug ?? ""], channel: option("--channel"), repo, repos, check: "auto", mode: option("--mode") })}\n`,
    stderr: "",
  };
};

function gitRepo(folder: string, dirty = false): string {
  mkdirSync(folder, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: folder });
  writeFileSync(join(folder, "README.md"), "# x\n");
  execFileSync("git", ["add", "README.md"], { cwd: folder });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "init"], { cwd: folder });
  if (dirty) writeFileSync(join(folder, "change.txt"), "x");
  return folder;
}

const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const C3 = "33333333-3333-4333-8333-333333333333";

const service = () => new HarnessProjectService(paths, run);
const inspect = (input: Parameters<HarnessProjectService["inspect"]>[0]) => Effect.runPromise(service().inspect(input));

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "harness-project-"));
  const team = join(root, "harness", "deploy", "team");
  mkdirSync(team, { recursive: true });
  writeFileSync(join(team, "add_project.py"), "");
  writeFileSync(
    join(team, "leads.local.json"),
    JSON.stringify({
      product: { agent: "a-product", principal: "p" },
      design: { agent: "a-design", principal: "p" },
      engineering: { agent: "a-eng", principal: "p" },
      quality: { agent: "a-qa", principal: "p" },
    }),
  );
  writeFileSync(join(root, "kch"), "");
  paths = {
    home: join(root, "home"),
    addProject: join(team, "add_project.py"),
    kch: join(root, "kch"),
    ownerSocket: join(root, "owner.sock"),
    workRoot: join(root, "work"),
  };
  mkdirSync(paths.home);
  socket = createServer();
  await new Promise<void>((resolve) => socket.listen(paths.ownerSocket, resolve));
  status = {};
  scriptCalls = [];
});

afterEach(async () => {
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  rmSync(root, { recursive: true, force: true });
});

describe("harness project slug and texts", () => {
  it("makes an ASCII slug from a Vietnamese name", () => {
    expect(harnessProjectSlug("Đặt lịch Phòng khám 2")).toBe("dat-lich-phong-kham-2");
    expect(harnessProjectSlug("  !!  ")).toBe("");
  });

  it("asks for read-only onboarding on an existing project and discovery on a new one (AC-004, AC-007)", () => {
    expect(harnessKickoff("existing", "Clinic", "/r")).toContain("Chỉ đọc, không sửa code");
    expect(harnessKickoff("new", "Clinic", "/r")).toContain("v5-product-discovery");
  });
});

describe("HarnessProjectService", () => {
  it("is available only with the tool, leads, kch and the socket (AC-002)", async () => {
    expect(service().available()).toBe(true);
    const state = await Effect.runPromise(service().state());
    expect(state.leads).toEqual({ product: "a-product", design: "a-design", engineering: "a-eng", quality: "a-qa" });
    rmSync(paths.kch);
    expect(new HarnessProjectService(paths, run).available()).toBe(false);
    expect((await Effect.runPromise(new HarnessProjectService(paths, run).state())).available).toBe(false);
  });

  it.skipIf(!haveTool)(
    "uses one repository where it is, with its work in progress untouched (AC-004, AC-005)",
    async () => {
      const repo = gitRepo(join(root, "outside", "shop"), true);
      const result = await inspect({ name: "Shop", mode: "existing", path: repo });
      expect(result).toMatchObject({ slug: "shop", folder: repo, action: "use", multi: false, problem: null });
      expect(result.repos).toEqual([{ name: "shop", path: repo, uncommitted: 1 }]);
      const registration = await Effect.runPromise(
        service().register({ name: "Shop", mode: "existing", path: repo, channelId: C1 }),
      );
      expect(registration).toMatchObject({ repo, channelId: C1, created: true });
      expect(scriptCalls.at(-1)).toEqual([
        "-I",
        paths.addProject,
        "shop",
        "Shop",
        repo,
        "auto",
        "--channel",
        C1,
        "--mode",
        "existing",
      ]);
      // Nothing was committed, stashed or reset.
      expect(execFileSync("git", ["-C", repo, "status", "--porcelain"], { encoding: "utf8" })).toBe("?? change.txt\n");
      expect(execFileSync("git", ["-C", repo, "rev-list", "--count", "HEAD"], { encoding: "utf8" })).toBe("1\n");
    },
  );

  it.skipIf(!haveTool)(
    "lists the repositories of a project folder and registers the chosen ones (AC-011)",
    async () => {
      const folder = join(root, "product");
      gitRepo(join(folder, "api"), true);
      gitRepo(join(folder, "web"));
      mkdirSync(join(folder, "notes"));
      const result = await inspect({ name: "Product", mode: "existing", path: folder });
      expect(result).toMatchObject({ folder, multi: true, problem: null });
      expect(result.repos.map((repo) => [repo.name, repo.uncommitted])).toEqual([
        ["api", 1],
        ["web", 0],
      ]);
      const registration = await Effect.runPromise(
        service().register({ name: "Product", mode: "existing", path: folder, repos: ["web"], channelId: C3 }),
      );
      expect(scriptCalls.at(-1)).toContain("--repos");
      const last = scriptCalls.at(-1) ?? [];
      expect(last[last.indexOf("--repos") + 1]).toBe("web");
      expect(registration.repos).toEqual([join(folder, "web")]);
      expect(registration.instructions).toContain(`Thư mục dự án: ${folder}`);
      // All kept: the tool's own default, no list.
      await Effect.runPromise(
        service().register({
          name: "Product",
          mode: "existing",
          path: folder,
          repos: ["api", "web"],
          channelId: C3,
        }),
      );
      expect(scriptCalls.at(-1)).not.toContain("--repos");
    },
  );

  it.skipIf(!haveTool)("shows the tool's reason for a folder it refuses and does not register (AC-006)", async () => {
    const plain = join(root, "plain");
    mkdirSync(plain);
    writeFileSync(join(plain, "a.txt"), "x");
    const repo = gitRepo(join(root, "inner"));
    mkdirSync(join(repo, "src"));
    const refused = await inspect({ name: "A", mode: "existing", path: plain });
    expect(refused).toMatchObject({ problem: "refused" });
    expect(refused.detail).toContain("holds none");
    expect((await inspect({ name: "A", mode: "existing", path: join(repo, "src") })).detail).toContain(
      "inside the git repository",
    );
    expect((await inspect({ name: "A", mode: "existing", path: homedir() })).detail).toContain("whole home");
    expect((await inspect({ name: "A", mode: "existing", path: join(root, "missing") })).problem).toBe("not-found");
    expect((await inspect({ name: "A", mode: "existing" })).problem).toBe("no-path");
    expect((await inspect({ name: "A", mode: "existing", path: "relative/x" })).problem).toBe("not-found");
    expect((await inspect({ name: "!!", mode: "existing", path: plain })).problem).toBe("bad-name");
    await expect(
      runCauseEffect(service().register({ name: "A", mode: "existing", path: plain, channelId: "c" })),
    ).rejects.toThrow("holds none");
    expect(scriptCalls.some((args) => args[2] === "a")).toBe(false);
  });

  it("creates a new product repository with one commit (AC-007)", async () => {
    expect(await inspect({ name: "Clinic Queue", mode: "new" })).toMatchObject({
      action: "create",
      folder: join(paths.workRoot, "clinic-queue"),
      problem: null,
    });
    const registration = await Effect.runPromise(
      service().register({ name: "Clinic Queue", mode: "new", channelId: C2 }),
    );
    expect(registration.kickoff).toContain("Dự án mới: Clinic Queue");
    expect(registration.channelName).toBe("Clinic Queue · V5");
    expect(registration.instructions).toContain(join(paths.workRoot, "clinic-queue"));
    expect(scriptCalls.at(-1)).toContain("new");
    expect(
      execFileSync("git", ["-C", join(paths.workRoot, "clinic-queue"), "log", "--format=%s"], { encoding: "utf8" }),
    ).toBe("chore: start Clinic Queue\n");
  });

  it("resumes a registered project on its bound channel without preparing a folder (AC-008, AC-009)", async () => {
    status = { shop: { id: "p1", repo: "/srv/shop", mode: "existing", name: "Shop", channel: "c-old" } };
    expect(await inspect({ name: "Shop", mode: "existing", path: "/nowhere" })).toMatchObject({
      folder: "/srv/shop",
      problem: null,
      registered: { channelId: "c-old" },
    });
    const registration = await Effect.runPromise(
      service().register({ name: "Shop", mode: "existing", path: "/nowhere", channelId: "c-new" }),
    );
    expect(registration).toMatchObject({ channelId: "c-old", created: false, repo: "/srv/shop" });
  });

  it("keeps the repositories of a registered project on a retry (REV-CP-001 F-01)", async () => {
    const folder = join(root, "product");
    status = {
      product: { id: "p1", repo: folder, repos: [join(folder, "web")], mode: "existing", name: "Product" },
    };
    await Effect.runPromise(service().register({ name: "Product", mode: "existing", path: folder, channelId: C1 }));
    const last = scriptCalls.at(-1) ?? [];
    expect(last[last.indexOf("--repos") + 1]).toBe("web");
    expect(last[last.indexOf("--channel") + 1]).toBe(C1);
  });

  it("refuses a registered project with no folder instead of using the app's folder (F-03)", async () => {
    status = { "team-camera": { id: "p1" } };
    const result = await inspect({ name: "team camera", mode: "existing" });
    expect(result).toMatchObject({ problem: "refused", folder: "" });
    await expect(
      runCauseEffect(service().register({ name: "team camera", mode: "existing", channelId: C1 })),
    ).rejects.toBeInstanceOf(Error);
    expect(scriptCalls.filter((call) => call[2] !== "--status")).toEqual([]);
  });

  it("applies the folder rules before it creates a new folder (F-05)", async () => {
    const blocked = join(paths.home, ".config", "new-thing");
    const result = await inspect({ name: "New thing", mode: "new", path: blocked });
    expect(result.problem).toBe("refused");
    expect(result.detail).toContain(".config");
    expect(existsSync(blocked)).toBe(false);
  });

  it("refuses a name that reads as an option and a channel id that is not a UUID (F-07)", async () => {
    expect((await inspect({ name: "--channel", mode: "new" })).problem).toBe("bad-name");
    await expect(
      runCauseEffect(service().register({ name: "Fresh", mode: "new", channelId: "--mode" })),
    ).rejects.toBeInstanceOf(Error);
    expect(existsSync(join(paths.workRoot, "fresh"))).toBe(false);
  });
});
