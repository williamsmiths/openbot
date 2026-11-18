import type {
  ProjectMemoryDetail,
  ProjectMemoryEvent,
  ProjectMemoryItem,
} from "@openbot/contracts/team-protocol/project-memory-v1";
import {
  ArrowLeft,
  Ban,
  Button,
  CircleCheck,
  FileText,
  Heading,
  History,
  IconButton,
  Link2,
  Pencil,
  Pin,
  Waypoints,
} from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";
import { useText } from "../../text";
import { AuthorAvatar, KindIcon, StatusDot } from "./ProjectMemoryRow";
import { memoryStatus, scopeName } from "./project-memory-view";

export interface ProjectMemoryDetailPanelProps {
  detail: ProjectMemoryDetail;
  busy: boolean;
  onBack: () => void;
  onConfirm: (item: ProjectMemoryItem) => void;
  onCorrect: (item: ProjectMemoryItem) => void;
  onDisable: (item: ProjectMemoryItem) => void;
}

/** The words of one journal change; the harness names the actor. */
function eventText(t: ReturnType<typeof useText>["t"], event: ProjectMemoryEvent, name: string): string {
  switch (event.type) {
    case "KNOWLEDGE_ADDED":
      return t("server.projectMemory.event.added", { name });
    case "KNOWLEDGE_CONFIRMED":
      return t("server.projectMemory.event.confirmed", { name });
    case "KNOWLEDGE_SUPERSEDED":
      return t("server.projectMemory.event.corrected", { name });
    case "KNOWLEDGE_INVALIDATED":
      return t("server.projectMemory.event.disabled", { name });
    default:
      return event.type;
  }
}

/** One item: what it says, why it is believed, what changed it, and which tasks rely on it. */
export function ProjectMemoryDetailPanel(props: ProjectMemoryDetailPanelProps): JSX.Element {
  const { t, format } = useText();
  const item = () => props.detail.item;
  const when = (at: string) =>
    at ? format.date(new Date(at), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const canConfirm = () =>
    item().is_current && item().level !== "AGENT" && (item().trust === "CANDIDATE" || item().trust === "OBSERVED");
  const canCorrect = () => item().is_current && item().level !== "AGENT";
  const titleOf = (version: number) => props.detail.versions.find((entry) => entry.version === version)?.title ?? "";
  const eventLabel = (event: ProjectMemoryEvent) =>
    eventText(t, event, event.actor || t("server.projectMemory.someone"));

  const Section = (section: { title: string; icon: JSX.Element; children: JSX.Element }) => (
    <section class="pm-detail-section">
      <h4 class="pm-detail-heading">
        {section.icon}
        {section.title}
      </h4>
      {section.children}
    </section>
  );
  const Empty = () => <p class="pm-detail-empty">{t("server.projectMemory.none")}</p>;

  return (
    <article class="pm-detail" aria-label={item().title} tabindex={-1}>
      <div class="pm-detail-bar">
        <IconButton size="icon-sm" variant="ghost" label={t("server.projectMemory.back")} onClick={props.onBack}>
          <ArrowLeft />
        </IconButton>
        <div class="pm-detail-actions">
          <Show when={canConfirm()}>
            <Button size="sm" variant="ghost" disabled={props.busy} onClick={() => props.onConfirm(item())}>
              <CircleCheck aria-hidden="true" />
              {t("server.projectMemory.confirm")}
            </Button>
          </Show>
          <Show when={canCorrect()}>
            <Button size="sm" variant="ghost" disabled={props.busy} onClick={() => props.onCorrect(item())}>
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

      <header class="pm-detail-head">
        <span class="pm-detail-key">
          <span class="pm-kind" data-kind={item().kind} aria-hidden="true">
            <KindIcon kind={item().kind} />
          </span>
          {item().key}
        </span>
        <Heading as="h3" size="md">
          {item().title}
        </Heading>
        <div class="pm-meta">
          <StatusDot status={memoryStatus(item())} withLabel />
          <span>{item().kind}</span>
          <Show when={item().scope}>
            <span>{scopeName(item().scope)}</span>
          </Show>
          <span>{item().aspect === "AS_IS" ? t("server.projectMemory.asIs") : t("server.projectMemory.toBe")}</span>
          <Show when={item().project}>{(project) => <span>{project().slug}</span>}</Show>
          <span class="pm-meta-author">
            <AuthorAvatar name={item().author.name} owner={item().author.kind === "owner"} />
            {item().author.name}
          </span>
          <span>{t("server.projectMemory.version", { version: item().version })}</span>
        </div>
      </header>

      <Show when={item().body || item().applies_when || item().limits || item().ended_note}>
        <div class="pm-body">
          <Show when={item().body}>
            <p>{item().body}</p>
          </Show>
          <Show when={item().applies_when || item().limits || item().ended_note}>
            <dl class="pm-facts">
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
        </div>
      </Show>

      <Section title={t("server.projectMemory.history")} icon={<History aria-hidden="true" />}>
        <ol class="pm-timeline">
          <For each={[...props.detail.events].reverse()} fallback={<Empty />}>
            {(event) => (
              <li class="pm-timeline-item" data-type={event.type}>
                <span class="pm-timeline-dot" aria-hidden="true" />
                <span class="pm-timeline-text">
                  <span class="pm-timeline-line">
                    <Show when={event.version}>
                      <strong>{t("server.projectMemory.version", { version: event.version })}</strong>
                    </Show>
                    {eventLabel(event)}
                    <Show when={event.reason}>
                      <span class="pm-muted">{event.reason}</span>
                    </Show>
                  </span>
                  <Show when={props.detail.versions.length > 1 && event.version}>
                    <span class="pm-timeline-title">{titleOf(event.version)}</span>
                  </Show>
                </span>
                <time class="pm-muted" datetime={event.created_at}>
                  {when(event.created_at)}
                </time>
              </li>
            )}
          </For>
        </ol>
      </Section>

      <Section title={t("server.projectMemory.evidence")} icon={<FileText aria-hidden="true" />}>
        <For each={props.detail.sources} fallback={<Empty />}>
          {(source) => (
            <div class="pm-line">
              <span class="pm-line-main">
                <span class="pm-line-title">{source.uri || source.kind}</span>
                <span class="pm-line-sub">{source.content}</span>
              </span>
              <span class="pm-muted">{source.kind}</span>
            </div>
          )}
        </For>
      </Section>

      <Section title={t("server.projectMemory.usedByTitle")} icon={<Pin aria-hidden="true" />}>
        <Show
          when={item().level === "PROJECT"}
          fallback={<p class="pm-detail-empty">{t("server.projectMemory.untrackedHint")}</p>}
        >
          <For each={props.detail.tasks} fallback={<Empty />}>
            {(task) => (
              <div class="pm-line">
                <span class="pm-line-main">
                  <span class="pm-line-title">{task.title || task.key}</span>
                  <span class="pm-line-sub">
                    {task.key} · {task.state.toLocaleLowerCase()}
                    <Show when={task.pinned_version}>
                      {" · "}
                      {t("server.projectMemory.version", { version: task.pinned_version })}
                    </Show>
                  </span>
                </span>
                <span class="pm-muted">{t("server.projectMemory.packets", { count: task.packets })}</span>
              </div>
            )}
          </For>
        </Show>
      </Section>

      <Show when={props.detail.relations.length}>
        <Section title={t("server.projectMemory.related")} icon={<Waypoints aria-hidden="true" />}>
          <div class="pm-relations">
            <For each={props.detail.relations}>
              {(relation) => (
                <span class="pm-relation" data-ended={relation.live ? undefined : ""}>
                  <Link2 aria-hidden="true" />
                  <span>{relation.from === item().key ? relation.to : relation.from}</span>
                  <span class="pm-muted">{relation.type.replace("_", " ")}</span>
                </span>
              )}
            </For>
          </div>
        </Section>
      </Show>
    </article>
  );
}
