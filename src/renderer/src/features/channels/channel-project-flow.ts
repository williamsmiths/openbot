// A V5 project from the New channel dialog (`harness-project-v1`, spec
// plans/261118-channel-project-init/spec.md). The host reads the chosen folder where it is and
// registers it with the harness; this client makes the channel with the ordinary channel commands,
// so a channel made here is the same as one made by hand, on this computer and on a joined server.

import type { AgentFolderBrowse, ChannelCommand, ChannelPage } from "@openbot/contracts/ipc";
import {
  HARNESS_LEAD_ROLES,
  type HarnessProjectInput,
  type HarnessProjectInspection,
  type HarnessProjectRegisterInput,
  type HarnessProjectRegistration,
  type HarnessProjectState,
} from "@openbot/contracts/team-protocol/harness-project-v1";
import { createSignal } from "solid-js";

// The channels whose kickoff the New channel flow is sending now. The channel opens empty before its
// first message lands, so the Start button of the empty channel waits on this (REV CR-CP-002 F-1).
const [kickoffs, setKickoffs] = createSignal<ReadonlySet<string>>(new Set());
export const kickoffInFlight = (channelId: string): boolean => kickoffs().has(channelId);
function markKickoff(channelId: string, sending: boolean): void {
  setKickoffs((current) => {
    const next = new Set(current);
    if (sending) next.add(channelId);
    else next.delete(channelId);
    return next;
  });
}

/** What the dialog needs from the host. Each client builds it for its active server. */
export interface ChannelProjectPort {
  /** False hides V5 Team without a call: a joined server without the capability, or a non-owner. */
  offered(): boolean;
  /** The native folder picker exists only for this computer's own host. */
  canBrowse(): boolean;
  state(): Promise<HarnessProjectState>;
  inspect(input: HarnessProjectInput): Promise<HarnessProjectInspection>;
  register(input: HarnessProjectRegisterInput): Promise<HarnessProjectRegistration>;
  browse(): Promise<string | null>;
  /**
   * Lists one folder of a joined server's computer (`agent-folders-v1`, through one of its agents), for
   * the in-app folder browser. Undefined for this computer's own host or a host without the route.
   */
  hostFolders(): HostFolderList | undefined;
}

export type HostFolderList = (agentId: string, path: string | null) => Promise<AgentFolderBrowse>;

/** The part of the channels controller the flow uses. */
export interface ChannelProjectChannels {
  state: { channels: readonly { id: string }[] };
  command(input: ChannelCommand): Promise<boolean>;
  send(input: Extract<ChannelCommand, { type: "send" }>): Promise<ChannelPage>;
  /** Runs an action of the open channel; a failure shows as the channel's error. */
  perform(action: () => Promise<void>): Promise<boolean>;
  open(channelId: string): Promise<void>;
  isolationSupported(): boolean;
}

/**
 * The four V5 Leads in role order, Product first (AC-003). Null when the leads file is incomplete or
 * an agent is not in the list of this server: the dialog then does not offer V5 Team.
 */
export function v5LeadIds(state: HarnessProjectState | null, agentIds: ReadonlySet<string>): string[] | null {
  if (!state?.available) return null;
  const ids = HARNESS_LEAD_ROLES.map((role) => state.leads[role]);
  return ids.every((id): id is string => id !== undefined && agentIds.has(id)) ? ids : null;
}

/** The channel to open instead of initializing again (AC-008): registered, and still in the list. */
export function resumableChannel(
  inspection: HarnessProjectInspection | null,
  channels: readonly { id: string }[],
): string | null {
  const channelId = inspection?.registered?.channelId;
  return channelId && channels.some((channel) => channel.id === channelId) ? channelId : null;
}

export type ChannelProjectStep = "register" | "channel" | "kickoff";

/**
 * Register → channel → kickoff (AC-004, AC-007, AC-009). Every step can run again: the harness tool
 * is idempotent, the channel keeps the id the harness bound, and the kickoff goes only with the
 * channel this run created, so a resume never onboards twice.
 */
export async function startChannelProject(options: {
  port: ChannelProjectPort;
  channels: ChannelProjectChannels;
  leads: readonly string[];
  input: HarnessProjectInput;
  /** Minted once per dialog, so a retry binds the same channel. */
  channelId: string;
  onStep?: (step: ChannelProjectStep) => void;
}): Promise<{ channelId: string; created: boolean }> {
  const { port, channels, leads, input } = options;
  const [productLead] = leads;
  if (!productLead) throw new Error("The V5 Leads are missing.");
  options.onStep?.("register");
  const registration = await port.register({ ...input, channelId: options.channelId });
  const channelId = registration.channelId;
  if (channels.state.channels.some((channel) => channel.id === channelId)) {
    await channels.open(channelId);
    return { channelId, created: false };
  }
  options.onStep?.("channel");
  const saved = await channels.command({
    type: "save",
    operationId: crypto.randomUUID(),
    channelId,
    draft: {
      name: registration.channelName,
      title: "",
      instructions: registration.instructions,
      members: leads.map((agentId) => ({ agentId })),
      leadAgentId: productLead,
      // What the Leads learn here stays with this project.
      ...(channels.isolationSupported() ? { isolated: true } : {}),
    },
  });
  // The controller shows its own error for a refused save.
  if (!saved) throw new ChannelProjectStopped();
  options.onStep?.("kickoff");
  // The save opened the channel and closed the dialog, so a failed first message shows in the channel.
  const operationId = crypto.randomUUID();
  markKickoff(channelId, true);
  try {
    await channels.perform(async () => {
      await channels.send({
        type: "send",
        operationId,
        channelId,
        text: registration.kickoff,
        recipientAgentId: productLead,
        replyToMessageId: null,
        attachmentDraftIds: [],
      });
    });
  } finally {
    markKickoff(channelId, false);
  }
  return { channelId, created: true };
}

/** A step that failed and already showed its error. */
export class ChannelProjectStopped extends Error {
  constructor() {
    super("The channel step failed.");
  }
}
