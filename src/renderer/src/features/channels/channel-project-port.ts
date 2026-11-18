// The desktop port of the V5 project flow: the host of the active server, through main. This
// computer's own host answers without the harness with `available: false`, so the dialog stays plain.

import type { ServerSummary } from "@openbot/contracts/ipc";
import { AGENT_FOLDERS_CAPABILITY } from "@openbot/contracts/team-protocol/agent-folders-v1";
import { HARNESS_PROJECT_CAPABILITY } from "@openbot/contracts/team-protocol/harness-project-v1";
import type { ChannelProjectPort } from "./channel-project-flow";

export interface ChannelProjectServers {
  activeServer(): ServerSummary | undefined;
  activeServerSupportsCapability(
    capability: typeof HARNESS_PROJECT_CAPABILITY | typeof AGENT_FOLDERS_CAPABILITY,
  ): boolean;
}

export function desktopChannelProjectPort(servers: ChannelProjectServers): ChannelProjectPort {
  const server = (): ServerSummary => {
    const current = servers.activeServer();
    if (!current) throw new Error("No server is active.");
    return current;
  };
  return {
    // A joined server answers only its owner (AC-010); this computer's host is the user's own.
    offered: () => {
      const current = servers.activeServer();
      if (!current) return false;
      if (current.kind === "local") return true;
      return current.role === "owner" && servers.activeServerSupportsCapability(HARNESS_PROJECT_CAPABILITY);
    },
    canBrowse: () => servers.activeServer()?.kind === "local",
    state: () => window.openbot.hostAdmin.getHarnessProjects(server().id),
    inspect: (input) => window.openbot.hostAdmin.inspectHarnessProject(input, server().id),
    register: (input) => window.openbot.hostAdmin.registerHarnessProject(input, server().id),
    browse: () => window.openbot.hostAdmin.chooseHarnessFolder(),
    hostFolders: () => {
      const current = servers.activeServer();
      if (current?.kind !== "remote" || !servers.activeServerSupportsCapability(AGENT_FOLDERS_CAPABILITY)) {
        return undefined;
      }
      const serverId = current.id;
      return (agentId, path) => window.openbot.agent.browseAgentFolders({ agentId, path }, serverId);
    },
  };
}
