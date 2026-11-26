// The Start button of an empty V5 channel (CR-CP-002, AC-012): a channel bound to a registered V5
// project whose kickoff was never sent (made by `/init-project`, or a kickoff that failed, F-08) sends
// it with one press, to the channel lead. The host builds the text; an older host sends none, and the
// button is then not shown.

import type { ChannelPage } from "@openbot/contracts/ipc";
import type { HarnessProjectSummary } from "@openbot/contracts/team-protocol/harness-project-v1";
import { Button, LabelTooltip, LabelTooltipTrigger, LoaderCircle, Search, Sparkles } from "@openbot/ui";
import { useText } from "@openbot/ui/text";
import { createEffect, createSignal, Show } from "solid-js";
import { type ChannelProjectPort, kickoffInFlight } from "./channel-project-flow";
import { useChannels } from "./channels-context";

export function ChannelProjectStart(props: {
  channel: ChannelPage["channel"];
  port: ChannelProjectPort;
  ready: () => boolean;
}) {
  const channels = useChannels();
  const { t } = useText();
  const [project, setProject] = createSignal<HarnessProjectSummary | null>(null);
  const [pressed, setPressed] = createSignal(false);
  // Also while the New channel flow sends the same kickoff (F-1).
  const sending = () => pressed() || kickoffInFlight(props.channel.id);
  // One id for every press, so a retry after a lost answer is the same command, not a second kickoff (F-2).
  const operationId = crypto.randomUUID();
  // The harness state of the host, read once per channel; a failed read shows no button. An answer that
  // comes after the user lost V5 Team, or after another channel opened, is dropped (F-3).
  createEffect(
    () => (props.port.offered() ? props.channel.id : null),
    (channelId) => {
      setProject(null);
      if (!channelId) return;
      let live = true;
      void props.port.state().then(
        (state) => {
          if (live) setProject(state.projects.find((row) => row.channelId === channelId && row.kickoff) ?? null);
        },
        () => {
          if (live) setProject(null);
        },
      );
      return () => {
        live = false;
      };
    },
  );
  const discovery = () => project()?.mode === "new";
  const recipient = () => props.channel.leadAgentId;
  const start = async () => {
    const current = project();
    const kickoff = current?.kickoff;
    if (!kickoff || sending() || !props.ready()) return;
    setPressed(true);
    // A refused send shows as the channel's error and the button comes back. A sent one stays disabled:
    // the first message replaces the empty screen once the page refreshes (F-2).
    const sent = await channels.perform(async () => {
      await channels.send({
        type: "send",
        operationId,
        channelId: props.channel.id,
        text: kickoff,
        recipientAgentId: recipient(),
        replyToMessageId: null,
        attachmentDraftIds: [],
      });
    });
    if (!sent) setPressed(false);
  };
  return (
    <Show when={project() && !props.channel.archived}>
      <LabelTooltip
        content={t(discovery() ? "channel.project.startDiscoveryTooltip" : "channel.project.startOnboardingTooltip")}
      >
        <LabelTooltipTrigger
          as={Button}
          type="button"
          size="lg"
          class="channel-project-start"
          disabled={sending() || !props.ready()}
          onClick={() => void start()}
        >
          <Show when={!sending()} fallback={<LoaderCircle aria-hidden="true" class="channel-project-spin" />}>
            {discovery() ? <Sparkles aria-hidden="true" /> : <Search aria-hidden="true" />}
          </Show>
          {t(discovery() ? "channel.project.startDiscovery" : "channel.project.startOnboarding")}
        </LabelTooltipTrigger>
      </LabelTooltip>
    </Show>
  );
}
