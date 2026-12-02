// The host side of `harness-project-v1`: a V5 project from the New channel dialog.
//
// It reuses the Owner tool of the kongCowork harness, `deploy/team/add_project.py`, which is
// idempotent: it creates the harness project once, sets limits and the delegate policy, adds the four
// V5 Leads (never new agents), enrolls their workspaces and binds the channel. It also owns the folder
// rules (`--inspect`): the chosen folder is used where it is, inside $HOME or not, as one repository
// or as a folder that holds several; nothing is cloned, committed, stashed or reset. This module only
// creates the repository of a new product, and builds the channel instructions and the first
// message. The channel is made by the ordinary channel commands.
//
// Every command runs with an argument list and no shell. The routes are owner-only: the harness treats
// this host as its Owner, and the commands run on this machine.

import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { lstat, mkdir, readdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { type DynamicRecord, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import {
  HARNESS_LEAD_ROLES,
  HARNESS_PROJECT_TEXT_MAX,
  type HarnessProjectAction,
  type HarnessProjectInput,
  type HarnessProjectInspection,
  type HarnessProjectProblem,
  type HarnessProjectRegisterInput,
  type HarnessProjectRegistration,
  type HarnessProjectRepo,
  type HarnessProjectState,
  type HarnessProjectSummary,
} from "@openbot/contracts/team-protocol/harness-project-v1";
import { sourceText } from "@openbot/i18n/source";
import { Effect, Schema } from "effect";
import { causeHelpers } from "../backend/effect-boundary";
import {
  harnessChannelInstructions,
  harnessChannelName,
  harnessKickoff,
  harnessProjectSlug,
} from "./harness-project-text";
import { HttpError } from "./team-api/http-error";

class HarnessProjectFailure extends Schema.TaggedError<HarnessProjectFailure>()("HarnessProjectFailure", {
  cause: Schema.Defect(),
}) {}

const { io } = causeHelpers(HarnessProjectFailure);

const AVAILABLE_CACHE_MS = 5_000;
const COMMAND_TIMEOUT_MS = 10 * 60_000;
const QUICK_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

export interface CommandResult {
  stdout: string;
  stderr: string;
}

/** Runs one program with an argument list; rejects on a non-zero exit. */
export type RunCommand = (
  file: string,
  args: readonly string[],
  options: { cwd?: string; timeoutMs: number },
) => Promise<CommandResult>;

export interface HarnessProjectPaths {
  home: string;
  /** `deploy/team/add_project.py` of the harness checkout. */
  addProject: string;
  kch: string;
  ownerSocket: string;
  /** Where a new product without a folder gets its repository. */
  workRoot: string;
}

export function defaultHarnessProjectPaths(env: NodeJS.ProcessEnv = process.env): HarnessProjectPaths {
  const home = homedir();
  return {
    home,
    addProject:
      env.KC_HARNESS_ADD_PROJECT || join(home, "Projects", "kongcowork-harness", "deploy", "team", "add_project.py"),
    kch: join(home, ".local", "share", "kc-harness", "bin", "kch"),
    ownerSocket: join(home, ".config", "kc-harness", "run", "owner.sock"),
    workRoot: join("/var", "tmp", "kc-work"),
  };
}

const runFile: RunCommand = (file, args, options) =>
  new Promise((resolve, reject) => {
    execFile(
      file,
      [...args],
      { cwd: options.cwd, timeout: options.timeoutMs, maxBuffer: MAX_OUTPUT_BYTES, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (error) reject(Object.assign(error, { stdout, stderr }));
        else resolve({ stdout, stderr });
      },
    );
  });

const text = (value: unknown): string => (isString(value) ? value : "");
/** A JSON object, or null for anything else (an array, a scalar, a parse error). */
function parseRecord(source: string): DynamicRecord | null {
  try {
    const parsed = JSON.parse(source);
    return isDynamicRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function lastJsonLine(stdout: string): DynamicRecord {
  for (const line of stdout.trim().split("\n").reverse()) {
    const parsed = parseRecord(line);
    if (parsed) return parsed;
  }
  throw new HttpError(502, sourceText("error.team.harnessProjectFailed", { detail: "no result" }));
}

/** The first lines of a failed command, for the owner. Paths only; the harness prints no secret. */
function failureDetail(error: unknown): string {
  const record = isDynamicRecord(error) ? error : {};
  const detail = (text(record.stderr) || text(record.stdout) || (error instanceof Error ? error.message : "")).trim();
  return detail.slice(0, 400) || "unknown";
}

interface Prepared {
  slug: string;
  folder: string;
  action: HarnessProjectAction;
  repos: HarnessProjectRepo[];
  multi: boolean;
  problem: HarnessProjectProblem | null;
  detail: string;
  registered: RegisteredProject | null;
}

const lastPart = (path: string): string => path.split("/").filter(Boolean).at(-1) ?? path;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A registered project with the repositories the harness recorded for it. */
type RegisteredProject = HarnessProjectSummary & { repos: string[] };

/** The folders no project root may contain, as `add_project.py protected_dirs()` names them. */
const PROTECTED = [
  ".config",
  ".local/state/kc-harness",
  ".local/share/kc-harness",
  ".ssh",
  ".gnupg",
  ".docker",
  ".cloudflared",
  ".claude",
  ".claude.json",
  "OpenBot",
];
const inside = (root: string, path: string): boolean =>
  path === root || path.startsWith(`${root.replace(/\/+$/, "")}/`);

export class HarnessProjectService {
  readonly #paths: HarnessProjectPaths;
  readonly #run: RunCommand;
  #cached: { ok: boolean; at: number } | null = null;
  /** Whether the harness tool takes `--extra`; an older checkout ignores unknown options silently. */
  #extra: { ok: boolean; at: number } | null = null;
  /** The last read of the project folders, shared by the links that open at the same time. */
  #folders: { at: number; value: Promise<string[]> } | null = null;
  /** One register per project at a time: a client that times out and retries must not run the tool twice. */
  readonly #registering = new Map<string, Promise<HarnessProjectRegistration>>();

  constructor(paths: HarnessProjectPaths = defaultHarnessProjectPaths(), run: RunCommand = runFile) {
    this.#paths = paths;
    this.#run = run;
  }

  /** True while the harness tool, its leads file, `kch` and the owner socket exist. */
  available(): boolean {
    const now = Date.now();
    if (this.#cached && now - this.#cached.at < AVAILABLE_CACHE_MS) return this.#cached.ok;
    let ok = false;
    try {
      ok =
        existsSync(this.#paths.addProject) &&
        existsSync(this.#leadsFile()) &&
        existsSync(this.#paths.kch) &&
        statSync(this.#paths.ownerSocket).isSocket();
    } catch {
      ok = false;
    }
    this.#cached = { ok, at: now };
    return ok;
  }

  state(): Effect.Effect<HarnessProjectState, HarnessProjectFailure> {
    return io(() => this.#state());
  }

  /**
   * The repository folders of the registered V5 projects when `agentId` is one of the V5 Leads, else
   * none. A Lead works in these folders and names its files relative to them, so its file links open
   * there. A missing harness or a failed status read gives none.
   */
  projectFolders(agentId: string): Effect.Effect<readonly string[]> {
    return io(async () => {
      // Only the tool and the leads file: `--status` reads the saved projects, not the harness daemon.
      if (
        !existsSync(this.#paths.addProject) ||
        !(await this.#leads().then((leads) => Object.values(leads))).includes(agentId)
      )
        return [];
      // One read for many links at once; a project registered later opens after a few seconds.
      const now = Date.now();
      if (!this.#folders || now - this.#folders.at >= AVAILABLE_CACHE_MS) {
        this.#folders = { at: now, value: this.#projectFolders().catch(() => []) };
      }
      return this.#folders.value;
    }).pipe(Effect.orElseSucceed((): readonly string[] => []));
  }

  /** The repositories of all registered projects, without the home folder or a protected folder. */
  async #projectFolders(): Promise<string[]> {
    const { home } = this.#paths;
    const blocked = PROTECTED.map((name) => join(home, name));
    const safe = (root: string) =>
      isAbsolute(root) &&
      root !== home &&
      !blocked.some((protectedPath) => inside(root, protectedPath) || inside(protectedPath, root));
    const projects = await this.#projects();
    return [...new Set(projects.flatMap((project) => [project.repo, ...project.repos]).filter(safe))];
  }

  inspect(input: HarnessProjectInput): Effect.Effect<HarnessProjectInspection, HarnessProjectFailure> {
    return io(async () => {
      const prepared = await this.#prepare(input);
      return {
        slug: prepared.slug,
        folder: prepared.folder,
        action: prepared.action,
        repos: prepared.repos,
        multi: prepared.multi,
        problem: prepared.problem,
        detail: prepared.detail,
        registered: prepared.registered ? { channelId: prepared.registered.channelId } : null,
      };
    });
  }

  register(input: HarnessProjectRegisterInput): Effect.Effect<HarnessProjectRegistration, HarnessProjectFailure> {
    return io(() => {
      const key = harnessProjectSlug(input.name);
      const running = this.#registering.get(key);
      if (running) return running;
      const next = this.#register(input).finally(() => this.#registering.delete(key));
      this.#registering.set(key, next);
      return next;
    });
  }

  #leadsFile(): string {
    return join(dirname(this.#paths.addProject), "leads.local.json");
  }

  #require(): void {
    if (!this.available()) throw new HttpError(503, sourceText("error.team.harnessProjectUnsupported"));
  }

  async #state(): Promise<HarnessProjectState> {
    if (!this.available()) return { available: false, leads: {}, projects: [] };
    // Each project carries its kickoff, so an empty V5 channel can send it (CR-CP-002, AC-012).
    // A kickoff over the codec limit is left out, so one long project cannot break the whole read (F-4).
    const projects = (await this.#projects()).map(({ repos, ...summary }) => {
      const kickoff = summary.repo
        ? harnessKickoff(summary.mode === "new" ? "new" : "existing", summary.name, summary.repo, repos)
        : "";
      return kickoff && kickoff.length <= HARNESS_PROJECT_TEXT_MAX ? { ...summary, kickoff } : summary;
    });
    return {
      available: true,
      leads: await this.#leads(),
      projects,
      ...((await this.#extraSupported()) ? { extraFolders: true } : {}),
    };
  }

  async #extraSupported(): Promise<boolean> {
    const now = Date.now();
    if (this.#extra && now - this.#extra.at < AVAILABLE_CACHE_MS) return this.#extra.ok;
    const source = await readFile(this.#paths.addProject, "utf8").catch(() => "");
    const ok = source.includes('"--extra"');
    this.#extra = { ok, at: now };
    return ok;
  }

  async #leads(): Promise<HarnessProjectState["leads"]> {
    const leads: HarnessProjectState["leads"] = {};
    // A missing or broken leads file leaves the leads empty; the dialog then cannot offer V5 Team.
    const parsed = parseRecord(await readFile(this.#leadsFile(), "utf8").catch(() => ""));
    for (const role of HARNESS_LEAD_ROLES) {
      const lead = parsed?.[role];
      if (isDynamicRecord(lead) && isString(lead.agent)) leads[role] = lead.agent;
    }
    return leads;
  }

  async #projects(): Promise<RegisteredProject[]> {
    let stdout: string;
    try {
      ({ stdout } = await this.#run("python3", ["-I", this.#paths.addProject, "--status"], {
        timeoutMs: QUICK_TIMEOUT_MS,
      }));
    } catch (error) {
      throw new HttpError(502, sourceText("error.team.harnessProjectFailed", { detail: failureDetail(error) }));
    }
    const parsed = parseRecord(stdout);
    if (!parsed) throw new HttpError(502, sourceText("error.team.harnessProjectFailed", { detail: "status" }));
    return Object.entries(parsed).map(([slug, value]) => {
      const entry = isDynamicRecord(value) ? value : {};
      return {
        slug,
        name: text(entry.name) || slug,
        repo: text(entry.repo),
        mode: text(entry.mode),
        channelId: text(entry.channel) || null,
        repos: Array.isArray(entry.repos) ? entry.repos.filter(isString) : [],
      };
    });
  }

  async #pathKind(path: string): Promise<"missing" | "empty-dir" | "dir" | "other"> {
    const info = await stat(path).catch(() => null);
    if (!info) return "missing";
    if (!info.isDirectory()) return "other";
    return (await readdir(path).catch(() => ["?"])).length === 0 ? "empty-dir" : "dir";
  }

  /**
   * The harness folder rules for a folder that does not exist yet (mode "new"): the tool checks a
   * folder only once it exists, so a repository could otherwise be made in a protected place first.
   */
  async #refusedNewFolder(folder: string): Promise<string | null> {
    let existing = folder;
    while (!(await this.#pathKind(existing).then((kind) => kind !== "missing"))) existing = dirname(existing);
    const real = await realpath(existing).catch(() => existing);
    const target = join(real, folder.slice(existing.length));
    const home = await realpath(this.#paths.home).catch(() => this.#paths.home);
    if (target === "/" || target === home)
      return `${target} would open the whole home: choose the project folder itself`;
    for (const rel of PROTECTED) {
      const blocked = join(home, rel);
      if (inside(target, blocked) || inside(blocked, target))
        return `${target} overlaps ${blocked}, which the agents must never see: choose another folder`;
    }
    return null;
  }

  /**
   * The folder as the harness tool reads it (`add_project.py --inspect`): one repository, or a folder
   * that holds several. The folder rules live in that tool only; its one-line refusal is the detail.
   */
  async #inspectFolder(
    folder: string,
    repos?: readonly string[],
    extras: readonly string[] = [],
  ): Promise<Omit<Prepared, "slug" | "registered">> {
    const args = ["-I", this.#paths.addProject, "--inspect", folder];
    if (repos?.length) args.push("--repos", repos.join(","));
    for (const extra of extras) args.push("--extra", extra);
    let stdout: string;
    try {
      ({ stdout } = await this.#run("python3", args, { timeoutMs: QUICK_TIMEOUT_MS }));
    } catch (error) {
      return { folder, action: "use", repos: [], multi: false, problem: "refused", detail: failureDetail(error) };
    }
    const answer = lastJsonLine(stdout);
    const references = Array.isArray(answer.references) ? answer.references.filter(isString) : [];
    const rows = Array.isArray(answer.repos) ? answer.repos : [];
    return {
      folder: text(answer.folder) || folder,
      action: "use",
      repos: rows.filter(isDynamicRecord).map((row) => ({
        name: lastPart(text(row.path)),
        path: text(row.path),
        uncommitted: typeof row.uncommitted === "number" ? row.uncommitted : null,
        ...(row.extra === true ? { extra: true } : {}),
      })),
      // A folder that is itself a repository has no reference root; one that holds repositories has itself.
      multi: references.length > 0,
      problem: null,
      detail: "",
    };
  }

  /** What Initialize does with this input. It changes nothing. */
  async #prepare(input: HarnessProjectInput): Promise<Prepared> {
    this.#require();
    const slug = harnessProjectSlug(input.name);
    const none = { folder: "", action: "use" as const, repos: [], multi: false, detail: "", registered: null };
    // A name that reads as an option would be taken for one by the harness tool (REV-CP-001 F-07).
    if (!slug || input.name.trim().startsWith("-")) return { slug, ...none, problem: "bad-name" };
    const registered = (await this.#projects()).find((project) => project.slug === slug) ?? null;
    // A registered project resumes on its own folder; the folder field no longer matters. One that a failed
    // first run left without a folder resumes like a new one on the folder typed now: the harness tool finds
    // it by slug and creates nothing twice.
    if (registered?.repo) return { slug, ...none, folder: registered.repo, problem: null, registered };
    const typed = input.path?.trim() ?? "";
    if (!typed) {
      if (input.mode === "existing") return { slug, ...none, problem: "no-path" };
      // A new product without a folder gets a fresh repository in the work root.
      const work = join(this.#paths.workRoot, slug);
      const kind = await this.#pathKind(work);
      if (kind === "missing" || kind === "empty-dir")
        return { slug, ...none, folder: work, action: "create", problem: null };
      return { slug, ...(await this.#inspectFolder(work)), registered: null };
    }
    if (!isAbsolute(typed)) return { slug, ...none, folder: typed, problem: "not-found" };
    const kind = await this.#pathKind(typed);
    if (input.mode === "new" && (kind === "missing" || kind === "empty-dir")) {
      const refused = await this.#refusedNewFolder(typed);
      if (refused) return { slug, ...none, folder: typed, problem: "refused", detail: refused };
      return { slug, ...none, folder: typed, action: "create", problem: null };
    }
    if (kind === "missing") return { slug, ...none, folder: typed, problem: "not-found" };
    // More places outside the folder; the harness tool applies its folder rules to each (repeated --extra).
    const extras = [...new Set((input.extraPaths ?? []).map((extra) => extra.trim()).filter(Boolean))];
    const relative = extras.find((extra) => !isAbsolute(extra));
    if (relative) return { slug, ...none, folder: relative, problem: "not-found" };
    // An older harness tool ignores an unknown option: refuse rather than register without the places.
    if (extras.length && !(await this.#extraSupported()))
      return {
        slug,
        ...none,
        folder: typed,
        problem: "refused",
        detail: "This harness does not take --extra: update kongcowork-harness",
      };
    return { slug, ...(await this.#inspectFolder(typed, input.repos, extras)), registered: null };
  }

  async #register(input: HarnessProjectRegisterInput): Promise<HarnessProjectRegistration> {
    // Read every repository of the folder; the owner's choice narrows them below.
    const { repos: _chosen, ...whole } = input;
    const prepared = await this.#prepare(whole);
    if (prepared.problem)
      throw new HttpError(
        409,
        prepared.detail
          ? sourceText("error.team.harnessProjectFailed", { detail: prepared.detail })
          : sourceText("error.team.harnessProjectNotReady", { problem: prepared.problem }),
      );
    if (!prepared.registered && !UUID.test(input.channelId))
      throw new HttpError(400, sourceText("error.team.harnessProjectNotReady", { problem: "channel" }));
    if (!prepared.registered && prepared.action === "create") await this.#create(prepared.folder, input.name);
    const folder = prepared.folder;
    const channelId = prepared.registered?.channelId ?? input.channelId;
    const mode =
      prepared.registered?.mode === "new" || prepared.registered?.mode === "existing"
        ? prepared.registered.mode
        : input.mode;
    const args = ["-I", this.#paths.addProject, prepared.slug, input.name.trim(), folder, "auto"];
    // The names the owner kept in the folder; all of them is the tool's own default.
    const own = prepared.repos.filter((repo) => !repo.extra);
    const chosen = input.repos?.filter((name) => !name.startsWith("-") && own.some((repo) => repo.name === name)) ?? [];
    if (prepared.multi && chosen.length && chosen.length < own.length) args.push("--repos", chosen.join(","));
    // A registered project keeps the repositories it was registered with. Without --repos the tool
    // would take every repository of the folder, also those the owner left out (REV-CP-001 F-01).
    const kept = prepared.registered?.repos.filter((repo) => repo !== folder && dirname(repo) === folder) ?? [];
    if (kept.length) args.push("--repos", kept.map(lastPart).join(","));
    // The repositories outside the folder: the ones the inspection found for the paths sent, or on a
    // resume the ones registered before. Each is a repository itself, so the tool adds exactly it.
    const extras = prepared.registered
      ? prepared.registered.repos.filter((repo) => !inside(folder, repo))
      : prepared.repos.filter((repo) => repo.extra).map((repo) => repo.path);
    for (const extra of extras) args.push("--extra", extra);
    args.push("--channel", channelId, "--mode", mode);
    let stdout: string;
    try {
      ({ stdout } = await this.#run("python3", args, { timeoutMs: COMMAND_TIMEOUT_MS }));
    } catch (error) {
      throw new HttpError(502, sourceText("error.team.harnessProjectFailed", { detail: failureDetail(error) }));
    }
    const answer = lastJsonLine(stdout);
    const repo = text(answer.repo) || folder;
    const repos = Array.isArray(answer.repos) ? answer.repos.filter(isString) : [repo];
    return {
      slug: prepared.slug,
      repo,
      repos,
      check: text(answer.check),
      created: answer.created === true,
      channelId: text(answer.channel) || channelId,
      channelName: harnessChannelName(input.name),
      instructions: harnessChannelInstructions(input.name, prepared.slug, repo, repos),
      kickoff: harnessKickoff(mode, input.name, repo, repos),
    };
  }

  /** A new product: a new repository with a one-line README and one commit. Nothing else is created. */
  async #create(folder: string, name: string): Promise<void> {
    const fail = (error: unknown): never => {
      throw new HttpError(502, sourceText("error.team.harnessProjectFailed", { detail: failureDetail(error) }));
    };
    if (inside(this.#paths.workRoot, folder)) await this.#ownWorkRoot();
    await mkdir(folder, { recursive: true });
    const cwd = folder;
    await this.#run("git", ["init", "-q"], { cwd, timeoutMs: QUICK_TIMEOUT_MS }).catch(fail);
    await writeFile(join(cwd, "README.md"), `# ${name.trim()}\n`, { flag: "wx" }).catch(() => undefined);
    await this.#run("git", ["add", "README.md"], { cwd, timeoutMs: QUICK_TIMEOUT_MS }).catch(fail);
    await this.#run(
      "git",
      [
        "-c",
        "user.name=owner",
        "-c",
        "user.email=owner@localhost",
        "commit",
        "-q",
        "-m",
        `chore: start ${name.trim()}`,
      ],
      { cwd, timeoutMs: QUICK_TIMEOUT_MS },
    ).catch(fail);
  }

  /** The shared work root must be this user's own folder, not a link and not open to others (F-06). */
  async #ownWorkRoot(): Promise<void> {
    const root = this.#paths.workRoot;
    await mkdir(root, { recursive: true, mode: 0o700 });
    const info = await lstat(root);
    const uid = process.getuid?.();
    if (
      !info.isDirectory() ||
      info.isSymbolicLink() ||
      (uid !== undefined && info.uid !== uid) ||
      (info.mode & 0o022) !== 0
    )
      throw new HttpError(
        409,
        sourceText("error.team.harnessProjectFailed", { detail: `${root} is not a private folder of this user` }),
      );
  }
}
