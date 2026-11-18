import type { TeamMemberSummary } from "@openbot/contracts/ipc";
import {
  HARNESS_PROJECT_CAPABILITY,
  HARNESS_PROJECT_ROUTES,
  parseHarnessProjectInput,
  parseHarnessProjectRegisterInput,
} from "@openbot/contracts/team-protocol/harness-project-v1";
import { sourceText } from "@openbot/i18n/source";
import { createOpenBotLogger } from "@openbot/logging";
import { runCauseEffect } from "../../backend/effect-boundary";
import type { TeamApiHarnessProject } from "./dependencies";
import { HttpError } from "./http-error";
import type { RouteOutcome, TeamApiRequestContext } from "./request-context";
import { readJson, requireOwner } from "./request-helpers";

const logger = createOpenBotLogger("harness-project");
const ROUTES: ReadonlySet<string> = new Set(Object.values(HARNESS_PROJECT_ROUTES));

/** The gate of every route: a host with the harness, a client with the capability, the server owner. */
export function checkHarnessProjectAccess(
  member: TeamMemberSummary,
  available: boolean,
  capabilities: ReadonlySet<string>,
): void {
  if (!available || !capabilities.has(HARNESS_PROJECT_CAPABILITY))
    throw new HttpError(400, sourceText("error.team.harnessProjectUnsupported"));
  requireOwner(member);
}

/**
 * `harness-project-v1`: a V5 project from the New channel dialog. Owner-only: the host runs `git` and
 * the harness Owner tool on its machine. Each registration is logged with the member who made it.
 */
export async function routeHarnessProject(
  context: TeamApiRequestContext,
  harness: TeamApiHarnessProject | undefined,
): Promise<RouteOutcome> {
  const { method, url, capabilities, member, request, json } = context;
  const path = url.pathname;
  if (method !== "POST" || !ROUTES.has(path)) return "unmatched";
  checkHarnessProjectAccess(member, harness?.available() === true, capabilities);
  if (!harness) return "unmatched";
  if (path === HARNESS_PROJECT_ROUTES.state) return json(200, await runCauseEffect(harness.state()));
  const body = await readJson(request);
  if (path === HARNESS_PROJECT_ROUTES.inspect)
    return json(200, await runCauseEffect(harness.inspect(parseHarnessProjectInput(body))));
  const input = parseHarnessProjectRegisterInput(body);
  logger.info("Harness project register", { mode: input.mode, channel: input.channelId, member: member.id });
  return json(200, await runCauseEffect(harness.register(input)));
}
