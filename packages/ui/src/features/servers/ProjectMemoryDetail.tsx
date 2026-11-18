import type { ProjectMemoryDetail, ProjectMemoryItem } from "@openbot/contracts/team-protocol/project-memory-v1";
import {
  ArrowLeft,
  Badge,
  Ban,
  Button,
  CircleCheck,
  FileText,
  Heading,
  History,
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  Link2,
  Pencil,
  Pin,
  SettingsSection,
  Text,
} from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { useText } from "../../text";
import { trustVariant } from "./project-memory-view";

export interface ProjectMemoryDetailPanelProps {
  detail: ProjectMemoryDetail;
  busy: boolean;
  onBack: () => void;
  onConfirm: (item: ProjectMemoryItem) => void;
  onCorrect: (item: ProjectMemoryItem) => void;
  onDisable: (item: ProjectMemoryItem) => void;
}

/** One knowledge item with what it says, where it came from, its history and where it is used. */
export function ProjectMemoryDetailPanel(props: ProjectMemoryDetailPanelProps): JSX.Element {
  const { t, format } = useText();
  const item = () => props.detail.item;
  const when = (at: string) =>
    at ? format.date(new Date(at), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const canConfirm = () =>
    item().is_current && item().level !== "AGENT" && (item().trust === "CANDIDATE" || item().trust === "OBSERVED");
  const canCorrect = () => item().is_current && item().level !== "AGENT";

  const Empty = () => (
    <Item class="server-settings-empty-row">
      <ItemContent>
        <ItemDescription>{t("server.projectMemory.none")}</ItemDescription>
      </ItemContent>
    </Item>
  );

  return (
    <div class="project-memory-detail">
      <div class="project-memory-detail-bar">
        <Button size="sm" variant="ghost" onClick={props.onBack}>
          <ArrowLeft aria-hidden="true" />
          {t("server.projectMemory.back")}
        </Button>
        <div class="project-memory-detail-actions">
          <Show when={canConfirm()}>
            <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.onConfirm(item())}>
              <CircleCheck aria-hidden="true" />
              {t("server.projectMemory.confirm")}
            </Button>
          </Show>
          <Show when={canCorrect()}>
            <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.onCorrect(item())}>
              <Pencil aria-hidden="true" />
              {t("server.projectMemory.correct")}
            </Button>
          </Show>
          <Show when={item().is_current}>
            <Button size="sm" variant="destructive-ghost" disabled={props.busy} onClick={() => props.onDisable(item())}>
              <Ban aria-hidden="true" />
              {t("server.projectMemory.disable")}
            </Button>
          </Show>
        </div>
      </div>

      <header class="project-memory-detail-head">
        <span class="project-memory-key">{item().key}</span>
        <Heading as="h3" size="md">
          {item().title}
        </Heading>
        <div class="project-memory-meta">
          <Badge variant={trustVariant(item().trust)}>{item().trust}</Badge>
          <Badge variant="outline">{item().kind}</Badge>
          <Badge variant="outline">{item().aspect}</Badge>
          <Badge variant="info-outline">{item().level}</Badge>
          <Show when={item().basis}>
            <Badge variant="secondary">{item().basis}</Badge>
          </Show>
          <span>{item().project?.slug}</span>
          <Show when={item().scope}>
            <span>{item().scope}</span>
          </Show>
          <span>{item().author.name}</span>
          <span>{t("server.projectMemory.version", { version: item().version })}</span>
          <span>{when(item().created_at)}</span>
        </div>
      </header>

      <Show when={item().body}>
        <Text as="p" variant="body-sm" class="project-memory-body">
          {item().body}
        </Text>
      </Show>
      <Show when={item().applies_when || item().limits || item().ended_note}>
        <dl class="project-memory-facts">
          <Show when={item().applies_when}>
            <dt>{t("server.projectMemory.appliesWhen")}</dt>
            <dd>{item().applies_when}</dd>
          </Show>
          <Show when={item().limits}>
            <dt>{t("server.projectMemory.limits")}</dt>
            <dd>{item().limits}</dd>
          </Show>
          <Show when={item().ended_note}>
            <dt>{t("server.projectMemory.endedNote")}</dt>
            <dd>{item().ended_note}</dd>
          </Show>
        </dl>
      </Show>

      <SettingsSection title={t("server.projectMemory.versions")}>
        <ItemGroup class="settings-modal-card">
          <For each={props.detail.versions}>
            {(version) => (
              <Item class="settings-modal-row" data-selected={version.id === item().id ? "" : undefined}>
                <ItemContent>
                  <ItemTitle>
                    <span class="project-memory-dot-after">
                      {t("server.projectMemory.version", { version: version.version })}
                    </span>
                    {version.title}
                  </ItemTitle>
                  <ItemDescription class="project-memory-meta">
                    <Badge variant={trustVariant(version.trust)}>{version.trust}</Badge>
                    <span>{version.author.name}</span>
                    <span>{when(version.created_at)}</span>
                    <Show when={version.ended_reason}>
                      <span>
                        {version.ended_reason}
                        <Show when={version.ended_note}>
                          <span class="project-memory-dot">{version.ended_note}</span>
                        </Show>
                      </span>
                    </Show>
                  </ItemDescription>
                </ItemContent>
              </Item>
            )}
          </For>
        </ItemGroup>
      </SettingsSection>

      <SettingsSection title={t("server.projectMemory.changes")}>
        <ItemGroup class="settings-modal-card">
          <For each={props.detail.events} fallback={<Empty />}>
            {(event) => (
              <Item class="settings-modal-row">
                <History aria-hidden="true" class="project-memory-row-icon" />
                <ItemContent>
                  <ItemTitle>
                    {event.type.replace("KNOWLEDGE_", "")}
                    <Show when={event.version}>
                      <span class="project-memory-dot">
                        {t("server.projectMemory.version", { version: event.version })}
                      </span>
                    </Show>
                    <Show when={event.reason}>
                      <span class="project-memory-dot">{event.reason}</span>
                    </Show>
                  </ItemTitle>
                  <ItemDescription>
                    {event.actor}
                    <span class="project-memory-dot">{when(event.created_at)}</span>
                  </ItemDescription>
                </ItemContent>
              </Item>
            )}
          </For>
        </ItemGroup>
      </SettingsSection>

      <SettingsSection title={t("server.projectMemory.sources")}>
        <ItemGroup class="settings-modal-card">
          <For each={props.detail.sources} fallback={<Empty />}>
            {(source) => (
              <Item class="settings-modal-row project-memory-source">
                <FileText aria-hidden="true" class="project-memory-row-icon" />
                <ItemContent>
                  <ItemTitle class="project-memory-meta">
                    <Badge variant="outline">{source.kind}</Badge>
                    <span>{source.origin}</span>
                    <Show when={source.uri}>
                      <span class="project-memory-uri">{source.uri}</span>
                    </Show>
                  </ItemTitle>
                  <ItemDescription class="project-memory-source-text">
                    {source.content}
                    <Show when={source.truncated}>…</Show>
                  </ItemDescription>
                </ItemContent>
              </Item>
            )}
          </For>
        </ItemGroup>
      </SettingsSection>

      <Show when={item().level === "PROJECT"}>
        <SettingsSection title={t("server.projectMemory.tasks")}>
          <ItemGroup class="settings-modal-card">
            <For each={props.detail.tasks} fallback={<Empty />}>
              {(task) => (
                <Item class="settings-modal-row">
                  <Pin aria-hidden="true" class="project-memory-row-icon" />
                  <ItemContent>
                    <ItemTitle>
                      <span class="project-memory-dot-after">{task.key}</span>
                      {task.title}
                    </ItemTitle>
                    <ItemDescription class="project-memory-meta">
                      <Badge variant="outline">{task.state}</Badge>
                      <Show when={task.pinned_version}>
                        <span>{t("server.projectMemory.version", { version: task.pinned_version })}</span>
                      </Show>
                      <span>{t("server.projectMemory.packets", { count: task.packets })}</span>
                    </ItemDescription>
                  </ItemContent>
                </Item>
              )}
            </For>
          </ItemGroup>
        </SettingsSection>
        <Show when={props.detail.relations.length}>
          <SettingsSection title={t("server.projectMemory.relations")}>
            <ItemGroup class="settings-modal-card">
              <For each={props.detail.relations}>
                {(relation) => (
                  <Item class="settings-modal-row" data-ended={relation.live ? undefined : ""}>
                    <Link2 aria-hidden="true" class="project-memory-row-icon" />
                    <ItemContent>
                      <ItemTitle>
                        {relation.from} <span class="project-memory-relation">{relation.type}</span> {relation.to}
                      </ItemTitle>
                    </ItemContent>
                  </Item>
                )}
              </For>
            </ItemGroup>
          </SettingsSection>
        </Show>
      </Show>
    </div>
  );
}
