import type { ProjectMemoryItem } from "@openbot/contracts/team-protocol/project-memory-v1";
import { Layers, Pencil, Plus } from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";
import { useText } from "../../text";
import { ProjectMemoryRow } from "./ProjectMemoryRow";
import { memoryChanges, memoryGroup, productModel } from "./project-memory-view";

interface ViewProps {
  items: ProjectMemoryItem[];
  selectedId?: string | undefined;
  /** True when more than one project shows: each group names its project. */
  showProject: boolean;
  onOpen: (id: string) => void;
}

/** The Live Product Model: per feature scope, what runs now next to what must run. */
export function ProjectMemoryModelView(props: ViewProps): JSX.Element {
  const { t } = useText();
  // Lessons are about how agents work, not about the product; they stay in All items and Changes.
  const groups = createMemo(() => productModel(props.items.filter((item) => memoryGroup(item) !== "lesson")));
  const Column = (column: { label: string; items: ProjectMemoryItem[] }) => (
    <div class="pm-column">
      <span class="pm-column-label">{column.label}</span>
      <For each={column.items} fallback={<span class="pm-column-empty">{t("server.projectMemory.none")}</span>}>
        {(item) => (
          <ProjectMemoryRow item={item} compact selected={item.id === props.selectedId} onOpen={props.onOpen} />
        )}
      </For>
    </div>
  );
  return (
    <div class="pm-model">
      <For each={groups()}>
        {(group) => (
          <section class="pm-scope" aria-label={group.name || t("server.projectMemory.noScope")}>
            <header class="pm-scope-head">
              <Layers aria-hidden="true" />
              <span class="pm-scope-name">{group.name || t("server.projectMemory.noScope")}</span>
              <Show when={props.showProject}>
                <span class="pm-scope-project">{group.project}</span>
              </Show>
              <span class="pm-count">{group.asIs.length + group.toBe.length}</span>
            </header>
            <div class="pm-scope-columns">
              <Column label={t("server.projectMemory.asIs")} items={group.asIs} />
              <Column label={t("server.projectMemory.toBe")} items={group.toBe} />
            </div>
          </section>
        )}
      </For>
    </div>
  );
}

/** Every item in one list, newest first within each kind as the harness sorts them. */
export function ProjectMemoryItemsView(props: ViewProps & { compact?: boolean }): JSX.Element {
  return (
    <div class="pm-list">
      <For each={props.items}>
        {(item) => (
          <ProjectMemoryRow
            item={item}
            compact={props.compact ?? false}
            selected={item.id === props.selectedId}
            onOpen={props.onOpen}
          />
        )}
      </For>
    </div>
  );
}

/** Every version by the day it was written: what the agents learned and what the owner corrected. */
export function ProjectMemoryChangesView(props: ViewProps): JSX.Element {
  const { t, format } = useText();
  const days = createMemo(() => {
    const out: { day: string; changes: ReturnType<typeof memoryChanges> }[] = [];
    for (const change of memoryChanges(props.items)) {
      const last = out.at(-1);
      if (last?.day === change.day) last.changes.push(change);
      else out.push({ day: change.day, changes: [change] });
    }
    return out;
  });
  const dayLabel = (day: string) =>
    format.date(new Date(`${day}T12:00:00`), { weekday: "short", month: "short", day: "numeric" });
  return (
    <div class="pm-changes">
      <For each={days()}>
        {(group) => (
          <section class="pm-day">
            <h4 class="pm-day-label">{dayLabel(group.day)}</h4>
            <div class="pm-list">
              <For each={group.changes}>
                {(change) => (
                  <div class="pm-change" data-kind={change.kind}>
                    <span class="pm-change-mark" aria-hidden="true">
                      {change.kind === "corrected" ? <Pencil /> : <Plus />}
                    </span>
                    <span class="sr-only">
                      {change.kind === "corrected"
                        ? t("server.projectMemory.change.corrected")
                        : t("server.projectMemory.change.added")}
                    </span>
                    <ProjectMemoryRow
                      item={change.item}
                      selected={change.item.id === props.selectedId}
                      onOpen={props.onOpen}
                    />
                  </div>
                )}
              </For>
            </div>
          </section>
        )}
      </For>
    </div>
  );
}
