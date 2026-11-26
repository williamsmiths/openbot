/**
 * The folder picker for an agent on another computer. The native picker shows only this computer, so
 * this dialog lists the folders of the host one folder at a time, as Finder's icon view does: a grid of
 * folders, a path bar, a step up, the home folder and the disks. One click selects a folder; a click on
 * the selected folder (so a double click, a second tap, or a screen reader's second activation) or Enter
 * opens it. The choose button takes the selected folder, else the open one. Files and hidden folders
 * are not in the list.
 */

import { type AgentFolderBrowse, agentFolderName } from "@openbot/contracts/ipc";
import { ArrowUp, Button, ChevronRight, Dialog, Folder, HardDrive, IconButton, X } from "@openbot/ui";
import { createEffect, createSignal, For, Show } from "solid-js";
import { useText } from "../../text";
import { HostFolderGlyph } from "./HostFolderGlyph";
import { hostFolderSteps } from "./host-folder-path";

/** What the picked folder is for. Locate puts it in the place of a folder that is gone. */
export type HostFolderPickMode = "add" | "exclude" | "locate";

export interface HostFolderPick {
  mode: HostFolderPickMode;
  agentName: string;
  /** The folder to open first. Null, or a folder that the host cannot open, opens the home folder. */
  start: string | null;
  /** Replaces the agent title, for a folder that is not for one agent. */
  title?: string;
}

export function HostFolderPicker(props: {
  /** The open request. Null closes the dialog. */
  request: HostFolderPick | null;
  /** Lists the folders in one host folder. Null lists the home folder. */
  browse: (path: string | null) => Promise<AgentFolderBrowse>;
  /** The picked folder, or null when the user closes the dialog. */
  onDone: (path: string | null) => void;
}) {
  const { t, errorMessage } = useText();
  const [listing, setListing] = createSignal<AgentFolderBrowse | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [selected, setSelected] = createSignal<string | null>(null);
  let request = 0;
  let grid: HTMLDivElement | undefined;
  /** Enter opened the folder: its first folder gets the focus, as the opened tile is gone. */
  let focusFirst = false;

  function open(path: string | null, fallbackHome: boolean, fromKeyboard = false): void {
    // Only an open from Enter moves the focus; a later click on a step or a place does not.
    focusFirst = fromKeyboard;
    const id = ++request;
    setSelected(null);
    setLoading(true);
    setError(null);
    props
      .browse(path)
      .then((next) => {
        if (id !== request) return;
        setListing(next);
        // A click on the old grid while this folder loaded selected a folder that is not here.
        setSelected(null);
        setLoading(false);
        if (focusFirst) {
          focusFirst = false;
          queueMicrotask(() => grid?.querySelector<HTMLElement>(".host-folder-tile")?.focus());
        }
      })
      .catch((failure: unknown) => {
        if (id !== request) return;
        // A start folder can be gone, such as the folder of a Locate. The home folder is the next place.
        if (fallbackHome && path !== null) return open(null, false);
        focusFirst = false;
        setLoading(false);
        setError(errorMessage(failure, t("agentSettings.folders.browse.failed")));
      });
  }

  // Each new request opens at its own start folder; the folder list of the request before goes.
  createEffect(
    () => props.request,
    (pick) => {
      setListing(null);
      setError(null);
      if (pick) open(pick.start, true);
      else ++request;
    },
  );

  const title = () => {
    const pick = props.request;
    if (!pick) return "";
    if (pick.title) return pick.title;
    return pick.mode === "exclude"
      ? t("dialog.chooseAgentExclusion", { agent: pick.agentName })
      : t("dialog.chooseAgentFolder", { agent: pick.agentName });
  };
  /** The folder the choose button takes: the selected one, else the open one. */
  const chosen = () => selected() ?? listing()?.path ?? null;
  const chooseLabel = () => {
    switch (props.request?.mode) {
      case "exclude":
        return t("agentSettings.folders.browse.exclude");
      case "locate":
        return t("agentSettings.folders.browse.locate");
      default:
        return t("agentSettings.folders.browse.add");
    }
  };

  return (
    <Dialog.Root
      open={props.request !== null}
      onOpenChange={(next) => {
        if (!next) props.onDone(null);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay class="custom-provider-backdrop provider-more-backdrop host-folder-picker-backdrop">
          <Dialog.Content as="section" class="custom-provider-dialog provider-more-dialog host-folder-picker">
            <header class="provider-more-header">
              <Dialog.Title as="h2" class="provider-more-title">
                {title()}
              </Dialog.Title>
              <IconButton label={t("common.close")} variant="ghost" onClick={() => props.onDone(null)}>
                <X />
              </IconButton>
            </header>
            <Show when={listing()}>
              {(place) => (
                <div class="host-folder-picker-bar">
                  <IconButton
                    label={
                      place().parentPath
                        ? t("agentSettings.folders.browse.parent", {
                            folder: agentFolderName(place().parentPath ?? ""),
                          })
                        : t("agentSettings.folders.browse.parent", { folder: place().path })
                    }
                    variant="outline"
                    disabled={!place().parentPath}
                    onClick={() => {
                      const parent = place().parentPath;
                      if (parent) open(parent, false);
                    }}
                  >
                    <ArrowUp />
                  </IconButton>
                  <nav
                    class="host-folder-picker-steps"
                    aria-label={t("agentSettings.folders.browse.path")}
                    title={place().path}
                  >
                    <For each={hostFolderSteps(place().path)} keyed={(step) => step.path}>
                      {(step, index) => (
                        <>
                          <Show when={index() > 0}>
                            <ChevronRight class="host-folder-picker-step-gap" aria-hidden="true" />
                          </Show>
                          <Button
                            variant="ghost"
                            size="xs"
                            class="host-folder-picker-step"
                            aria-current={step().path === place().path ? "location" : undefined}
                            onClick={() => open(step().path, false)}
                          >
                            {step().name}
                          </Button>
                        </>
                      )}
                    </For>
                  </nav>
                  <nav class="host-folder-picker-places" aria-label={t("agentSettings.folders.browse.places")}>
                    <Button variant="outline" size="xs" onClick={() => open(place().home, false)}>
                      <Folder aria-hidden="true" />
                      {t("agentSettings.folders.browse.home")}
                    </Button>
                    <For each={place().volumes} keyed={(volume) => volume.path}>
                      {(volume) => (
                        <Button variant="outline" size="xs" onClick={() => open(volume().path, false)}>
                          <HardDrive aria-hidden="true" />
                          {volume().name}
                        </Button>
                      )}
                    </For>
                  </nav>
                </div>
              )}
            </Show>
            <div
              ref={(element) => {
                grid = element;
              }}
              class="host-folder-picker-grid"
              aria-busy={loading() ? "true" : "false"}
            >
              <For each={listing()?.entries ?? []} keyed={(entry) => entry.path}>
                {(entry) => (
                  <Button
                    variant="ghost"
                    class="host-folder-tile"
                    aria-pressed={selected() === entry().path ? "true" : "false"}
                    title={entry().name}
                    onClick={() => {
                      if (loading()) return;
                      if (selected() === entry().path) open(entry().path, false);
                      else setSelected(entry().path);
                    }}
                    onKeyDown={(event: KeyboardEvent) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      if (loading()) return;
                      open(entry().path, false, true);
                    }}
                  >
                    <HostFolderGlyph />
                    <span class="host-folder-tile-name">{entry().name}</span>
                  </Button>
                )}
              </For>
              <Show when={listing()?.entries.length === 0}>
                <p class="host-folder-picker-note">{t("agentSettings.folders.browse.empty")}</p>
              </Show>
              <Show when={listing()?.truncated && listing()}>
                {(place) => (
                  <p class="host-folder-picker-note">
                    {t("agentSettings.folders.browse.truncated", { count: place().entries.length })}
                  </p>
                )}
              </Show>
              <Show when={error()}>{(message) => <p class="host-folder-picker-note">{message()}</p>}</Show>
            </div>
            <footer class="host-folder-picker-footer">
              <p class="host-folder-picker-choice" title={chosen() ?? ""}>
                {chosen()}
              </p>
              <Button variant="ghost" onClick={() => props.onDone(null)}>
                {t("common.cancel")}
              </Button>
              <Button
                disabled={loading() || !listing()}
                onClick={() => {
                  const path = chosen();
                  if (path) props.onDone(path);
                }}
              >
                {chooseLabel()}
              </Button>
            </footer>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
