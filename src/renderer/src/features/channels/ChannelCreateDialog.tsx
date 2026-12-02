import type { ChannelDraft } from "@openbot/contracts/ipc";
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  Dialog,
  ErrorReference,
  Field,
  Hash,
  IconButton,
  Input,
  LabelTooltip,
  LabelTooltipTrigger,
  Search,
  SlidingTabs,
  UsersRound,
  X,
} from "@openbot/ui";
import { createScrollFades } from "@openbot/ui/components/createScrollFades";
import { ChannelMemberRow } from "@openbot/ui/features/channels/ChannelMemberRow";
import { HostFolderPicker } from "@openbot/ui/features/conversation/HostFolderPicker";
import { useText } from "@openbot/ui/text";
import { createEffect, createSignal, createStore, For, onSettled, Show, snapshot } from "solid-js";
import { ChannelProjectFields } from "./ChannelProjectFields";
import type { ChannelProjectPort } from "./channel-project-flow";
import { createChannelProject } from "./channel-project-state";
import { useChannels } from "./channels-context";
import { emptyChannelDraft, matchesAgentSearch, toggleChannelMember } from "./channels-draft";

/**
 * Creation asks for the two things that cannot be guessed - a name and the agents - and leaves the
 * purpose and the lead to Channel settings. The lead is the first selected member until settings
 * changes it. Create is the one button here: unlike settings, there is nothing to save into until
 * the channel exists.
 *
 * With a host that has the V5 harness (`harness-project-v1`), a second kind, V5 Team, makes a project
 * channel: the folder, the four V5 Leads and the harness project in one step. The plain kind is
 * unchanged.
 */
export function ChannelCreateDialog(props: { project?: ChannelProjectPort | undefined }) {
  const channels = useChannels();
  const { t, sourceText } = useText();
  const agentList = channels.agents;
  const channelId = crypto.randomUUID();
  const [draft, setDraft] = createStore<ChannelDraft>(emptyChannelDraft());
  const [view, setView] = createStore({ search: "" });
  const [kind, setKind] = createSignal<"plain" | "v5">("plain");
  const project = createChannelProject({
    port: () => props.project,
    channels,
    channelId,
    name: () => draft.name,
    active: () => kind() === "v5",
  });
  const filtered = () => agentList().filter((agent) => matchesAgentSearch(agent, view.search));
  // `.t-resize` tweens between two explicit heights, so the list gets its measured content height
  // after every filter change. The stylesheet's `max-height` still caps how tall it can grow.
  let listBody: HTMLDivElement | undefined;
  const [listHeight, setListHeight] = createSignal<string>();
  const listFades = createScrollFades();
  onSettled(() => listFades.stop);
  createEffect(
    () => filtered(),
    () => {
      const height = listBody?.getBoundingClientRect().height;
      if (height) setListHeight(`${height}px`);
      // A filter changes what overflows without always changing the element's own height, which
      // is the one case the bound resize observer cannot see.
      listFades.remeasure();
    },
  );
  const toggle = (agentId: string, checked: boolean) =>
    setDraft((state) => {
      toggleChannelMember(state, agentId, checked);
    });
  const error = () => (kind() === "v5" ? project.error() : null) ?? channels.state.error;
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) channels.closeEditor();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay class="channel-dialog-backdrop">
          <Dialog.Content class="channel-create-dialog">
            <header class="channel-dialog-header">
              <Dialog.Title>{t("sidebar.new.channel")}</Dialog.Title>
              <IconButton label={t("channel.create.close")} variant="ghost" onClick={channels.closeEditor}>
                <X />
              </IconButton>
            </header>
            <form
              class="channel-create-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (kind() === "v5") {
                  void project.submit();
                  return;
                }
                void channels.command({
                  type: "save",
                  operationId: crypto.randomUUID(),
                  channelId,
                  draft: snapshot(draft),
                });
              }}
            >
              <Show when={project.offered()}>
                <SlidingTabs.Root
                  value={kind()}
                  onChange={(value) => setKind(value === "v5" ? "v5" : "plain")}
                  class="channel-project-tabs channel-create-kind"
                >
                  <SlidingTabs.List aria-label={t("channel.create.kind")}>
                    <SlidingTabs.Trigger value="plain">
                      <Hash aria-hidden="true" />
                      {t("channel.create.kind.plain")}
                    </SlidingTabs.Trigger>
                    <LabelTooltip content={t("channel.create.kind.v5Tooltip")}>
                      <LabelTooltipTrigger as={SlidingTabs.Trigger} value="v5">
                        <UsersRound aria-hidden="true" />
                        {t("channel.create.kind.v5")}
                      </LabelTooltipTrigger>
                    </LabelTooltip>
                  </SlidingTabs.List>
                </SlidingTabs.Root>
              </Show>
              <Show when={error()}>
                {(message) => (
                  <Alert tone="danger" role="alert">
                    <AlertDescription>
                      {sourceText(message())}
                      <Show when={kind() === "plain"}>
                        <ErrorReference reference={channels.state.errorReference} />
                      </Show>
                    </AlertDescription>
                  </Alert>
                )}
              </Show>
              <Field label={t("channel.form.name")}>
                <Input
                  size="lg"
                  placeholder={t("channel.form.namePlaceholder")}
                  required
                  value={draft.name}
                  onValueChange={(name) =>
                    setDraft((state) => {
                      state.name = name;
                    })
                  }
                />
              </Field>
              <Show
                when={kind() === "v5"}
                fallback={
                  <fieldset class="channel-picker">
                    <legend>{t("channel.create.addAgents")}</legend>
                    <label class="search-field channel-member-search">
                      <span class="sr-only">{t("channel.create.searchAgents")}</span>
                      <Search class="channel-search-icon" aria-hidden="true" />
                      <Input
                        type="search"
                        aria-label={t("channel.create.searchAgents")}
                        placeholder={t("channel.create.searchAgents")}
                        value={view.search}
                        onValueChange={(search) =>
                          setView((state) => {
                            state.search = search;
                          })
                        }
                      />
                    </label>
                    <div
                      ref={listFades.bind}
                      class={["channel-picker-list t-resize", listFades.classes()]}
                      style={{ height: listHeight() }}
                      onScroll={listFades.measure}
                    >
                      <div ref={listBody} class="channel-picker-body">
                        <For each={filtered()}>
                          {(agent) => (
                            // The label stays the outer element, so pointing anywhere on the row
                            // selects the agent, and the row still names the checkbox it holds.
                            <label class="channel-picker-entry" for={`channel-member-${agent.id}`}>
                              <ChannelMemberRow
                                agent={agent}
                                fallbackName={agent.name}
                                description={agent.description}
                                leading={
                                  <Checkbox
                                    id={`channel-member-${agent.id}`}
                                    checked={draft.members.some((member) => member.agentId === agent.id)}
                                    onChange={(event) => toggle(agent.id, event.currentTarget.checked)}
                                  />
                                }
                              />
                            </label>
                          )}
                        </For>
                        <Show when={!filtered().length}>
                          <div class="channel-picker-empty">
                            <Show when={!agentList().length}>
                              <UsersRound aria-hidden="true" />
                            </Show>
                            <p>{agentList().length ? t("channel.create.noMatches") : t("sidebar.empty.noAgents")}</p>
                            <Show when={!agentList().length}>
                              <span>{t("channel.create.noAgentsHint")}</span>
                            </Show>
                          </div>
                        </Show>
                      </div>
                    </div>
                  </fieldset>
                }
              >
                <div class="channel-project-body">
                  <ChannelProjectFields
                    mode={project.mode()}
                    onMode={project.setMode}
                    path={project.path()}
                    onPath={project.setPath}
                    onBrowse={project.canBrowse() ? () => project.browse() : undefined}
                    checking={project.checking()}
                    inspection={project.inspection()}
                    chosen={project.chosen()}
                    onChoose={project.choose}
                    extras={project.extraOffered() ? project.extras() : []}
                    onAddExtra={
                      project.extraOffered() && project.canBrowse() ? () => project.browse("extra") : undefined
                    }
                    onRemoveExtra={project.removeExtra}
                    leads={project.leads()}
                  />
                </div>
              </Show>
              <footer class="channel-editor-footer">
                <Show
                  when={kind() === "v5"}
                  fallback={
                    <Button
                      type="submit"
                      disabled={channels.state.pending || !draft.name.trim() || !draft.members.length}
                    >
                      {t("common.create")}
                    </Button>
                  }
                >
                  <Button type="submit" disabled={!project.canSubmit()}>
                    {project.submitLabel()}
                  </Button>
                </Show>
              </footer>
            </form>
            {/* Inside this dialog's content, so a click in the browser does not dismiss the dialog under it. */}
            <HostFolderPicker
              request={project.hostPick()}
              browse={project.browseHost}
              onDone={project.finishHostPick}
            />
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
