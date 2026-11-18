import type { OpenBotDesktopApi } from "@openbot/contracts/ipc";
import {
  PROJECT_MEMORY_CAPABILITY,
  type ProjectMemoryChange,
  type ProjectMemoryDetail,
  type ProjectMemoryItem,
  type ProjectMemoryList,
  type ProjectMemoryQuery,
} from "@openbot/contracts/team-protocol/project-memory-v1";
import { toast } from "@openbot/ui";
import { ProjectMemoryDetailPanel } from "@openbot/ui/features/servers/ProjectMemoryDetail";
import {
  ProjectMemoryCorrectDialog,
  type ProjectMemoryCorrection,
  ProjectMemoryDisableDialog,
} from "@openbot/ui/features/servers/ProjectMemoryDialogs";
import { ProjectMemoryListPanel } from "@openbot/ui/features/servers/ProjectMemoryList";
import { compactQuery } from "@openbot/ui/features/servers/project-memory-view";
import { useText } from "@openbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createEffect, createStore, Match, Show, Switch, untrack } from "solid-js";
import { serverSupportsCapability } from "./server-capabilities";
import type { ServerSettingsSectionHost } from "./server-settings-section";

/** The memory calls of one server's host. The desktop reaches them through main. */
export type HostProjectMemoryCalls = Pick<
  OpenBotDesktopApi["hostAdmin"],
  "listProjectMemory" | "getProjectMemory" | "changeProjectMemory"
>;

export interface ServerProjectMemoryOptions {
  /** The calls of a client with no `window.openbot`, such as the web client. */
  calls?: HostProjectMemoryCalls;
}

interface MemoryState {
  query: ProjectMemoryQuery;
  list: ProjectMemoryList | null;
  loading: boolean;
  error: string | null;
  detail: ProjectMemoryDetail | null;
  dialog: { kind: "correct" | "disable"; item: ProjectMemoryItem } | null;
  busy: boolean;
}

const EMPTY: MemoryState = {
  query: { state: "current" },
  list: null,
  loading: false,
  error: null,
  detail: null,
  dialog: null,
  busy: false,
};

export interface ServerProjectMemorySection {
  /** True for the owner of a host that serves `project-memory-v1`, and on this computer's host. */
  available: () => boolean;
  Panel: () => JSX.Element;
  resetForServer(): void;
}

/** Server Settings > Project Memory: the harness Native Memory, read first; the owner corrects it. */
export function createServerProjectMemorySection(
  host: ServerSettingsSectionHost,
  visible: () => boolean,
): ServerProjectMemorySection {
  const { t, errorMessage } = useText();
  const { props, configured, actionsAvailable } = host;
  const calls = (): HostProjectMemoryCalls => props.projectMemory?.calls ?? window.openbot.hostAdmin;
  const [state, setState] = createStore<MemoryState>({ ...EMPTY });
  /** Bumped for each read, so an answer for an earlier server or filter is dropped. */
  let generation = 0;

  const available = () =>
    Boolean(props.projectMemory) &&
    configured() &&
    actionsAvailable() &&
    (props.server.kind === "local" ||
      (props.server.role === "owner" && serverSupportsCapability(props.server, PROJECT_MEMORY_CAPABILITY)));

  function load(append = false): void {
    const serverId = props.server.id;
    const current = ++generation;
    const query = compactQuery({ ...state.query, ...(append ? { offset: state.list?.items.length ?? 0 } : {}) });
    setState((draft) => {
      draft.loading = true;
      draft.error = null;
    });
    calls()
      .listProjectMemory(query, serverId)
      .then(
        (list) => {
          if (current !== generation) return;
          setState((draft) => {
            draft.list = append && draft.list ? { ...list, items: [...draft.list.items, ...list.items] } : list;
            draft.loading = false;
          });
        },
        (error: unknown) => {
          if (current !== generation) return;
          setState((draft) => {
            draft.loading = false;
            draft.error = errorMessage(error, t("server.projectMemory.loadFailed"));
          });
        },
      );
  }

  /** Bumped for each detail read, so only the item opened last shows. */
  let opening = 0;

  async function open(id: string): Promise<void> {
    const serverId = props.server.id;
    const current = ++opening;
    try {
      const detail = await calls().getProjectMemory(id, serverId);
      if (current === opening && serverId === props.server.id)
        setState((draft) => {
          draft.detail = detail;
        });
    } catch (error) {
      toast.error(errorMessage(error, t("server.projectMemory.loadFailed")));
    }
  }

  /** One change, then the item and the list are read again so the new version and counts show. */
  async function change(next: ProjectMemoryChange, done: string): Promise<void> {
    setState((draft) => {
      draft.busy = true;
    });
    try {
      const result = await calls().changeProjectMemory(next, props.server.id);
      toast.success(done);
      setState((draft) => {
        draft.dialog = null;
      });
      load();
      await open(result.id);
    } catch (error) {
      // A 409 means the item changed meanwhile or a pinned rule refused it: show it and read again.
      toast.error(errorMessage(error, t("server.projectMemory.loadFailed")));
      await open(next.id);
    } finally {
      setState((draft) => {
        draft.busy = false;
      });
    }
  }

  createEffect(
    () => (props.open && visible() && available() ? props.server.id : null),
    (serverId) => {
      if (serverId) untrack(() => load());
    },
  );

  function Panel() {
    const item = () => state.dialog?.item;
    return (
      <>
        <Switch>
          <Match when={state.detail}>
            {(detail) => (
              <ProjectMemoryDetailPanel
                detail={detail()}
                busy={state.busy}
                onBack={() =>
                  setState((draft) => {
                    draft.detail = null;
                  })
                }
                onConfirm={(target) =>
                  void change(
                    { op: "confirm", id: target.id, expected_version: target.version },
                    t("server.projectMemory.confirmed"),
                  )
                }
                onCorrect={(target) =>
                  setState((draft) => {
                    draft.dialog = { kind: "correct", item: target };
                  })
                }
                onDisable={(target) =>
                  setState((draft) => {
                    draft.dialog = { kind: "disable", item: target };
                  })
                }
              />
            )}
          </Match>
          <Match when={!state.detail}>
            <ProjectMemoryListPanel
              list={state.list}
              query={state.query}
              loading={state.loading}
              error={state.error}
              menuMount={host.menuMount()}
              onQuery={(query) => {
                setState((draft) => {
                  draft.query = query;
                });
                load();
              }}
              onOpen={(id) => void open(id)}
              onMore={() => load(true)}
            />
          </Match>
        </Switch>
        <Show when={state.dialog?.kind === "correct" && item()}>
          {(target) => (
            <ProjectMemoryCorrectDialog
              item={target()}
              busy={state.busy}
              menuMount={host.menuMount()}
              onClose={() =>
                setState((draft) => {
                  draft.dialog = null;
                })
              }
              onSave={(form: ProjectMemoryCorrection) =>
                void change(
                  { op: "correct", id: target().id, expected_version: target().version, ...form },
                  t("server.projectMemory.corrected"),
                )
              }
            />
          )}
        </Show>
        <Show when={state.dialog?.kind === "disable" && item()}>
          {(target) => (
            <ProjectMemoryDisableDialog
              item={target()}
              busy={state.busy}
              onClose={() =>
                setState((draft) => {
                  draft.dialog = null;
                })
              }
              onSave={(reason, mergeInto) =>
                void change(
                  {
                    op: "disable",
                    id: target().id,
                    expected_version: target().version,
                    reason,
                    ...(mergeInto ? { replaced_by_key: mergeInto } : {}),
                  },
                  t("server.projectMemory.disabled"),
                )
              }
            />
          )}
        </Show>
      </>
    );
  }

  return {
    available,
    Panel,
    resetForServer() {
      generation++;
      opening++;
      setState(() => ({ ...EMPTY }));
    },
  };
}
