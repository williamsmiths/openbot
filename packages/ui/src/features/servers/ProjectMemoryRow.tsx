import type { ProjectMemoryItem } from "@openbot/contracts/team-protocol/project-memory-v1";
import type { AppTextKey } from "@openbot/i18n";
import {
  BookOpen,
  Code,
  Crown,
  Eye,
  GitBranch,
  Item,
  LabelTooltip,
  LabelTooltipTrigger,
  Layers,
  ShieldCheck,
  Sparkles,
} from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { useText } from "../../text";
import { initials, type MemoryStatus, memoryStatus } from "./project-memory-view";

export const STATUS_LABELS = {
  confirmed: "server.projectMemory.status.confirmed",
  observed: "server.projectMemory.status.observed",
  unverified: "server.projectMemory.status.unverified",
  ended: "server.projectMemory.status.ended",
} as const satisfies Record<MemoryStatus, AppTextKey>;

/** The icon of a kind of knowledge, so a row says what it is before it is read. */
export function KindIcon(props: { kind: string }): JSX.Element {
  switch (props.kind) {
    case "requirement":
    case "goal":
      return <BookOpen />;
    case "rule":
      return <ShieldCheck />;
    case "decision":
      return <GitBranch />;
    case "experience":
      return <Sparkles />;
    case "ui":
    case "flow":
      return <Eye />;
    case "api":
    case "data":
    case "architecture":
    case "dependency":
      return <Code />;
    default:
      return <Layers />;
  }
}

/** A dot whose colour carries the status; the word is in its tooltip and for screen readers. */
export function StatusDot(props: { status: MemoryStatus; withLabel?: boolean }): JSX.Element {
  const { t } = useText();
  return (
    <Show
      when={props.withLabel}
      fallback={
        <LabelTooltip content={t(STATUS_LABELS[props.status])}>
          <LabelTooltipTrigger
            as="span"
            class="pm-status"
            data-status={props.status}
            aria-label={t(STATUS_LABELS[props.status])}
          >
            <span class="pm-dot" aria-hidden="true" />
          </LabelTooltipTrigger>
        </LabelTooltip>
      }
    >
      <span class="pm-status" data-status={props.status}>
        <span class="pm-dot" aria-hidden="true" />
        {t(STATUS_LABELS[props.status])}
      </span>
    </Show>
  );
}

/** The initials of an agent, or a crown for the owner. */
export function AuthorAvatar(props: { name: string; owner: boolean; size?: "sm" | "md" }): JSX.Element {
  return (
    <span class="pm-avatar" data-size={props.size ?? "sm"} data-owner={props.owner ? "" : undefined} aria-hidden="true">
      {props.owner ? <Crown /> : initials(props.name)}
    </span>
  );
}

export interface ProjectMemoryRowProps {
  item: ProjectMemoryItem;
  selected?: boolean;
  /** Leaves out the use count, for narrow columns. */
  compact?: boolean;
  onOpen: (id: string) => void;
}

/** One knowledge item: what it is, what it says, whether it is confirmed, who wrote it, how much it is used. */
export function ProjectMemoryRow(props: ProjectMemoryRowProps): JSX.Element {
  const { t } = useText();
  const item = () => props.item;
  const open = () => props.onOpen(item().id);
  return (
    <Item
      class="pm-row"
      size="compact"
      role="button"
      tabindex={0}
      aria-current={props.selected ? "true" : undefined}
      data-id={item().id}
      data-ended={item().is_current ? undefined : ""}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      }}
    >
      <span class="pm-kind" data-kind={item().kind} aria-hidden="true">
        <KindIcon kind={item().kind} />
      </span>
      <span class="pm-row-text">
        <span class="pm-row-title">{item().title}</span>
        <span class="pm-row-key">
          {item().key}
          <Show when={item().version > 1}>
            <span class="pm-row-version">{t("server.projectMemory.version", { version: item().version })}</span>
          </Show>
          <Show when={item().similar > 0}>
            <span class="pm-row-similar">{t("server.projectMemory.similar", { count: item().similar })}</span>
          </Show>
        </span>
      </span>
      <StatusDot status={memoryStatus(item())} />
      <LabelTooltip content={item().author.name}>
        <LabelTooltipTrigger as="span" class="pm-row-author" aria-label={item().author.name}>
          <AuthorAvatar name={item().author.name} owner={item().author.kind === "owner"} />
        </LabelTooltipTrigger>
      </LabelTooltip>
      <Show when={!props.compact}>
        <span class="pm-row-use">
          <Show when={item().usage?.pinned_total}>
            {(count) => t("server.projectMemory.usedBy", { count: count() })}
          </Show>
        </span>
      </Show>
    </Item>
  );
}
