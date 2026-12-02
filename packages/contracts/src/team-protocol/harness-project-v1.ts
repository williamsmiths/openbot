// Optional harness-project-v1 wire contract (kongCowork build, not released).
//
// What it grants: the owner of a server starts a V5 project from the New channel dialog. The host
// reads the chosen folder with the harness Owner tool `add_project.py --inspect` (one git repository,
// or a folder that holds several), and registers it with `add_project.py` (project, limits, delegate
// policy, the four V5 Leads, channel binding). The folder is used where it is, inside $HOME or not:
// nothing is cloned, moved, committed, stashed or reset. Only a new product without a folder gets a
// fresh repository. The channel itself is made with the ordinary channel commands. `requireOwner` on
// the host is the only gate. A host without the harness does not serve the capability.
import { type DynamicRecord, isDynamicRecord, isString } from "../runtime-values";
import {
  adminRoute,
  boolean,
  count,
  fields,
  identifier,
  list,
  nullable,
  type OptionalRouteCodec,
  oneOf,
  string,
} from "./admin-wire";
import type { TeamProtocolV2Json } from "./v2";

export const HARNESS_PROJECT_CAPABILITY = "harness-project-v1";

export const HARNESS_PROJECT_ROUTES = {
  /** Whether the harness is ready, the four V5 Leads and the registered projects. */
  state: "/v1/admin/harness-project/state",
  /** What Initialize would do with a name, a mode and a folder. Changes nothing. */
  inspect: "/v1/admin/harness-project/inspect",
  /** Prepares the repository and registers the project; a second call resumes. */
  register: "/v1/admin/harness-project/register",
} as const;

export const HARNESS_PROJECT_MODES = ["existing", "new"] as const;
export type HarnessProjectMode = (typeof HARNESS_PROJECT_MODES)[number];

/** `use`: the folder as it is. `create`: a new repository with one commit (a new product only). */
export const HARNESS_PROJECT_ACTIONS = ["use", "create"] as const;
export type HarnessProjectAction = (typeof HARNESS_PROJECT_ACTIONS)[number];

/**
 * `refused`: the harness tool refused the folder; `detail` holds its one-line reason (not a directory,
 * the whole home, a protected directory, inside a repository, no repository in it).
 */
export const HARNESS_PROJECT_PROBLEMS = ["bad-name", "no-path", "not-found", "refused"] as const;
export type HarnessProjectProblem = (typeof HARNESS_PROJECT_PROBLEMS)[number];

export const HARNESS_LEAD_ROLES = ["product", "design", "engineering", "quality"] as const;
export type HarnessLeadRole = (typeof HARNESS_LEAD_ROLES)[number];

export interface HarnessProjectSummary {
  slug: string;
  name: string;
  repo: string;
  mode: string;
  channelId: string | null;
  /** The first message to the Product Lead; an empty V5 channel offers to send it. An older host omits it. */
  kickoff?: string;
}

export interface HarnessProjectState {
  available: boolean;
  /** Agent ids of the four V5 Leads; empty when the leads file is missing. */
  leads: Partial<Record<HarnessLeadRole, string>>;
  projects: HarnessProjectSummary[];
  /** True when the host takes `extraPaths`: repositories outside the project folder. An older host omits it. */
  extraFolders?: boolean;
}

export interface HarnessProjectInput {
  name: string;
  mode: HarnessProjectMode;
  /** Absent or empty: no folder chosen. */
  path?: string;
  /** For a folder that holds repositories: the names of the ones the team works in. Absent: all. */
  repos?: string[];
  /**
   * More places, outside the project folder: each a repository or a folder that holds some (all of them).
   * Only for a host with `extraFolders`; an older host ignores it. Used only with an existing folder:
   * a registered project keeps the places it has, and a new product ignores it.
   */
  extraPaths?: string[];
}

/** One repository of the project folder, with its count of uncommitted files (null: unreadable). */
export interface HarnessProjectRepo {
  name: string;
  path: string;
  uncommitted: number | null;
  /** True for a repository from `extraPaths`, outside the project folder. */
  extra?: boolean;
}

export interface HarnessProjectInspection {
  slug: string;
  /** The project folder: the chosen one resolved, or the new repository for a new product. */
  folder: string;
  action: HarnessProjectAction;
  /** Every repository of the folder; the folder itself when it is one. Empty for `create`. */
  repos: HarnessProjectRepo[];
  /** True when the folder holds repositories rather than being one: the dialog offers the choice. */
  multi: boolean;
  problem: HarnessProjectProblem | null;
  /** The reason of a `refused` problem, as the harness tool wrote it. */
  detail: string;
  registered: { channelId: string | null } | null;
}

export interface HarnessProjectRegisterInput extends HarnessProjectInput {
  channelId: string;
}

export interface HarnessProjectRegistration {
  slug: string;
  /** The project folder. */
  repo: string;
  /** The repository roots registered with the harness. */
  repos: string[];
  check: string;
  /** False when the project was already registered: a resume. */
  created: boolean;
  /** The channel bound to the project: the one sent, or the one bound earlier. */
  channelId: string;
  channelName: string;
  instructions: string;
  /** The first message to the Product Lead of a new channel. */
  kickoff: string;
}

// Codecs ------------------------------------------------------------------------------------------

const PATH = 4096;
/** The longest instructions or kickoff text the codecs accept. */
export const HARNESS_PROJECT_TEXT_MAX = 20_000;
const TEXT = HARNESS_PROJECT_TEXT_MAX;
const mode = oneOf(...HARNESS_PROJECT_MODES);
const leads = fields({}, Object.fromEntries(HARNESS_LEAD_ROLES.map((role) => [role, string(128)])));
const project = fields(
  { slug: string(128), name: string(500), repo: string(PATH), mode: string(32) },
  { channelId: nullable(string(128)), kickoff: string(TEXT) },
);
const stateResponse = fields({ available: boolean, leads, projects: list(project, 1000) }, { extraFolders: boolean });
const repoNames = list(string(255), 200);
const extraPaths = list(string(PATH), 50);
const inputRequest = fields({ name: string(200), mode }, { path: string(PATH), repos: repoNames, extraPaths });
const repoRow = fields({ name: string(255), path: string(PATH) }, { uncommitted: nullable(count), extra: boolean });
const inspectResponse = fields(
  {
    slug: string(128),
    folder: string(PATH),
    action: oneOf(...HARNESS_PROJECT_ACTIONS),
    repos: list(repoRow, 200),
    multi: boolean,
    detail: string(2000),
  },
  {
    problem: nullable(oneOf(...HARNESS_PROJECT_PROBLEMS)),
    registered: nullable(fields({}, { channelId: nullable(string(128)) })),
  },
);
const registerRequest = fields(
  { name: string(200), mode, channelId: identifier },
  { path: string(PATH), repos: repoNames, extraPaths },
);
const registerResponse = fields({
  slug: string(128),
  repo: string(PATH),
  repos: list(string(PATH), 200),
  check: string(20_000),
  created: boolean,
  channelId: identifier,
  channelName: string(300),
  instructions: string(TEXT),
  kickoff: string(TEXT),
});

export const HARNESS_PROJECT_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [HARNESS_PROJECT_ROUTES.state, adminRoute(fields({}), stateResponse)],
  [HARNESS_PROJECT_ROUTES.inspect, adminRoute(inputRequest, inspectResponse)],
  [HARNESS_PROJECT_ROUTES.register, adminRoute(registerRequest, registerResponse)],
]);

// Decoders ----------------------------------------------------------------------------------------

const recordOf = (value: unknown): DynamicRecord => (isDynamicRecord(value) ? value : {});
const isMode = (value: unknown): value is HarnessProjectMode => HARNESS_PROJECT_MODES.some((mode) => mode === value);
const isAction = (value: unknown): value is HarnessProjectAction =>
  HARNESS_PROJECT_ACTIONS.some((action) => action === value);
const isProblem = (value: unknown): value is HarnessProjectProblem =>
  HARNESS_PROJECT_PROBLEMS.some((problem) => problem === value);
const modeOf = (value: unknown): HarnessProjectMode => (isMode(value) ? value : "existing");
const str = (value: unknown): string => (isString(value) ? value : "");

export function decodeHarnessProjectState(value: unknown): HarnessProjectState {
  const body = recordOf(stateResponse(value));
  const leadBody = recordOf(body.leads);
  const decodedLeads: Partial<Record<HarnessLeadRole, string>> = {};
  for (const role of HARNESS_LEAD_ROLES) if (isString(leadBody[role])) decodedLeads[role] = leadBody[role];
  return {
    available: body.available === true,
    leads: decodedLeads,
    projects: (Array.isArray(body.projects) ? body.projects : []).map((row) => {
      const item = recordOf(row);
      return {
        slug: str(item.slug),
        name: str(item.name),
        repo: str(item.repo),
        mode: str(item.mode),
        channelId: isString(item.channelId) ? item.channelId : null,
        ...(isString(item.kickoff) && item.kickoff ? { kickoff: item.kickoff } : {}),
      };
    }),
    ...(body.extraFolders === true ? { extraFolders: true } : {}),
  };
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter(isString) : []);

export function decodeHarnessProjectInspection(value: unknown): HarnessProjectInspection {
  const body = recordOf(inspectResponse(value));
  const registered = isDynamicRecord(body.registered) ? body.registered : null;
  return {
    slug: str(body.slug),
    folder: str(body.folder),
    action: isAction(body.action) ? body.action : "use",
    repos: (Array.isArray(body.repos) ? body.repos : []).map((row) => {
      const item = recordOf(row);
      return {
        name: str(item.name),
        path: str(item.path),
        uncommitted: typeof item.uncommitted === "number" ? item.uncommitted : null,
        ...(item.extra === true ? { extra: true } : {}),
      };
    }),
    multi: body.multi === true,
    problem: isProblem(body.problem) ? body.problem : null,
    detail: str(body.detail),
    registered: registered ? { channelId: isString(registered.channelId) ? registered.channelId : null } : null,
  };
}

export function decodeHarnessProjectRegistration(value: unknown): HarnessProjectRegistration {
  const body = recordOf(registerResponse(value));
  return {
    slug: str(body.slug),
    repo: str(body.repo),
    repos: strings(body.repos),
    check: str(body.check),
    created: body.created === true,
    channelId: str(body.channelId),
    channelName: str(body.channelName),
    instructions: str(body.instructions),
    kickoff: str(body.kickoff),
  };
}

// IPC and client helpers ------------------------------------------------------------------------

/** Checks an inspect input from a renderer; the wire body keeps only the decoded fields. */
export function parseHarnessProjectInput(value: unknown): HarnessProjectInput {
  const body = recordOf(inputRequest(value));
  return {
    name: str(body.name),
    mode: modeOf(body.mode),
    ...(isString(body.path) ? { path: body.path } : {}),
    ...(Array.isArray(body.repos) ? { repos: strings(body.repos) } : {}),
    ...(Array.isArray(body.extraPaths) ? { extraPaths: strings(body.extraPaths) } : {}),
  };
}

export function parseHarnessProjectRegisterInput(value: unknown): HarnessProjectRegisterInput {
  const body = recordOf(registerRequest(value));
  return {
    name: str(body.name),
    mode: modeOf(body.mode),
    channelId: str(body.channelId),
    ...(isString(body.path) ? { path: body.path } : {}),
    ...(Array.isArray(body.repos) ? { repos: strings(body.repos) } : {}),
    ...(Array.isArray(body.extraPaths) ? { extraPaths: strings(body.extraPaths) } : {}),
  };
}

export function harnessProjectInputBody(value: unknown): TeamProtocolV2Json {
  return inputRequest(value);
}

export function harnessProjectRegisterBody(value: unknown): TeamProtocolV2Json {
  return registerRequest(value);
}
