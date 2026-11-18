// Optional project-memory-v1 wire contract (kongCowork build, not released).
//
// What it grants: the owner of a server reads the Native Memory of the kongCowork Intelligence
// Harness on the host machine (GLOBAL, PROJECT and AGENT knowledge, versions, sources, journal and
// the tasks that pin a key), and confirms, corrects (new version) or disables (invalidate) one item.
// The host forwards to the harness owner socket (`~/.config/kc-harness/run/owner.sock`) on a fixed
// path list; the harness keeps every old version and journals each change. `requireOwner` on the
// host is the only gate. A host without the socket does not serve the capability.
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

export const PROJECT_MEMORY_CAPABILITY = "project-memory-v1";

export const PROJECT_MEMORY_ROUTES = {
  /** Items that match a filter, with facet counts. */
  list: "/v1/admin/project-memory/list",
  /** One item with all versions of its key, sources, changes, pinning tasks and relations. */
  detail: "/v1/admin/project-memory/detail",
  /** CANDIDATE or OBSERVED becomes AUTHORITATIVE. */
  confirm: "/v1/admin/project-memory/confirm",
  /** A new version replaces the current one. */
  correct: "/v1/admin/project-memory/correct",
  /** The current version ends with a reason; optionally merged into another key. */
  disable: "/v1/admin/project-memory/disable",
} as const;

export const PROJECT_MEMORY_LEVELS = ["GLOBAL", "PROJECT", "AGENT"] as const;
export const PROJECT_MEMORY_KINDS = [
  "goal",
  "requirement",
  "rule",
  "ui",
  "flow",
  "api",
  "data",
  "architecture",
  "dependency",
  "decision",
  "experience",
] as const;
export const PROJECT_MEMORY_TRUSTS = ["AUTHORITATIVE", "OBSERVED", "CANDIDATE", "HISTORICAL"] as const;
export const PROJECT_MEMORY_STATES = ["current", "ended", "all"] as const;

export interface ProjectMemoryQuery {
  project?: string;
  agent?: string;
  level?: string;
  kind?: string;
  trust?: string;
  aspect?: string;
  scope?: string;
  state?: string;
  q?: string;
  offset?: number;
}

export interface ProjectMemoryRef {
  id: string;
  name: string;
  slug: string;
  kind: string;
}

export interface ProjectMemoryItem {
  id: string;
  level: string;
  project: ProjectMemoryRef | null;
  key: string;
  version: number;
  kind: string;
  aspect: string;
  trust: string;
  basis: string;
  scope: string;
  title: string;
  body: string;
  applies_when: string;
  limits: string;
  source_count: number;
  is_current: boolean;
  ended_reason: string;
  ended_note: string;
  replaced_by: string;
  author: ProjectMemoryRef;
  created_at: string;
  /** Other current items of the same project and kind with a close title: likely duplicates. */
  similar: number;
  /** Tasks that pin the key and their packets; null where the harness does not track use (GLOBAL, AGENT). */
  usage: ProjectMemoryUsage | null;
}

export interface ProjectMemoryUsage {
  pinned_open: number;
  pinned_total: number;
  packets: number;
}

export interface ProjectMemoryFacet {
  value: string;
  label: string;
  count: number;
}

export const PROJECT_MEMORY_FACETS = [
  "project",
  "agent",
  "level",
  "kind",
  "trust",
  "aspect",
  "scope",
  "state",
] as const;
export type ProjectMemoryFacetName = (typeof PROJECT_MEMORY_FACETS)[number];

export interface ProjectMemoryList {
  items: ProjectMemoryItem[];
  total: number;
  facets: Record<ProjectMemoryFacetName, ProjectMemoryFacet[]>;
}

export interface ProjectMemorySource {
  id: string;
  kind: string;
  origin: string;
  uri: string;
  content: string;
  truncated: boolean;
  author: string;
  created_at: string;
}

export interface ProjectMemoryEvent {
  seq: number;
  type: string;
  actor: string;
  reason: string;
  version: number;
  created_at: string;
}

export interface ProjectMemoryTask {
  key: string;
  title: string;
  state: string;
  /** The version of the key the task pinned; 0 when not recorded. */
  pinned_version: number;
  packets: number;
}

export interface ProjectMemoryRelation {
  from: string;
  type: string;
  to: string;
  live: boolean;
}

export interface ProjectMemoryDetail {
  item: ProjectMemoryItem;
  versions: ProjectMemoryItem[];
  sources: ProjectMemorySource[];
  events: ProjectMemoryEvent[];
  tasks: ProjectMemoryTask[];
  relations: ProjectMemoryRelation[];
}

export interface ProjectMemoryCorrection {
  id: string;
  expected_version: number;
  title: string;
  body: string;
  aspect: string;
  trust: string;
  scope: string;
}

export interface ProjectMemoryWriteResult {
  id: string;
  version: number;
}

// Codecs ------------------------------------------------------------------------------------------

const TEXT = 1_000_000;
const short = (maximum: number) => nullable(string(maximum));
const looseCount = nullable(count);
const uuid = string(64);

const ref = fields({ id: string(128), name: string(500) }, { slug: short(100), kind: short(32) });
const item = fields(
  { id: uuid, level: string(16), key: string(TEXT), version: count, kind: string(32), trust: string(32) },
  {
    project: nullable(ref),
    aspect: short(16),
    basis: short(16),
    scope: short(TEXT),
    title: short(TEXT),
    body: short(TEXT),
    applies_when: short(TEXT),
    limits: short(TEXT),
    source_ids: nullable(list(uuid, 10_000)),
    is_current: nullable(boolean),
    ended_reason: short(32),
    ended_note: short(TEXT),
    replaced_by: short(64),
    author: nullable(ref),
    created_at: short(64),
    similar: looseCount,
    usage: nullable(fields({}, { pinned_open: looseCount, pinned_total: looseCount, packets: looseCount })),
  },
);
const facet = fields({ value: string(TEXT), label: string(TEXT), count });
const facets = list(facet, 10_000);
const listResponse = fields(
  { items: list(item, 200), total: count },
  {
    facets: nullable(fields({}, Object.fromEntries(PROJECT_MEMORY_FACETS.map((name) => [name, facets])))),
  },
);
const source = fields(
  { id: uuid, kind: string(64) },
  {
    origin: short(16),
    uri: short(TEXT),
    content: short(8000),
    truncated: nullable(boolean),
    author: short(500),
    created_at: short(64),
  },
);
const event = fields(
  { seq: count, type: string(64) },
  {
    actor: short(500),
    created_at: short(64),
    payload: nullable(fields({}, { reason: short(32), version: looseCount })),
  },
);
const task = fields(
  { key: string(TEXT), state: string(32) },
  { title: short(TEXT), pinned_version: looseCount, packets: looseCount },
);
const relation = fields({ from: string(TEXT), type: string(32), to: string(TEXT), live: boolean });
const detailResponse = fields(
  { item },
  {
    versions: nullable(list(item, 10_000)),
    sources: nullable(list(source, 10_000)),
    events: nullable(list(event, 100_000)),
    tasks: nullable(list(task, 100_000)),
    relations: nullable(list(relation, 100_000)),
  },
);
const writeResponse = fields({ id: uuid, version: count });

const choice = (values: readonly string[]) => oneOf("", ...values);
const listRequest = fields(
  {},
  {
    project: string(64),
    agent: string(64),
    level: choice(PROJECT_MEMORY_LEVELS),
    kind: choice(PROJECT_MEMORY_KINDS),
    trust: choice(PROJECT_MEMORY_TRUSTS),
    aspect: oneOf("", "AS_IS", "TO_BE"),
    scope: string(500),
    state: choice(PROJECT_MEMORY_STATES),
    q: string(200),
    offset: count,
  },
);
const idRequest = fields({ id: identifier });
const confirmRequest = fields({ id: identifier, expected_version: count });
const correctRequest = fields({
  id: identifier,
  expected_version: count,
  title: string(2000),
  body: string(TEXT),
  aspect: oneOf("AS_IS", "TO_BE"),
  trust: oneOf("AUTHORITATIVE", "OBSERVED", "CANDIDATE"),
  scope: string(500),
});
const disableRequest = fields(
  { id: identifier, expected_version: count, reason: string(2000) },
  { replaced_by_key: string(500) },
);

export const PROJECT_MEMORY_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [PROJECT_MEMORY_ROUTES.list, adminRoute(listRequest, listResponse)],
  [PROJECT_MEMORY_ROUTES.detail, adminRoute(idRequest, detailResponse)],
  [PROJECT_MEMORY_ROUTES.confirm, adminRoute(confirmRequest, writeResponse)],
  [PROJECT_MEMORY_ROUTES.correct, adminRoute(correctRequest, writeResponse)],
  [PROJECT_MEMORY_ROUTES.disable, adminRoute(disableRequest, writeResponse)],
]);

// Client decoders -------------------------------------------------------------------------------

type Loose = DynamicRecord;
const recordOf = (value: unknown): Loose => (isDynamicRecord(value) ? value : {});
const str = (value: unknown): string => (isString(value) ? value : "");
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const records = (value: unknown): Loose[] => (Array.isArray(value) ? value.filter(isDynamicRecord) : []);

function decodeRef(value: unknown): ProjectMemoryRef {
  const body = recordOf(value);
  return { id: str(body.id), name: str(body.name), slug: str(body.slug), kind: str(body.kind) };
}

function decodeItem(value: Loose): ProjectMemoryItem {
  const usage = isDynamicRecord(value.usage) ? value.usage : null;
  return {
    id: str(value.id),
    level: str(value.level),
    project: isDynamicRecord(value.project) ? decodeRef(value.project) : null,
    key: str(value.key),
    version: num(value.version),
    kind: str(value.kind),
    aspect: str(value.aspect),
    trust: str(value.trust),
    basis: str(value.basis),
    scope: str(value.scope),
    title: str(value.title),
    body: str(value.body),
    applies_when: str(value.applies_when),
    limits: str(value.limits),
    source_count: Array.isArray(value.source_ids) ? value.source_ids.length : 0,
    is_current: value.is_current === true,
    ended_reason: str(value.ended_reason),
    ended_note: str(value.ended_note),
    replaced_by: str(value.replaced_by),
    author: decodeRef(value.author),
    created_at: str(value.created_at),
    similar: num(value.similar),
    usage: usage
      ? { pinned_open: num(usage.pinned_open), pinned_total: num(usage.pinned_total), packets: num(usage.packets) }
      : null,
  };
}

const decodeFacets = (value: unknown): ProjectMemoryFacet[] =>
  records(value).map((row) => ({ value: str(row.value), label: str(row.label), count: num(row.count) }));

export function decodeProjectMemoryList(value: unknown): ProjectMemoryList {
  const body = recordOf(listResponse(value));
  const facetBody = recordOf(body.facets);
  return {
    items: records(body.items).map(decodeItem),
    total: num(body.total),
    facets: {
      project: decodeFacets(facetBody.project),
      agent: decodeFacets(facetBody.agent),
      level: decodeFacets(facetBody.level),
      kind: decodeFacets(facetBody.kind),
      trust: decodeFacets(facetBody.trust),
      aspect: decodeFacets(facetBody.aspect),
      scope: decodeFacets(facetBody.scope),
      state: decodeFacets(facetBody.state),
    },
  };
}

export function decodeProjectMemoryDetail(value: unknown): ProjectMemoryDetail {
  const body = recordOf(detailResponse(value));
  return {
    item: decodeItem(recordOf(body.item)),
    versions: records(body.versions).map(decodeItem),
    sources: records(body.sources).map((row) => ({
      id: str(row.id),
      kind: str(row.kind),
      origin: str(row.origin),
      uri: str(row.uri),
      content: str(row.content),
      truncated: row.truncated === true,
      author: str(row.author),
      created_at: str(row.created_at),
    })),
    events: records(body.events).map((row) => {
      const payload = recordOf(row.payload);
      return {
        seq: num(row.seq),
        type: str(row.type),
        actor: str(row.actor),
        reason: str(payload.reason),
        version: num(payload.version),
        created_at: str(row.created_at),
      };
    }),
    tasks: records(body.tasks).map((row) => ({
      key: str(row.key),
      title: str(row.title),
      state: str(row.state),
      pinned_version: num(row.pinned_version),
      packets: num(row.packets),
    })),
    relations: records(body.relations).map((row) => ({
      from: str(row.from),
      type: str(row.type),
      to: str(row.to),
      live: row.live === true,
    })),
  };
}

export function decodeProjectMemoryWrite(value: unknown): ProjectMemoryWriteResult {
  const body = recordOf(writeResponse(value));
  return { id: str(body.id), version: num(body.version) };
}

// IPC and client helpers ------------------------------------------------------------------------

/** One Owner change of an item. `expected_version` is the version the Owner saw. */
export type ProjectMemoryChange =
  | { op: "confirm"; id: string; expected_version: number }
  | ({ op: "correct" } & ProjectMemoryCorrection)
  | { op: "disable"; id: string; expected_version: number; reason: string; replaced_by_key?: string };

/** Checks a filter from a renderer: the same rule the host applies to the wire request. */
export function parseProjectMemoryQuery(value: unknown): ProjectMemoryQuery {
  const body = recordOf(listRequest(value));
  const query: ProjectMemoryQuery = {};
  for (const key of ["project", "agent", "level", "kind", "trust", "aspect", "scope", "state", "q"] as const) {
    const field = body[key];
    if (isString(field)) query[key] = field;
  }
  if (typeof body.offset === "number") query.offset = body.offset;
  return query;
}

export function parseProjectMemoryId(value: unknown): string {
  return String(identifier(value));
}

/** The route and the wire body of a change; throws on a malformed change. */
export function projectMemoryChangeRequest(value: unknown): { route: string; body: TeamProtocolV2Json } {
  const change = recordOf(value);
  const { op, ...rest } = change;
  if (op === "confirm") return { route: PROJECT_MEMORY_ROUTES.confirm, body: confirmRequest(rest) };
  if (op === "correct") return { route: PROJECT_MEMORY_ROUTES.correct, body: correctRequest(rest) };
  if (op === "disable") return { route: PROJECT_MEMORY_ROUTES.disable, body: disableRequest(rest) };
  throw new Error("Invalid project memory change.");
}

/** The wire body of a filter. */
export function projectMemoryQueryBody(value: unknown): TeamProtocolV2Json {
  return listRequest(value);
}

/** A change from a renderer with only the decoded fields kept. */
export function parseProjectMemoryChange(value: unknown): ProjectMemoryChange {
  const op = recordOf(value).op;
  const body = recordOf(projectMemoryChangeRequest(value).body);
  const id = str(body.id);
  const expected_version = num(body.expected_version);
  if (op === "confirm") return { op, id, expected_version };
  if (op === "correct")
    return {
      op,
      id,
      expected_version,
      title: str(body.title),
      body: str(body.body),
      aspect: str(body.aspect),
      trust: str(body.trust),
      scope: str(body.scope),
    };
  return {
    op: "disable",
    id,
    expected_version,
    reason: str(body.reason),
    ...(isString(body.replaced_by_key) ? { replaced_by_key: body.replaced_by_key } : {}),
  };
}
