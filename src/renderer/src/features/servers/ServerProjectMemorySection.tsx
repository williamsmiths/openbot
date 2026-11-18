import type { OpenBotDesktopApi } from "@openbot/contracts/ipc";
import {
  PROJECT_MEMORY_CAPABILITY,
  type ProjectMemoryChange,
  type ProjectMemoryDetail,
  type ProjectMemoryItem,
} from "@openbot/contracts/team-protocol/project-memory-v1";
import { toast } from "@openbot/ui";
import { ProjectMemoryBrowser } from "@openbot/ui/features/servers/ProjectMemoryBrowser";
import {
  ProjectMemoryCorrectDialog,
  type ProjectMemoryCorrection,
  ProjectMemoryDisableDialog,
} from "@openbot/ui/features/servers/ProjectMemoryDialogs";
import { useText } from "@openbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createEffect, createStore, Show, untrack } from "solid-js";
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

/** The harness answers 100 items a page; the screen reads at most this many, then says so. */
const MAX_ITEMS = 2000;

interface MemoryState {
  /** Every version of every item the owner can see, or null before the first read. */
  items: ProjectMemoryItem[] | null;
  /** The number the harness has; more than `items.length` when the read stopped at MAX_ITEMS. */
  total: number;
  loading: boolean;
  error: string | null;
  detail: ProjectMemoryDetail | null;
  dialog: { kind: "correct" | "disable"; item: ProjectMemoryItem } | null;
  busy: boolean;
}

const EMPTY: MemoryState = {
  items: null,
  total: 0,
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

/**
 * Server Settings > Project Memory: what the harness agents remember, read first. The section reads
 * all memory once and filters it here, so a switch of project, agent or view needs no new read.
 */
export function createServerProjectMemorySection(
  host: ServerSettingsSectionHost,
  visible: () => boolean,
): ServerProjectMemorySection {
  const { t, errorMessage } = useText();
  const { props, configured, actionsAvailable } = host;
  const calls = (): HostProjectMemoryCalls => props.projectMemory?.calls ?? window.openbot.hostAdmin;
  const [state, setState] = createStore<MemoryState>({ ...EMPTY });
  /** Bumped for each read, so an answer for an earlier server or read is dropped. */
  let generation = 0;
  /** Bumped for each detail read, so only the item opened last shows. */
  let opening = 0;

  const available = () =>
    Boolean(props.projectMemory) &&
    configured() &&
    actionsAvailable() &&
    (props.server.kind === "local" ||
      (props.server.role === "owner" && serverSupportsCapability(props.server, PROJECT_MEMORY_CAPABILITY)));

  async function load(): Promise<void> {
    const serverId = props.server.id;
    const current = ++generation;
    setState((draft) => {
      draft.loading = true;
      draft.error = null;
    });
    try {
      const items: ProjectMemoryItem[] = [];
      let total = 0;
      do {
        const page = await calls().listProjectMemory({ state: "all", offset: items.length }, serverId);
        if (current !== generation) return;
        total = page.total;
        items.push(...page.items);
        if (!page.items.length) break;
      } while (items.length < total && items.length < MAX_ITEMS);
      setState((draft) => {
        draft.items = items;
        draft.total = total;
        draft.loading = false;
      });
    } catch (error) {
      if (current !== generation) return;
      setState((draft) => {
        draft.loading = false;
        draft.error = errorMessage(error, t("server.projectMemory.loadFailed"));
      });
    }
  }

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

  function close(): void {
    opening++;
    setState((draft) => {
      draft.detail = null;
    });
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
      void load();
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
      if (serverId) untrack(() => void load());
    },
  );

  function Panel() {
    const target = () => state.dialog?.item;
    const closeDialog = () =>
      setState((draft) => {
        draft.dialog = null;
      });
    return (
      <>
        <ProjectMemoryBrowser
          items={state.items}
          total={state.total}
          loading={state.loading}
          error={state.error}
          detail={state.detail}
          busy={state.busy}
          menuMount={host.menuMount()}
          onOpen={(id) => void open(id)}
          onClose={close}
          onRetry={() => void load()}
          onConfirm={(item) =>
            void change(
              { op: "confirm", id: item.id, expected_version: item.version },
              t("server.projectMemory.confirmed"),
            )
          }
          onCorrect={(item) =>
            setState((draft) => {
              draft.dialog = { kind: "correct", item };
            })
          }
          onDisable={(item) =>
            setState((draft) => {
              draft.dialog = { kind: "disable", item };
            })
          }
        />
        <Show when={state.dialog?.kind === "correct" && target()}>
          {(item) => (
            <ProjectMemoryCorrectDialog
              item={item()}
              busy={state.busy}
              menuMount={host.menuMount()}
              onClose={closeDialog}
              onSave={(form: ProjectMemoryCorrection) =>
                void change(
                  { op: "correct", id: item().id, expected_version: item().version, ...form },
                  t("server.projectMemory.corrected"),
                )
              }
            />
          )}
        </Show>
        <Show when={state.dialog?.kind === "disable" && target()}>
          {(item) => (
            <ProjectMemoryDisableDialog
              item={item()}
              busy={state.busy}
              onClose={closeDialog}
              onSave={(reason, mergeInto) =>
                void change(
                  {
                    op: "disable",
                    id: item().id,
                    expected_version: item().version,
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
