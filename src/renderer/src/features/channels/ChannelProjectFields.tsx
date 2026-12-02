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
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  History,
  IconButton,
  Input,
  LabelTooltip,
  LabelTooltipTrigger,
  LoaderCircle,
  Lock,
  Plus,
  SlidingTabs,
  TriangleAlert,
  X,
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
  /** Paths of the repositories the owner keeps: of a folder that holds several, and of the extra places. */
  chosen: readonly string[];
  onChoose: (path: string, checked: boolean) => void;
  /** More places outside the folder: each a repository or a folder of several. */
  extras: readonly string[];
  /** Adds one more place; absent when the host does not take them, for a new product, or without a browser. */
  onAddExtra?: (() => void) | undefined;
  onRemoveExtra: (path: string) => void;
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
  /** The repository list: for a folder of several, or once a repository of another place is in. */
  const listed = () => {
    const result = ready();
    return result && (result.multi || result.repos.some((repo) => repo.extra)) ? result : null;
  };
  const noOwnRepo = () =>
    Boolean(listed()?.multi && !listed()?.repos.some((repo) => !repo.extra && props.chosen.includes(repo.path)));
  const parentOf = (path: string) => path.split("/").slice(0, -1).join("/") || "/";
  const lastOf = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;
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
          <Show when={props.onAddExtra}>
            {(add) => (
              <IconButton
                type="button"
                variant="outline"
                size="icon-lg"
                label={t("channel.project.addFolder")}
                tooltip={t("channel.project.addFolderTooltip")}
                onClick={() => add()()}
              >
                <Plus />
              </IconButton>
            )}
          </Show>
        </div>
        <Show when={props.extras.length}>
          <div class="channel-project-extras">
            <For each={props.extras}>
              {(extra) => (
                <div class="channel-project-extra">
                  <Folder class="channel-project-repo-icon" aria-hidden="true" />
                  <span class="channel-project-repo-name" title={extra}>
                    {lastOf(extra)}
                  </span>
                  <span class="channel-project-repo-where">{parentOf(extra)}</span>
                  <IconButton
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    label={t("channel.project.removeFolder", { folder: lastOf(extra) })}
                    onClick={() => props.onRemoveExtra(extra)}
                  >
                    <X />
                  </IconButton>
                </div>
              )}
            </For>
          </div>
        </Show>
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
                {/* With a repository list, each row shows its own count. */}
                <Show when={!listed()}>
                  <Uncommitted count={result().repos[0]?.uncommitted ?? null} />
                </Show>
              </Show>
            )}
          </Show>
        </div>
      </fieldset>
      <Show when={listed()}>
        {(result) => (
          <fieldset class="channel-picker channel-project-repos">
            <legend>
              <LabelTooltip content={t("channel.project.reposTooltip")}>
                <LabelTooltipTrigger as="span" tabindex={0}>
                  {t("channel.project.repos")}
                </LabelTooltipTrigger>
              </LabelTooltip>
              <Show when={noOwnRepo()}>
                <Chip tone="warn" icon={<TriangleAlert aria-hidden="true" />} label={t("channel.project.noRepo")} />
              </Show>
            </legend>
            <div class="channel-project-repo-list">
              <For each={result().repos}>
                {(repo, index) => (
                  <label class="channel-project-repo" for={`channel-project-repo-${index()}`}>
                    {/* The project folder that is one repository always stays; only the others can be left out. */}
                    <Checkbox
                      id={`channel-project-repo-${index()}`}
                      checked={!repo.extra && !result().multi ? true : props.chosen.includes(repo.path)}
                      disabled={!repo.extra && !result().multi}
                      onChange={(event) => props.onChoose(repo.path, event.currentTarget.checked)}
                    />
                    <GitBranch class="channel-project-repo-icon" aria-hidden="true" />
                    <span class="channel-project-repo-name" title={repo.path}>
                      {repo.name}
                    </span>
                    <Show when={repo.extra}>
                      <span class="channel-project-repo-where">{parentOf(repo.path)}</span>
                    </Show>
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
