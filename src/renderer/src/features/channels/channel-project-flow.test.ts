import type { ChannelCommand } from "@openbot/contracts/ipc";
import type {
  HarnessProjectInspection,
  HarnessProjectRegistration,
  HarnessProjectState,
} from "@openbot/contracts/team-protocol/harness-project-v1";
import { describe, expect, it, vi } from "vitest";
import {
  type ChannelProjectChannels,
  type ChannelProjectPort,
  resumableChannel,
  startChannelProject,
  v5LeadIds,
} from "./channel-project-flow";

const STATE: HarnessProjectState = {
  available: true,
  leads: { product: "p", design: "d", engineering: "e", quality: "q" },
  projects: [],
};

function registration(overrides: Partial<HarnessProjectRegistration> = {}): HarnessProjectRegistration {
  return {
    slug: "shop",
    repo: "/srv/shop",
    repos: ["/srv/shop/api", "/srv/shop/web"],
    check: "auto",
    created: true,
    channelId: "c-1",
    channelName: "Shop · V5",
    instructions: "Kênh của project Shop",
    kickoff: "Project Onboarding cho Shop",
    ...overrides,
  };
}

function harness(answer: HarnessProjectRegistration) {
  const register = vi.fn(async () => answer);
  const port: ChannelProjectPort = {
    offered: () => true,
    canBrowse: () => false,
    state: async () => STATE,
    inspect: async () => {
      throw new Error("not used");
    },
    register,
    browse: async () => null,
    hostFolders: () => undefined,
  };
  return { port, register };
}

function channels(existing: string[] = []) {
  const commands: ChannelCommand[] = [];
  const opened: string[] = [];
  const api: ChannelProjectChannels = {
    state: { channels: existing.map((id) => ({ id })) },
    command: async (input) => {
      commands.push(input);
      return true;
    },
    send: async (input) => {
      commands.push(input);
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: a test double needs only the channel id of the send result.
      return { channel: { id: input.channelId } } as never;
    },
    perform: async (action) => {
      await action();
      return true;
    },
    open: async (id) => {
      opened.push(id);
    },
    isolationSupported: () => true,
  };
  return { api, commands, opened };
}

describe("V5 project flow", () => {
  it("offers V5 Team only with the four Leads on this server (AC-003)", () => {
    expect(v5LeadIds(STATE, new Set(["p", "d", "e", "q", "x"]))).toEqual(["p", "d", "e", "q"]);
    expect(v5LeadIds(STATE, new Set(["p", "d", "e"]))).toBeNull();
    expect(v5LeadIds({ ...STATE, available: false }, new Set(["p", "d", "e", "q"]))).toBeNull();
  });

  it("reopens a registered project's channel that still exists (AC-008)", () => {
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: resumableChannel reads only `registered`.
    const inspection = { registered: { channelId: "c-old" } } as HarnessProjectInspection;
    expect(resumableChannel(inspection, [{ id: "c-old" }])).toBe("c-old");
    expect(resumableChannel(inspection, [{ id: "other" }])).toBeNull();
  });

  it("registers the chosen repositories, makes the channel with the Leads and sends one kickoff (AC-004, AC-011)", async () => {
    const { port, register } = harness(registration());
    const { api, commands } = channels();
    const result = await startChannelProject({
      port,
      channels: api,
      leads: ["p", "d", "e", "q"],
      input: { name: "Shop", mode: "existing", path: "/srv/shop", repos: ["api", "web"] },
      channelId: "c-1",
    });
    expect(result).toEqual({ channelId: "c-1", created: true });
    expect(register).toHaveBeenCalledWith({
      name: "Shop",
      mode: "existing",
      path: "/srv/shop",
      repos: ["api", "web"],
      channelId: "c-1",
    });
    expect(commands.map((command) => command.type)).toEqual(["save", "send"]);
    const save = commands[0];
    if (save?.type !== "save") throw new Error("the first command is not a save");
    expect(save.draft).toMatchObject({
      name: "Shop · V5",
      leadAgentId: "p",
      isolated: true,
      members: [{ agentId: "p" }, { agentId: "d" }, { agentId: "e" }, { agentId: "q" }],
    });
    const send = commands[1];
    if (send?.type !== "send") throw new Error("the second command is not a send");
    expect(send).toMatchObject({ channelId: "c-1", recipientAgentId: "p", text: "Project Onboarding cho Shop" });
  });

  it("opens the bound channel and sends nothing when it exists already (AC-009)", async () => {
    const { port } = harness(registration({ channelId: "c-old", created: false }));
    const { api, commands, opened } = channels(["c-old"]);
    const result = await startChannelProject({
      port,
      channels: api,
      leads: ["p", "d", "e", "q"],
      input: { name: "Shop", mode: "existing", path: "/srv/shop" },
      channelId: "c-new",
    });
    expect(result).toEqual({ channelId: "c-old", created: false });
    expect(commands).toEqual([]);
    expect(opened).toEqual(["c-old"]);
  });
});
