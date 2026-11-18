import type { ProjectMemoryItem } from "@openbot/contracts/team-protocol/project-memory-v1";
import {
  Badge,
  BookOpen,
  Bot,
  Copy,
  Crown,
  Eye,
  History,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
  LabelTooltip,
  LabelTooltipTrigger,
  Layers,
  Pin,
  ShieldCheck,
  Sparkles,
  Text,
  Waypoints,
} from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { useText } from "../../text";
import { trustVariant } from "./project-memory-view";

/** The icon of a kind of knowledge, so a row says what it is before it is read. */
function KindIcon(props: { kind: string }): JSX.Element {
  switch (props.kind) {
    case "requirement":
    case "goal":
      return <BookOpen />;
    case "rule":
      return <ShieldCheck />;
    case "decision":
      return <Waypoints />;
    case "experience":
      return <Sparkles />;
    case "ui":
    case "flow":
      return <Eye />;
    default:
      return <Layers />;
  }
}

/** One knowledge item: kind icon, key and title, trust, level, author, version and use. */
export function ProjectMemoryRow(props: { item: ProjectMemoryItem; onOpen: (id: string) => void }): JSX.Element {
  const { t } = useText();
  const item = () => props.item;
  const open = () => props.onOpen(item().id);
  return (
    <Item
      class="settings-modal-row project-memory-row"
      role="button"
      tabindex={0}
      data-ended={item().is_current ? undefined : ""}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      }}
    >
      <ItemMedia>
        <span class="project-memory-kind" data-kind={item().kind} aria-hidden="true">
          <KindIcon kind={item().kind} />
        </span>
      </ItemMedia>
      <ItemContent>
        <ItemTitle class="project-memory-title">
          <span class="project-memory-key">{item().key}</span>
          <span>{item().title}</span>
        </ItemTitle>
        <ItemDescription class="project-memory-meta">
          <Badge variant={trustVariant(item().trust)}>{item().trust}</Badge>
          <Badge variant="outline">{item().kind}</Badge>
          <Show when={item().level !== "PROJECT"}>
            <Badge variant="info-outline">{item().level}</Badge>
          </Show>
          <Show when={item().project}>{(project) => <span>{project().slug}</span>}</Show>
          <span class="project-memory-author">
            {item().author.kind === "owner" ? <Crown aria-hidden="true" /> : <Bot aria-hidden="true" />}
            {item().author.name}
          </span>
          <Show when={item().version > 1 || !item().is_current}>
            <span class="project-memory-version">
              <History aria-hidden="true" />
              {t("server.projectMemory.version", { version: item().version })}
              <Show when={!item().is_current}>
                <span class="project-memory-dot">{item().ended_reason}</span>
              </Show>
            </span>
          </Show>
        </ItemDescription>
      </ItemContent>
      <ItemActions class="project-memory-row-actions">
        <Show when={item().similar > 0}>
          <LabelTooltip content={t("server.projectMemory.similarHint")}>
            <LabelTooltipTrigger as="span">
              <Badge variant="warning-outline">
                <Copy aria-hidden="true" />
                {t("server.projectMemory.similar", { count: item().similar })}
              </Badge>
            </LabelTooltipTrigger>
          </LabelTooltip>
        </Show>
        <Show
          when={item().usage}
          fallback={
            <LabelTooltip content={t("server.projectMemory.untrackedHint")}>
              <LabelTooltipTrigger as="span">
                <Text variant="label-sm" tone="muted">
                  {t("server.projectMemory.untracked")}
                </Text>
              </LabelTooltipTrigger>
            </LabelTooltip>
          }
        >
          {(usage) => (
            <LabelTooltip content={t("server.projectMemory.usageHint")}>
              <LabelTooltipTrigger as="span">
                <Text
                  variant="label-sm"
                  tone={usage().pinned_total ? "secondary" : "muted"}
                  class="project-memory-usage"
                >
                  <Pin aria-hidden="true" />
                  {t("server.projectMemory.usage", { tasks: usage().pinned_total, packets: usage().packets })}
                </Text>
              </LabelTooltipTrigger>
            </LabelTooltip>
          )}
        </Show>
      </ItemActions>
    </Item>
  );
}
