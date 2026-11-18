import type {
  HarnessProjectInspection,
  HarnessProjectMode,
  HarnessProjectProblem,
} from "@openbot/contracts/team-protocol/harness-project-v1";
import type { AppTextKey } from "@openbot/i18n";
import {
  Badge,
  Button,
  Checkbox,
  CircleCheck,
  Crown,
  FileDiff,
  FolderOpen,
  FolderPlus,
  GitBranch,
  History,
  Input,
  LabelTooltip,
  LabelTooltipTrigger,
  LoaderCircle,
  Lock,
  SlidingTabs,
  TriangleAlert,
} from "@openbot/ui";
import type { AgentProfile } from "@openbot/ui/data";
import { ChannelMemberRow } from "@openbot/ui/features/channels/ChannelMemberRow";
import { useText } from "@openbot/ui/text";
import type { JSX } from "@solidjs/web";
import { For, Show } from "solid-js";

const PROBLEM_LABEL = {
  "bad-name": "channel.project.problem.bad-name",
  "no-path": "channel.project.problem.no-path",
  "not-found": "channel.project.problem.not-found",
  refused: "channel.project.problem.refused",
} as const satisfies Record<HarnessProjectProblem, AppTextKey>;

interface ChannelProjectFieldsProps {
  mode: HarnessProjectMode;
  onMode: (mode: HarnessProjectMode) => void;
  path: string;
  onPath: (path: string) => void;
  /** The native picker on this computer, or the host folder browser on a joined server; absent without either. */
  onBrowse?: (() => void) | undefined;
  checking: boolean;
  inspection: HarnessProjectInspection | null;
  /** Names of the repositories the owner keeps, for a folder that holds several. */
  chosen: readonly string[];
  onChoose: (name: string, checked: boolean) => void;
  /** The four Leads in role order; the first is the channel lead. */
  leads: readonly AgentProfile[];
}

/** One status chip: an icon and one or two words, with the detail in the tooltip. */
function Chip(props: {
  tone: "ok" | "info" | "warn" | "danger";
  icon: JSX.Element;
  label: string;
  detail?: string | undefined;
}) {
  const variant = () =>
    props.tone === "danger"
      ? "destructive-light"
      : props.tone === "warn"
        ? "warning-light"
        : props.tone === "info"
          ? "info-light"
          : "success-light";
  return (
    <LabelTooltip content={props.detail ?? props.label} disabled={!props.detail}>
      <LabelTooltipTrigger as="span" tabindex={props.detail ? 0 : undefined} class="channel-project-chip-trigger">
        <Badge variant={variant()} class="channel-project-chip">
          {props.icon}
          {props.label}
        </Badge>
      </LabelTooltipTrigger>
    </LabelTooltip>
  );
}

/** Work in progress is information, never a blocker: the harness pins it as the base of a task. */
function Uncommitted(props: { count: number | null }) {
  const { t } = useText();
  return (
    <Show when={props.count}>
      {(count) => (
        <Chip
          tone="info"
          icon={<FileDiff aria-hidden="true" />}
          label={t("channel.project.uncommitted", { count: count() })}
          detail={t("channel.project.uncommittedTooltip")}
        />
      )}
    </Show>
  );
}

/**
 * The V5 Team part of the New channel dialog: which project, where its code is (used in place: one
 * repository, or a folder of several), and the four Leads that the team always has.
 */
export function ChannelProjectFields(props: ChannelProjectFieldsProps) {
  const { t } = useText();
  const inspection = () => props.inspection;
  const ready = () => {
    const result = inspection();
    return result && !props.checking && !result.problem && !result.registered ? result : null;
  };
  const multi = () => {
    const result = ready();
    return result?.multi ? result : null;
  };
  return (
    <>
      <SlidingTabs.Root
        value={props.mode}
        onChange={(value) => props.onMode(value === "new" ? "new" : "existing")}
        class="channel-project-tabs"
      >
        <SlidingTabs.List aria-label={t("channel.project.kind")}>
          <LabelTooltip content={t("channel.project.existingTooltip")}>
            <LabelTooltipTrigger as={SlidingTabs.Trigger} value="existing">
              <FolderOpen aria-hidden="true" />
              {t("channel.project.existing")}
            </LabelTooltipTrigger>
          </LabelTooltip>
          <LabelTooltip content={t("channel.project.newTooltip")}>
            <LabelTooltipTrigger as={SlidingTabs.Trigger} value="new">
              <FolderPlus aria-hidden="true" />
              {t("channel.project.new")}
            </LabelTooltipTrigger>
          </LabelTooltip>
        </SlidingTabs.List>
      </SlidingTabs.Root>
      <fieldset class="channel-project-folder">
        <legend>{t("channel.project.folder")}</legend>
        <div class="channel-project-folder-row">
          <Input
            size="lg"
            aria-label={t("channel.project.folder")}
            placeholder={
              props.mode === "new" && inspection()?.action === "create" && !props.path
                ? inspection()?.folder
                : t("channel.project.folderPlaceholder")
            }
            spellcheck={false}
            value={props.path}
            onValueChange={props.onPath}
          />
          <Show when={props.onBrowse}>
            {(browse) => (
              <Button type="button" variant="outline" size="lg" onClick={() => browse()()}>
                <FolderOpen aria-hidden="true" />
                {t("channel.project.browse")}
              </Button>
            )}
          </Show>
        </div>
        <div class="channel-project-chips" aria-live="polite">
          <Show when={props.checking}>
            <Chip
              tone="info"
              icon={<LoaderCircle class="channel-project-spin" aria-hidden="true" />}
              label={t("channel.project.checking")}
            />
          </Show>
          <Show when={props.checking ? null : inspection()}>
            {(result) => (
              <>
                <Show when={result().problem}>
                  {(problem) => (
                    <Chip
                      tone="danger"
                      icon={<TriangleAlert aria-hidden="true" />}
                      label={t(PROBLEM_LABEL[problem()])}
                      detail={result().detail || result().folder || undefined}
                    />
                  )}
                </Show>
                <Show when={result().registered}>
                  <Chip
                    tone="info"
                    icon={<History aria-hidden="true" />}
                    label={t("channel.project.registered")}
                    detail={`${t("channel.project.registeredTooltip")} ${result().folder}`}
                  />
                </Show>
              </>
            )}
          </Show>
          <Show when={ready()}>
            {(result) => (
              <Show
                when={result().action === "use"}
                fallback={
                  <Chip
                    tone="info"
                    icon={<FolderPlus aria-hidden="true" />}
                    label={t("channel.project.createRepo")}
                    detail={t("channel.project.createRepoTooltip", { path: result().folder })}
                  />
                }
              >
                <Chip
                  tone="ok"
                  icon={<CircleCheck aria-hidden="true" />}
                  label={t("channel.project.inPlace")}
                  detail={`${t("channel.project.inPlaceTooltip")} ${result().folder}`}
                />
                <Show when={!result().multi}>
                  <Uncommitted count={result().repos[0]?.uncommitted ?? null} />
                </Show>
              </Show>
            )}
          </Show>
        </div>
      </fieldset>
      <Show when={multi()}>
        {(result) => (
          <fieldset class="channel-picker channel-project-repos">
            <legend>
              <LabelTooltip content={t("channel.project.reposTooltip")}>
                <LabelTooltipTrigger as="span" tabindex={0}>
                  {t("channel.project.repos")}
                </LabelTooltipTrigger>
              </LabelTooltip>
              <Show when={!props.chosen.length}>
                <Chip tone="warn" icon={<TriangleAlert aria-hidden="true" />} label={t("channel.project.noRepo")} />
              </Show>
            </legend>
            <div class="channel-project-repo-list">
              <For each={result().repos}>
                {(repo) => (
                  <label class="channel-project-repo" for={`channel-project-repo-${repo.name}`}>
                    <Checkbox
                      id={`channel-project-repo-${repo.name}`}
                      checked={props.chosen.includes(repo.name)}
                      onChange={(event) => props.onChoose(repo.name, event.currentTarget.checked)}
                    />
                    <GitBranch class="channel-project-repo-icon" aria-hidden="true" />
                    <span class="channel-project-repo-name" title={repo.path}>
                      {repo.name}
                    </span>
                    <Uncommitted count={repo.uncommitted} />
                  </label>
                )}
              </For>
            </div>
          </fieldset>
        )}
      </Show>
      <fieldset class="channel-picker channel-project-team">
        <legend>{t("channel.project.team")}</legend>
        <div class="channel-picker-body">
          <For each={props.leads}>
            {(agent, index) => (
              <div class="channel-picker-entry channel-project-lead">
                <ChannelMemberRow
                  agent={agent}
                  fallbackName={agent.name}
                  description={agent.title}
                  actions={
                    <Show
                      when={index() === 0}
                      fallback={
                        <LabelTooltip content={t("channel.project.locked")}>
                          <LabelTooltipTrigger as="span" tabindex={0} class="channel-project-lock">
                            <Lock aria-label={t("channel.project.locked")} />
                          </LabelTooltipTrigger>
                        </LabelTooltip>
                      }
                    >
                      <Badge variant="primary-light" class="channel-project-chip">
                        <Crown aria-hidden="true" />
                        {t("channel.project.lead")}
                      </Badge>
                    </Show>
                  }
                />
              </div>
            )}
          </For>
        </div>
      </fieldset>
    </>
  );
}
