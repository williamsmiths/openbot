import type { AvatarMood } from "@openbot/brand/bloub-avatar-motion";
import { type AgentStepActivity, type AgentTurnOrigin, agentStepActivity } from "@openbot/contracts/ipc";
import type { AppTextKey } from "@openbot/i18n";
import { hueColor } from "./office-paint";
import type { OfficeOrigin } from "./office-scene";
import type { OfficeStatus } from "./office-sprites";

const THINKING: ReadonlySet<AgentStepActivity> = new Set(["reading", "searching", "browsing", "reviewing"]);

/**
 * What a person in the office shows, from the avatar mood that the sidebar also shows and the
 * activity of the newest step of the agent's turn.
 */
export function officeStatus(mood: AvatarMood | undefined, activityText: string | undefined): OfficeStatus {
  if (mood === "failed") return "failed";
  if (mood === "waiting") return "waiting";
  if (mood === "responded") return "done";
  if (mood !== "working") return "idle";
  const activity = agentStepActivity(activityText);
  if (activity === "running") return "running";
  if (activity === "delegating") return "delegating";
  if (activity && THINKING.has(activity)) return "thinking";
  return "typing";
}

/** The colour of an agent's shirt: its exact colour, else its hue, else a hue from its id. */
export function agentShirt(agent: {
  id: string;
  avatarColor?: string | null | undefined;
  avatarHue: number | null;
}): string {
  if (agent.avatarColor) return agent.avatarColor;
  if (agent.avatarHue !== null) return hueColor(agent.avatarHue);
  let hash = 0;
  for (const char of agent.id) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return hueColor(hash % 360);
}

export function officeOrigin(origin: AgentTurnOrigin | undefined): OfficeOrigin {
  return origin ?? "unknown";
}

export const STATUS_LABEL = {
  idle: "app.office.status.idle",
  thinking: "app.office.status.thinking",
  typing: "app.office.status.typing",
  running: "app.office.status.running",
  delegating: "app.office.status.delegating",
  waiting: "app.office.status.waiting",
  done: "app.office.status.done",
  failed: "app.office.status.failed",
} as const satisfies Record<OfficeStatus, AppTextKey>;
