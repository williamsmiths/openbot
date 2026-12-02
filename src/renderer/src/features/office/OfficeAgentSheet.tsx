import { Button, IconButton, MessageSquare, X } from "@openbot/ui";
import type { AgentProfile } from "@openbot/ui/data";
import { useText } from "@openbot/ui/text";
import { Show } from "solid-js";
import { STATUS_LABEL } from "./office-model";
import type { OfficeStatus } from "./office-sprites";

/** The card of one agent over the office: who it is, what it uses, what it does now. */
export function OfficeAgentSheet(props: {
  agent: AgentProfile;
  color: string;
  status: OfficeStatus;
  step: string | undefined;
  tokens: number | undefined;
  lastActive: string;
  onOpenChat: () => void;
  onClose: () => void;
}) {
  const { t, format } = useText();
  return (
    <aside class="office-sheet" style={{ "--office-agent": props.color }} aria-label={props.agent.name}>
      <div class="office-sheet-head">
        <span class="office-sheet-swatch" />
        <div class="office-sheet-name">
          <strong>{props.agent.name}</strong>
          <Show when={props.agent.title}>{(title) => <small>{title()}</small>}</Show>
        </div>
        <IconButton label={t("common.close")} variant="ghost" size="icon-sm" onClick={props.onClose}>
          <X />
        </IconButton>
      </div>
      <dl class="office-sheet-facts">
        <dt>{t("app.office.model")}</dt>
        <dd>
          {props.agent.provider} · {props.agent.model}
        </dd>
        {/* Zero is a real count, so the row shows whenever the server reports usage. */}
        <Show when={props.tokens !== undefined}>
          <dt>{t("app.office.usage")}</dt>
          <dd>{t("app.office.tokens", { tokens: format.compact(props.tokens ?? 0) })}</dd>
        </Show>
        <dt>{t("app.office.state")}</dt>
        <dd>
          <span class="office-sheet-status" data-status={props.status}>
            {t(STATUS_LABEL[props.status])}
          </span>
        </dd>
        <dt>{t("app.office.lastActive")}</dt>
        <dd>{props.lastActive}</dd>
        <dt>{t("app.office.step")}</dt>
        <dd class="office-sheet-step">{props.step || t("app.office.noStep")}</dd>
      </dl>
      <Button variant="secondary" size="sm" onClick={props.onOpenChat}>
        <MessageSquare />
        {t("app.office.openChat")}
      </Button>
    </aside>
  );
}
