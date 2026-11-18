import type { AppTextKey } from "@openbot/i18n";
import {
  BookOpen,
  Button,
  CircleAlert,
  Copy,
  GitBranch,
  Input,
  Search,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sparkles,
  UsersRound,
  X,
} from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { createMemo, For, Show, untrack } from "solid-js";
import { useText } from "../../text";
import { AuthorAvatar } from "./ProjectMemoryRow";
import type { MemoryAuthor, MemoryFilter, MemorySummary } from "./project-memory-view";

/** The value of the project select that means every project. A select shows no label for "". */
export const ALL_PROJECTS = "*";

export interface ProjectOption {
  value: string;
  label: string;
  count: number;
}

export function ProjectMemoryToolbar(props: {
  projects: ProjectOption[];
  project: string;
  search: string;
  menuMount?: HTMLElement | undefined;
  onProject: (project: string) => void;
  onSearch: (search: string) => void;
}): JSX.Element {
  const { t } = useText();
  // A select also reports a change when its options change; keep the list while its values stay.
  const options = createMemo(() => [ALL_PROJECTS, ...props.projects.map((project) => project.value)], {
    equals: (a: string[], b: string[]) => a.length === b.length && a.every((value, index) => value === b[index]),
  });
  const label = (value: string) => {
    if (value === ALL_PROJECTS) return t("server.projectMemory.allProjects");
    return props.projects.find((project) => project.value === value)?.label ?? value;
  };
  const count = (value: string) =>
    value === ALL_PROJECTS
      ? props.projects.reduce((sum, project) => sum + project.count, 0)
      : (props.projects.find((project) => project.value === value)?.count ?? 0);
  return (
    <div class="pm-toolbar">
      <Select<string>
        options={options()}
        value={props.project}
        placement="bottom-start"
        sameWidth={false}
        onChange={(next) => {
          const chosen = next ?? ALL_PROJECTS;
          if (chosen !== untrack(() => props.project)) props.onProject(chosen);
        }}
        itemComponent={(item) => (
          <SelectItem item={item.item}>
            <span class="pm-option">
              {label(item.item.rawValue)}
              <span class="pm-count">{count(item.item.rawValue)}</span>
            </span>
          </SelectItem>
        )}
      >
        <SelectTrigger class="pm-project" aria-label={t("server.projectMemory.project")}>
          <SelectValue<string>>
            {(selected) => (
              <span class="pm-option">
                {label(selected.selectedOption() ?? ALL_PROJECTS)}
                <span class="pm-count">{count(selected.selectedOption() ?? ALL_PROJECTS)}</span>
              </span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent mount={props.menuMount} />
      </Select>
      <label class="pm-search">
        <Search aria-hidden="true" />
        <span class="sr-only">{t("server.projectMemory.search")}</span>
        <Input
          type="search"
          placeholder={t("server.projectMemory.searchPlaceholder")}
          value={props.search}
          onValueChange={props.onSearch}
        />
      </label>
    </div>
  );
}

/** Everyone who wrote memory in the shown project; one choice shows only that agent's memory. */
export function ProjectMemoryAgents(props: {
  authors: MemoryAuthor[];
  agent: string;
  onAgent: (agent: string) => void;
}): JSX.Element {
  const { t } = useText();
  const Chip = (chip: { value: string; label: string; count?: number; avatar: JSX.Element }) => (
    <Button
      size="sm"
      variant="ghost"
      class="pm-agent"
      aria-pressed={props.agent === chip.value ? "true" : "false"}
      onClick={() => props.onAgent(chip.value)}
    >
      {chip.avatar}
      {chip.label}
      <Show when={chip.count !== undefined}>
        <span class="pm-count">{chip.count}</span>
      </Show>
    </Button>
  );
  return (
    <fieldset class="pm-agents">
      <legend class="sr-only">{t("server.projectMemory.agent")}</legend>
      <Chip
        value=""
        label={t("server.projectMemory.allAgents")}
        avatar={
          <span class="pm-avatar" data-size="sm" aria-hidden="true">
            <UsersRound />
          </span>
        }
      />
      <For each={props.authors}>
        {(author) => (
          <Chip
            value={author.id}
            label={author.owner ? t("server.projectMemory.owner") : author.name}
            count={author.count}
            avatar={<AuthorAvatar name={author.name} owner={author.owner} />}
          />
        )}
      </For>
    </fieldset>
  );
}

const TILES = [
  { value: "knowledge", label: "server.projectMemory.group.knowledge", icon: BookOpen },
  { value: "decision", label: "server.projectMemory.group.decision", icon: GitBranch },
  { value: "lesson", label: "server.projectMemory.group.lesson", icon: Sparkles },
  { value: "unverified", label: "server.projectMemory.group.unverified", icon: CircleAlert },
] as const satisfies ReadonlyArray<{
  value: keyof MemorySummary & MemoryFilter;
  label: AppTextKey;
  icon: typeof BookOpen;
}>;

/** The four kinds of memory as counts; a tile filters the items to its kind. */
export function ProjectMemorySummary(props: {
  summary: MemorySummary;
  filter: MemoryFilter;
  onFilter: (filter: MemoryFilter) => void;
}): JSX.Element {
  const { t } = useText();
  const toggle = (value: MemoryFilter) => props.onFilter(props.filter === value ? "all" : value);
  return (
    <div class="pm-summary-block">
      <fieldset class="pm-summary">
        <legend class="sr-only">{t("server.projectMemory.summary")}</legend>
        <For each={TILES}>
          {(tile) => (
            <Button
              variant="ghost"
              class="pm-tile"
              data-tile={tile.value}
              aria-pressed={props.filter === tile.value ? "true" : "false"}
              onClick={() => toggle(tile.value)}
            >
              <tile.icon aria-hidden="true" class="pm-tile-icon" />
              <span class="pm-tile-text">
                <span class="pm-tile-label">{t(tile.label)}</span>
                <span class="pm-tile-value">
                  <Show when={tile.value === "unverified" && props.summary.unverified > 0}>
                    <span class="pm-dot" data-status="unverified" aria-hidden="true" />
                  </Show>
                  {props.summary[tile.value]}
                </span>
              </span>
            </Button>
          )}
        </For>
      </fieldset>
      <div class="pm-insights">
        <Show when={props.summary.similar > 0}>
          <Button
            size="sm"
            variant="link"
            class="pm-insight"
            aria-pressed={props.filter === "similar" ? "true" : "false"}
            onClick={() => toggle("similar")}
          >
            <Copy aria-hidden="true" />
            {t("server.projectMemory.duplicates", { count: props.summary.similar })}
          </Button>
        </Show>
        <Show when={props.filter !== "all"}>
          <Button size="sm" variant="ghost" class="pm-insight" onClick={() => props.onFilter("all")}>
            <X aria-hidden="true" />
            {t("server.projectMemory.clearFilter")}
          </Button>
        </Show>
      </div>
    </div>
  );
}
