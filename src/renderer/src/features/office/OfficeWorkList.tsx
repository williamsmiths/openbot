import { Button, ChevronDown, ChevronUp, CircleCheck, ListChecks } from "@openbot/ui";
import { useText } from "@openbot/ui/text";
import { createSignal, For, Show } from "solid-js";
import { STATUS_LABEL } from "./office-model";
import type { OfficeStatus } from "./office-sprites";

export interface OfficeWorkRow {
  id: string;
  name: string;
  color: string;
  status: OfficeStatus;
  step: string | undefined;
  /** When the turn started, as relative text; unknown for a turn that started before the page opened. */
  since: string | undefined;
}

export interface OfficeDoneRow {
  id: string;
  name: string;
  color: string;
  when: string;
}

/**
 * The work list on the floor: what each agent does now, then the turns that just ended. It starts
 * closed, as a title with a count, because the open list covers the Pantry.
 */
export function OfficeWorkList(props: {
  active: readonly OfficeWorkRow[];
  recent: readonly OfficeDoneRow[];
  selected: string | null;
  onPick: (agentId: string) => void;
}) {
  const { t } = useText();
  const [open, setOpen] = createSignal(false);
  return (
    <aside class="office-work" data-open={open() ? "" : undefined} aria-label={t("app.office.work.title")}>
      <Button
        variant="ghost"
        class="office-work-head"
        aria-expanded={open() ? "true" : "false"}
        onClick={() => setOpen(!open())}
      >
        <ListChecks aria-hidden="true" />
        <strong>{t("app.office.work.title")}</strong>
        <span class="office-work-count" data-busy={props.active.length > 0 ? "" : undefined}>
          {props.active.length}
        </span>
        <Show when={open()} fallback={<ChevronDown aria-hidden="true" />}>
          <ChevronUp aria-hidden="true" />
        </Show>
      </Button>
      <Show when={open()}>
        <OfficeWorkRows active={props.active} recent={props.recent} selected={props.selected} onPick={props.onPick} />
      </Show>
    </aside>
  );
}

function OfficeWorkRows(props: {
  active: readonly OfficeWorkRow[];
  recent: readonly OfficeDoneRow[];
  selected: string | null;
  onPick: (agentId: string) => void;
}) {
  const { t } = useText();
  return (
    <div class="office-work-body">
      <Show when={props.active.length > 0} fallback={<p class="office-work-empty">{t("app.office.work.empty")}</p>}>
        <ul class="office-work-list">
          <For each={props.active} keyed={(row) => row.id}>
            {(row) => (
              <li>
                <Button
                  variant="ghost"
                  class="office-work-row"
                  style={{ "--office-agent": row().color }}
                  aria-current={props.selected === row().id ? "true" : undefined}
                  onClick={() => props.onPick(row().id)}
                >
                  <span class="office-work-line">
                    <span class="office-work-name">{row().name}</span>
                    <span class="office-work-status" data-status={row().status}>
                      {t(STATUS_LABEL[row().status])}
                    </span>
                  </span>
                  <span class="office-work-step">{row().step || t("app.office.noStep")}</span>
                  <Show when={row().since}>{(since) => <span class="office-work-time">{since()}</span>}</Show>
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.recent.length > 0}>
        <h3 class="office-work-section">{t("app.office.work.recent")}</h3>
        <ul class="office-work-list">
          <For each={props.recent} keyed={(row) => row.id}>
            {(row) => (
              <li>
                <Button
                  variant="ghost"
                  class="office-work-row"
                  data-done=""
                  style={{ "--office-agent": row().color }}
                  onClick={() => props.onPick(row().id)}
                >
                  <span class="office-work-line">
                    <CircleCheck aria-hidden="true" />
                    <span class="office-work-name">{row().name}</span>
                    <span class="office-work-time">{row().when}</span>
                  </span>
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}
