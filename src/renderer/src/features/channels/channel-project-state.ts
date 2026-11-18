// The V5 Team state of the New channel dialog: the harness state of the active host, the live check of
// the folder, the repositories the owner keeps, and the submit (spec
// plans/261118-channel-project-init/spec.md).

import type {
  HarnessProjectInspection,
  HarnessProjectMode,
  HarnessProjectState,
} from "@openbot/contracts/team-protocol/harness-project-v1";
import type { AgentProfile } from "@openbot/ui/data";
import type { HostFolderPick } from "@openbot/ui/features/conversation/HostFolderPicker";
import { useText } from "@openbot/ui/text";
import { createEffect, createSignal } from "solid-js";
import {
  type ChannelProjectChannels,
  type ChannelProjectPort,
  type ChannelProjectStep,
  ChannelProjectStopped,
  resumableChannel,
  startChannelProject,
  v5LeadIds,
} from "./channel-project-flow";

const CHECK_DELAY_MS = 350;

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function createChannelProject(options: {
  port: () => ChannelProjectPort | undefined;
  channels: ChannelProjectChannels & { agents: () => readonly AgentProfile[]; closeEditor: () => void };
  channelId: string;
  name: () => string;
  /** V5 Team is the chosen kind: only then is the folder checked. */
  active: () => boolean;
}) {
  const { t } = useText();
  const [harness, setHarness] = createSignal<HarnessProjectState | null>(null);
  const [mode, setMode] = createSignal<HarnessProjectMode>("existing");
  const [path, setPath] = createSignal("");
  const [inspection, setInspection] = createSignal<HarnessProjectInspection | null>(null);
  const [checking, setChecking] = createSignal(false);
  /** Names unchecked by the owner; every other repository of the folder is kept (AC-011). */
  const [dropped, setDropped] = createSignal<readonly string[]>([]);
  const [step, setStep] = createSignal<ChannelProjectStep | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  let checkId = 0;

  const port = () => {
    const current = options.port();
    return current?.offered() ? current : undefined;
  };
  // The harness state of the host, read once the dialog opens: without it V5 Team is not offered.
  createEffect(
    () => port(),
    (current) => {
      setHarness(null);
      if (!current) return;
      void current.state().then(
        (state) => setHarness(state),
        () => setHarness(null),
      );
    },
  );
  const leadIds = () => v5LeadIds(harness(), new Set(options.channels.agents().map((agent) => agent.id)));
  const leads = (): AgentProfile[] => {
    const ids = leadIds() ?? [];
    const agents = options.channels.agents();
    return ids.flatMap((id) => agents.find((agent) => agent.id === id) ?? []);
  };
  const offered = () => port() !== undefined && leadIds() !== null;
  // A joined server lists its folders through one of its agents: the Product Lead, which is always there.
  const hostBrowse = () => {
    const list = port()?.hostFolders();
    const lead = leadIds()?.[0];
    return list && lead ? (folder: string | null) => list(lead, folder) : undefined;
  };
  const [hostPick, setHostPick] = createSignal<HostFolderPick | null>(null);

  createEffect(
    () => ({ active: options.active() && offered(), name: options.name().trim(), mode: mode(), path: path().trim() }),
    (input) => {
      const current = port();
      checkId += 1;
      if (!input.active || !current || !input.name) {
        setInspection(null);
        setChecking(false);
        return;
      }
      const id = checkId;
      setChecking(true);
      const timer = setTimeout(() => {
        void current.inspect({ name: input.name, mode: input.mode, ...(input.path ? { path: input.path } : {}) }).then(
          (result) => {
            if (id !== checkId) return;
            setInspection(result);
            setDropped([]);
            setError(null);
            setChecking(false);
          },
          (failure) => {
            if (id !== checkId) return;
            setInspection(null);
            setError(errorText(failure));
            setChecking(false);
          },
        );
      }, CHECK_DELAY_MS);
      return () => clearTimeout(timer);
    },
  );

  const chosen = (): string[] => {
    const result = inspection();
    if (!result?.multi) return [];
    return result.repos.map((repo) => repo.name).filter((name) => !dropped().includes(name));
  };
  const resumable = () => resumableChannel(inspection(), options.channels.state.channels);
  const ready = () => {
    const result = inspection();
    if (!result || checking() || step() || !options.name().trim() || !leadIds()) return false;
    if (resumable()) return true;
    // A registered project whose channel is gone (never made, or deleted) finishes with Create: the
    // host keeps its folder and repositories and binds the new channel (REV-CP-001 F-02, AC-009).
    if (result.registered) return !result.problem && Boolean(result.folder);
    return !result.problem && (!result.multi || chosen().length > 0);
  };

  async function submit() {
    const current = port();
    const ids = leadIds();
    const result = inspection();
    if (!current || !ids || !result || !ready()) return;
    setError(null);
    const resume = resumable();
    if (resume) {
      // Registered and its channel exists: open it; nothing runs again, no second onboarding (AC-008).
      await options.channels.open(resume);
      return;
    }
    const keep = chosen();
    try {
      await startChannelProject({
        port: current,
        channels: options.channels,
        leads: ids,
        input: {
          name: options.name().trim(),
          mode: mode(),
          ...(path().trim() ? { path: path().trim() } : {}),
          ...(result.multi ? { repos: keep } : {}),
        },
        channelId: options.channelId,
        onStep: setStep,
      });
    } catch (failure) {
      // The channel step shows its own error through the controller.
      if (!(failure instanceof ChannelProjectStopped)) setError(errorText(failure));
    } finally {
      setStep(null);
    }
  }

  return {
    offered,
    leads,
    mode,
    setMode: (next: HarnessProjectMode) => {
      setError(null);
      setMode(next);
    },
    path,
    setPath: (next: string) => {
      setError(null);
      setPath(next);
    },
    canBrowse: () => port()?.canBrowse() === true || hostBrowse() !== undefined,
    browse: () => {
      const current = port();
      if (current?.canBrowse()) {
        void current.browse().then((picked) => {
          if (picked) setPath(picked);
        });
        return;
      }
      if (!hostBrowse()) return;
      setHostPick({
        mode: "locate",
        agentName: "",
        start: path().trim() || null,
        title: t("channel.project.chooseFolder"),
      });
    },
    hostPick,
    browseHost: (folder: string | null) => {
      const list = hostBrowse();
      if (!list) return Promise.reject(new Error(t("agentSettings.folders.browse.failed")));
      return list(folder);
    },
    finishHostPick: (picked: string | null) => {
      setHostPick(null);
      if (picked) {
        setError(null);
        setPath(picked);
      }
    },
    checking,
    inspection,
    chosen,
    choose: (name: string, checked: boolean) =>
      setDropped((list) => (checked ? list.filter((item) => item !== name) : [...list, name])),
    error,
    canSubmit: ready,
    submitLabel: () => {
      const current = step();
      if (current === "register") return t("channel.project.step.register");
      if (current === "channel") return t("channel.project.step.channel");
      if (current === "kickoff") return t("channel.project.step.kickoff");
      return resumable() ? t("channel.project.open") : t("common.create");
    },
    submit,
  };
}
