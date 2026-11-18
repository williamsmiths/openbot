import type { TeamMemberSummary } from "@openbot/contracts/ipc";
import type { DynamicRecord } from "@openbot/contracts/runtime-values";
import { PROJECT_MEMORY_CAPABILITY, PROJECT_MEMORY_ROUTES } from "@openbot/contracts/team-protocol/project-memory-v1";
import { sourceText } from "@openbot/i18n/source";
import { createOpenBotLogger } from "@openbot/logging";
import { runCauseEffect } from "../../backend/effect-boundary";
import type { ProjectMemoryCall } from "../project-memory";
import type { TeamApiProjectMemory } from "./dependencies";
import { HttpError } from "./http-error";
import type { RouteOutcome, TeamApiRequestContext } from "./request-context";
import { readJson, requireOwner } from "./request-helpers";

const logger = createOpenBotLogger("project-memory");
const ROUTES: ReadonlySet<string> = new Set(Object.values(PROJECT_MEMORY_ROUTES));
const FILTERS = ["project", "agent", "level", "kind", "trust", "aspect", "scope", "state", "q"] as const;
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const whole = (value: unknown): number => (typeof value === "number" ? value : 0);

/** The gate of every route: a host with the harness socket, a client with the capability, the server owner. */
export function checkProjectMemoryAccess(
  member: TeamMemberSummary,
  available: boolean,
  capabilities: ReadonlySet<string>,
): void {
  if (!available || !capabilities.has(PROJECT_MEMORY_CAPABILITY))
    throw new HttpError(400, sourceText("error.team.projectMemoryUnsupported"));
  requireOwner(member);
}

/** The harness call of one route. The body was decoded by the route's codec. */
export function projectMemoryCall(path: string, body: DynamicRecord): ProjectMemoryCall {
  if (path === PROJECT_MEMORY_ROUTES.list) {
    const filter: Record<string, string | number> = {};
    for (const key of FILTERS) if (typeof body[key] === "string") filter[key] = body[key];
    if (typeof body.offset === "number") filter.offset = body.offset;
    return { op: "list", filter };
  }
  if (path === PROJECT_MEMORY_ROUTES.detail) return { op: "detail", id: text(body.id) };
  const id = text(body.id);
  const expected_version = whole(body.expected_version);
  if (path === PROJECT_MEMORY_ROUTES.confirm) return { op: "confirm", id, expected_version };
  if (path === PROJECT_MEMORY_ROUTES.correct)
    return {
      op: "correct",
      id,
      expected_version,
      title: text(body.title),
      body: text(body.body),
      aspect: text(body.aspect),
      trust: text(body.trust),
      scope: text(body.scope),
    };
  return {
    op: "disable",
    id,
    expected_version,
    reason: text(body.reason),
    replaced_by_key: text(body.replaced_by_key),
  };
}

/**
 * `project-memory-v1`: the harness Native Memory, read and corrected through the harness owner
 * socket on this machine. Owner-only, because the harness treats this host as its Owner. Each write
 * is logged here with the member who made it, since the harness only sees this host.
 */
export async function routeProjectMemory(
  context: TeamApiRequestContext,
  projectMemory: TeamApiProjectMemory | undefined,
): Promise<RouteOutcome> {
  const { method, url, capabilities, member, request, json } = context;
  const path = url.pathname;
  if (method !== "POST" || !ROUTES.has(path)) return "unmatched";
  checkProjectMemoryAccess(member, projectMemory?.available() === true, capabilities);
  if (!projectMemory) return "unmatched";
  const call = projectMemoryCall(path, await readJson(request));
  if (call.op !== "list" && call.op !== "detail")
    logger.info("Project memory change", { op: call.op, item: call.id, member: member.id });
  return json(200, await runCauseEffect(projectMemory.call(call)));
}
