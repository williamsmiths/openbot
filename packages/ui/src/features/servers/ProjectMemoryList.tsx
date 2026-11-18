import type {
  ProjectMemoryFacetName,
  ProjectMemoryList,
  ProjectMemoryQuery,
} from "@openbot/contracts/team-protocol/project-memory-v1";
import {
  Button,
  CircleAlert,
  Heading,
  Input,
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  LayoutGrid,
  List,
  Search,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsSection,
  Text,
} from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, onCleanup, Show, untrack } from "solid-js";
import { useText } from "../../text";
import { ProjectMemoryRow } from "./ProjectMemoryRow";
import { ALL, facetCount, facetLabel, facetOptions, productModel } from "./project-memory-view";

export interface ProjectMemoryListPanelProps {
  list: ProjectMemoryList | null;
  query: ProjectMemoryQuery;
  loading: boolean;
  error: string | null;
  menuMount?: HTMLElement | undefined;
  onQuery: (next: ProjectMemoryQuery) => void;
  onOpen: (id: string) => void;
  onMore: () => void;
}

type FilterName = Extract<ProjectMemoryFacetName, "project" | "agent" | "kind" | "trust">;

/** Search, filters, the counts that matter and the items, as a list or as the Live Product Model. */
export function ProjectMemoryListPanel(props: ProjectMemoryListPanelProps): JSX.Element {
  const { t } = useText();
  const [view, setView] = createSignal<"list" | "model">("list");
  const [search, setSearch] = createSignal(props.query.q ?? "");
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const typed = (value: string) => {
    setSearch(value);
    clearTimeout(timer);
    timer = setTimeout(() => props.onQuery({ ...props.query, q: value.trim() }), 300);
  };
  const facets = () => props.list?.facets;
  const state = () => props.query.state ?? "current";
  const model = createMemo(() => productModel(props.list?.items ?? []));

  const allLabel = (name: FilterName) =>
    ({
      project: t("server.projectMemory.allProjects"),
      agent: t("server.projectMemory.allAgents"),
      kind: t("server.projectMemory.allKinds"),
      trust: t("server.projectMemory.allTrust"),
    })[name];
  const ariaLabel = (name: FilterName) =>
    ({
      project: t("server.projectMemory.project"),
      agent: t("server.projectMemory.agent"),
      kind: t("server.projectMemory.kind"),
      trust: t("server.projectMemory.trust"),
    })[name];

  /** Options by facet, kept while their values stay the same, so a select does not see a new list on each load. */
  const optionsOf = (name: FilterName) =>
    createMemo(() => facetOptions(facets()?.[name]), {
      equals: (a: string[], b: string[]) => a.length === b.length && a.every((value, index) => value === b[index]),
    });
  const options = {
    project: optionsOf("project"),
    agent: optionsOf("agent"),
    kind: optionsOf("kind"),
    trust: optionsOf("trust"),
  };

  const FacetSelect = (selectProps: { name: FilterName }) => {
    const value = () => props.query[selectProps.name] || ALL;
    const label = (option: string) =>
      option && option !== ALL ? facetLabel(facets()?.[selectProps.name], option) : allLabel(selectProps.name);
    return (
      <Select<string>
        options={options[selectProps.name]()}
        value={value()}
        placement="bottom-start"
        sameWidth={false}
        onChange={(next) => {
          // A select also reports a change when its options change; only a new value is a new filter.
          const chosen = next ?? ALL;
          if (chosen !== untrack(value))
            props.onQuery({ ...props.query, [selectProps.name]: chosen === ALL ? "" : chosen });
        }}
        itemComponent={(item) => <SelectItem item={item.item}>{label(item.item.rawValue)}</SelectItem>}
      >
        <SelectTrigger
          size="sm"
          aria-label={ariaLabel(selectProps.name)}
          data-active={value() !== ALL ? "" : undefined}
        >
          <SelectValue<string>>{(selected) => label(selected.selectedOption() ?? "")}</SelectValue>
        </SelectTrigger>
        <SelectContent mount={props.menuMount} />
      </Select>
    );
  };

  const StateButton = (buttonProps: { value: "current" | "ended" | "all"; label: string; count?: number }) => (
    <Button
      size="sm"
      variant={state() === buttonProps.value ? "secondary" : "ghost"}
      aria-pressed={state() === buttonProps.value ? "true" : "false"}
      onClick={() => props.onQuery({ ...props.query, state: buttonProps.value })}
    >
      {buttonProps.label}
      <Show when={buttonProps.count !== undefined}>
        <span class="project-memory-count">{buttonProps.count}</span>
      </Show>
    </Button>
  );

  const unverified = () => props.query.trust === "CANDIDATE";

  return (
    <SettingsSection
      class="project-memory-section"
      title={t("server.projectMemory.items")}
      actions={
        <label class="server-settings-search">
          <Search aria-hidden="true" />
          <span class="sr-only">{t("server.projectMemory.search")}</span>
          <Input size="sm" type="search" placeholder={t("common.search")} value={search()} onValueChange={typed} />
        </label>
      }
    >
      <div class="project-memory-toolbar">
        <fieldset class="project-memory-states">
          <legend class="sr-only">{t("server.projectMemory.state")}</legend>
          <StateButton
            value="current"
            label={t("server.projectMemory.current")}
            count={facetCount(facets()?.state, "current")}
          />
          <StateButton
            value="ended"
            label={t("server.projectMemory.ended")}
            count={facetCount(facets()?.state, "ended")}
          />
          <StateButton value="all" label={t("server.projectMemory.all")} />
          <Button
            size="sm"
            variant={unverified() ? "secondary" : "ghost"}
            aria-pressed={unverified() ? "true" : "false"}
            onClick={() => props.onQuery({ ...props.query, trust: unverified() ? "" : "CANDIDATE" })}
          >
            <CircleAlert aria-hidden="true" />
            {t("server.projectMemory.unverified")}
            <span class="project-memory-count">{facetCount(facets()?.trust, "CANDIDATE")}</span>
          </Button>
        </fieldset>
        <div class="project-memory-filters">
          <FacetSelect name="project" />
          <FacetSelect name="agent" />
          <FacetSelect name="kind" />
          <FacetSelect name="trust" />
          <fieldset class="project-memory-views">
            <legend class="sr-only">{t("server.projectMemory.view")}</legend>
            <Button
              size="icon-sm"
              variant={view() === "list" ? "secondary" : "ghost"}
              aria-label={t("server.projectMemory.viewList")}
              aria-pressed={view() === "list" ? "true" : "false"}
              onClick={() => setView("list")}
            >
              <List />
            </Button>
            <Button
              size="icon-sm"
              variant={view() === "model" ? "secondary" : "ghost"}
              aria-label={t("server.projectMemory.viewModel")}
              aria-pressed={view() === "model" ? "true" : "false"}
              onClick={() => setView("model")}
            >
              <LayoutGrid />
            </Button>
          </fieldset>
        </div>
      </div>

      <Show when={props.error}>
        {(error) => (
          <Text variant="body-sm" tone="danger" role="alert">
            {error()}
          </Text>
        )}
      </Show>

      <Show
        when={view() === "model"}
        fallback={
          <ItemGroup class="settings-modal-card project-memory-list" aria-busy={props.loading ? "true" : undefined}>
            <For each={props.list?.items ?? []} fallback={<EmptyRow list={props.list} loading={props.loading} />}>
              {(item) => <ProjectMemoryRow item={item} onOpen={props.onOpen} />}
            </For>
          </ItemGroup>
        }
      >
        <div class="project-memory-model">
          <For each={model()} fallback={<EmptyRow list={props.list} loading={props.loading} />}>
            {(group) => (
              <section class="project-memory-scope">
                <Heading as="h4" size="sm" tone="secondary">
                  {group.scope}
                </Heading>
                <div class="project-memory-scope-columns">
                  <ItemGroup class="settings-modal-card" data-aspect="AS_IS">
                    <Text variant="label-sm" tone="muted" class="project-memory-aspect">
                      {t("server.projectMemory.asIs")}
                    </Text>
                    <For each={group.asIs} fallback={<NoneRow />}>
                      {(item) => <ProjectMemoryRow item={item} onOpen={props.onOpen} />}
                    </For>
                  </ItemGroup>
                  <ItemGroup class="settings-modal-card" data-aspect="TO_BE">
                    <Text variant="label-sm" tone="muted" class="project-memory-aspect">
                      {t("server.projectMemory.toBe")}
                    </Text>
                    <For each={group.toBe} fallback={<NoneRow />}>
                      {(item) => <ProjectMemoryRow item={item} onOpen={props.onOpen} />}
                    </For>
                  </ItemGroup>
                </div>
              </section>
            )}
          </For>
        </div>
      </Show>

      <Show when={props.list && props.list.total > 0}>
        <div class="project-memory-footer">
          <Text variant="label-sm" tone="muted">
            {t("server.projectMemory.shown", { shown: props.list?.items.length ?? 0, total: props.list?.total ?? 0 })}
          </Text>
          <Show when={(props.list?.items.length ?? 0) < (props.list?.total ?? 0)}>
            <Button size="sm" variant="outline" disabled={props.loading} onClick={props.onMore}>
              {t("server.projectMemory.loadMore")}
            </Button>
          </Show>
        </div>
      </Show>
    </SettingsSection>
  );
}

function NoneRow(): JSX.Element {
  const { t } = useText();
  return (
    <Item class="server-settings-empty-row">
      <ItemContent>
        <ItemDescription>{t("server.projectMemory.none")}</ItemDescription>
      </ItemContent>
    </Item>
  );
}

function EmptyRow(props: { list: ProjectMemoryList | null; loading: boolean }): JSX.Element {
  const { t } = useText();
  return (
    <Show when={!props.loading}>
      <Item class="server-settings-empty-row">
        <ItemContent>
          <ItemDescription>
            {props.list?.total === 0 && !props.list.facets.state.length
              ? t("server.projectMemory.empty")
              : t("server.projectMemory.noMatch")}
          </ItemDescription>
        </ItemContent>
      </Item>
    </Show>
  );
}
