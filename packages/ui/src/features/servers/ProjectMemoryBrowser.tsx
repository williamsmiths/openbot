import type { ProjectMemoryDetail, ProjectMemoryItem } from "@openbot/contracts/team-protocol/project-memory-v1";
import { Button, LayoutGrid, List, RotateCw, Skeleton, SlidingTabs, Text } from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, Match, Show, Switch } from "solid-js";
import { useText } from "../../text";
import { ProjectMemoryDetailPanel } from "./ProjectMemoryDetail";
import {
  ALL_PROJECTS,
  ProjectMemoryAgents,
  ProjectMemorySummary,
  ProjectMemoryToolbar,
  type ProjectOption,
} from "./ProjectMemoryFilters";
import { ProjectMemoryChangesView, ProjectMemoryItemsView, ProjectMemoryModelView } from "./ProjectMemoryViews";
import { type MemoryFilter, matchesFilter, matchesSearch, memoryAuthors, memorySummary } from "./project-memory-view";

type View = "model" | "items" | "changes";

export interface ProjectMemoryBrowserProps {
  /** Every version the owner can see, or null before the first read. */
  items: ProjectMemoryItem[] | null;
  total: number;
  loading: boolean;
  error: string | null;
  detail: ProjectMemoryDetail | null;
  busy: boolean;
  menuMount?: HTMLElement | undefined;
  onOpen: (id: string) => void;
  onClose: () => void;
  onRetry: () => void;
  onConfirm: (item: ProjectMemoryItem) => void;
  onCorrect: (item: ProjectMemoryItem) => void;
  onDisable: (item: ProjectMemoryItem) => void;
}

const projectOf = (item: ProjectMemoryItem) => item.project?.id ?? "global";

/**
 * Project Memory: pick a project and an agent, see what they know by kind, read it as the product
 * model, as a list or as changes, and open one item beside the list.
 */
export function ProjectMemoryBrowser(props: ProjectMemoryBrowserProps): JSX.Element {
  const { t } = useText();
  const [chosenProject, setProject] = createSignal<string | null>(null);
  const [agent, setAgent] = createSignal("");
  const [filter, setFilter] = createSignal<MemoryFilter>("all");
  const [search, setSearch] = createSignal("");
  const [view, setView] = createSignal<View>("model");

  /** One row per version id: a page boundary that moved during the read can return a row twice. */
  const all = createMemo(() => {
    const seen = new Set<string>();
    return (props.items ?? []).filter((item) => !seen.has(item.id) && seen.add(item.id));
  });
  const projects = createMemo((): ProjectOption[] => {
    const found = new Map<string, ProjectOption>();
    for (const item of all()) {
      if (!item.is_current) continue;
      const value = projectOf(item);
      const entry = found.get(value) ?? {
        value,
        label: item.project?.name ?? t("server.projectMemory.global"),
        count: 0,
      };
      entry.count += 1;
      found.set(value, entry);
    }
    return [...found.values()].sort(
      (a, b) => Number(a.value === "global") - Number(b.value === "global") || b.count - a.count,
    );
  });
  /**
   * The biggest project until the owner picks one. A pick whose last item was disabled is gone from
   * the picker, so it no longer filters.
   */
  const project = () => {
    const chosen = chosenProject();
    if (chosen === ALL_PROJECTS) return ALL_PROJECTS;
    if (chosen && projects().some((option) => option.value === chosen)) return chosen;
    return projects()[0]?.value ?? ALL_PROJECTS;
  };
  const inProject = createMemo(() =>
    project() === ALL_PROJECTS ? all() : all().filter((item) => projectOf(item) === project()),
  );
  const authors = createMemo(() => memoryAuthors(inProject()));
  /** The chosen agent while it still has current items here; otherwise every agent. */
  const activeAgent = () => (authors().some((author) => author.id === agent()) ? agent() : "");
  const byAgent = createMemo(() =>
    activeAgent() ? inProject().filter((item) => item.author.id === activeAgent()) : inProject(),
  );
  const summary = createMemo(() => memorySummary(byAgent()));
  const shown = createMemo(() =>
    byAgent().filter(
      (item) =>
        (view() === "changes" || item.is_current) && matchesFilter(item, filter()) && matchesSearch(item, search()),
    ),
  );
  const selectedId = () => props.detail?.item.id;

  // Focus follows the reader: into the detail when it opens, back to its row on Back. The list
  // view changes (and is hidden when narrow) while the detail shows, so the row's focus is lost.
  let root: HTMLDivElement | undefined;
  let lastOpened = "";
  const openItem = (id: string) => {
    lastOpened = id;
    props.onOpen(id);
  };
  const back = () => {
    const id = lastOpened;
    props.onClose();
    requestAnimationFrame(() => {
      const row = root?.querySelector<HTMLElement>(`.pm-row[data-id="${CSS.escape(id)}"]`);
      row?.focus();
    });
  };
  createEffect(
    () => selectedId(),
    (id) => {
      if (id) requestAnimationFrame(() => root?.querySelector<HTMLElement>(".pm-detail")?.focus());
    },
  );
  const viewProps = () => ({
    items: shown(),
    selectedId: selectedId(),
    showProject: project() === ALL_PROJECTS,
    onOpen: openItem,
  });

  const Content = () => (
    <Show
      when={shown().length}
      fallback={
        <p class="pm-empty">{all().length ? t("server.projectMemory.noMatch") : t("server.projectMemory.empty")}</p>
      }
    >
      <Switch>
        <Match when={props.detail}>
          <ProjectMemoryItemsView {...viewProps()} compact />
        </Match>
        <Match when={view() === "model"}>
          <ProjectMemoryModelView {...viewProps()} />
        </Match>
        <Match when={view() === "items"}>
          <ProjectMemoryItemsView {...viewProps()} />
        </Match>
        <Match when={view() === "changes"}>
          <ProjectMemoryChangesView {...viewProps()} />
        </Match>
      </Switch>
    </Show>
  );

  return (
    <div ref={root} class="pm-browser" aria-busy={props.loading ? "true" : undefined}>
      <ProjectMemoryToolbar
        projects={projects()}
        project={project()}
        search={search()}
        menuMount={props.menuMount}
        onProject={(next) => {
          setProject(next);
          setAgent("");
          props.onClose();
        }}
        onSearch={setSearch}
      />
      <Show when={authors().length > 1}>
        <ProjectMemoryAgents
          authors={authors()}
          agent={activeAgent()}
          onAgent={(next) => {
            setAgent(next);
            props.onClose();
          }}
        />
      </Show>
      <ProjectMemorySummary
        summary={summary()}
        filter={filter()}
        onFilter={(next) => {
          setFilter(next);
          props.onClose();
        }}
      />

      <Show when={props.error}>
        {(error) => (
          <div class="pm-error" role="alert">
            <Text variant="body-sm" tone="danger">
              {error()}
            </Text>
            <Button size="sm" variant="outline" onClick={props.onRetry}>
              <RotateCw aria-hidden="true" />
              {t("server.projectMemory.retry")}
            </Button>
          </div>
        )}
      </Show>

      <div class="pm-view-bar">
        <SlidingTabs.Root
          value={view()}
          onChange={(next: string) => {
            setView(next === "items" || next === "changes" ? next : "model");
            props.onClose();
          }}
        >
          <SlidingTabs.List aria-label={t("server.projectMemory.view")}>
            <SlidingTabs.Trigger value="model">
              <LayoutGrid aria-hidden="true" />
              {t("server.projectMemory.viewModel")}
            </SlidingTabs.Trigger>
            <SlidingTabs.Trigger value="items">
              <List aria-hidden="true" />
              {t("server.projectMemory.viewList")}
            </SlidingTabs.Trigger>
            <SlidingTabs.Trigger value="changes">
              <RotateCw aria-hidden="true" />
              {t("server.projectMemory.viewChanges")}
            </SlidingTabs.Trigger>
          </SlidingTabs.List>
        </SlidingTabs.Root>
        <Text variant="label-sm" tone="muted">
          {t("server.projectMemory.shown", { count: shown().length })}
        </Text>
      </div>

      <Show when={props.items} fallback={<Show when={!props.error}>{<Skeleton class="pm-skeleton" />}</Show>}>
        <div class="pm-split" data-detail={props.detail ? "" : undefined}>
          <div class="pm-split-list">
            <Content />
          </div>
          <Show when={props.detail}>
            {(detail) => (
              <ProjectMemoryDetailPanel
                detail={detail()}
                busy={props.busy}
                onBack={back}
                onConfirm={props.onConfirm}
                onCorrect={props.onCorrect}
                onDisable={props.onDisable}
              />
            )}
          </Show>
        </div>
      </Show>
      <Show when={props.items && props.total > (props.items?.length ?? 0)}>
        <Text variant="label-sm" tone="muted">
          {t("server.projectMemory.partial", { shown: props.items?.length ?? 0, total: props.total })}
        </Text>
      </Show>
    </div>
  );
}
