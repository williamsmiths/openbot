import type { ProjectMemoryItem } from "@openbot/contracts/team-protocol/project-memory-v1";
import {
  Alert,
  AlertContent,
  AlertDescription,
  Ban,
  Button,
  Dialog,
  Field,
  Heading,
  IconButton,
  Input,
  Pencil,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  TriangleAlert,
  X,
} from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { createSignal, Show } from "solid-js";
import { useText } from "../../text";

export interface ProjectMemoryCorrection {
  title: string;
  body: string;
  aspect: string;
  trust: string;
  scope: string;
}

export interface ProjectMemoryDialogProps {
  item: ProjectMemoryItem;
  busy: boolean;
  menuMount?: HTMLElement | undefined;
  onClose: () => void;
}

function Shell(props: { title: string; icon: JSX.Element; onClose: () => void; children: JSX.Element }): JSX.Element {
  const { t } = useText();
  return (
    <Dialog.Root open onOpenChange={(open) => !open && props.onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay class="custom-provider-backdrop">
          <Dialog.Content as="section" class="custom-provider-dialog project-memory-dialog">
            <Dialog.Title class="sr-only">{props.title}</Dialog.Title>
            <header class="custom-provider-header">
              <span class="custom-provider-mark" aria-hidden="true">
                {props.icon}
              </span>
              <div class="custom-provider-title">
                <Heading as="h2" size="md">
                  {props.title}
                </Heading>
              </div>
              <IconButton
                class="custom-provider-close"
                label={t("common.close")}
                variant="ghost"
                onClick={props.onClose}
              >
                <X />
              </IconButton>
            </header>
            {props.children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PinnedWarning(props: { item: ProjectMemoryItem }): JSX.Element {
  const { t } = useText();
  return (
    <Show when={props.item.usage?.pinned_open}>
      {(count) => (
        <Alert tone="warning" report={false} role="status">
          <TriangleAlert aria-hidden="true" />
          <AlertContent>
            <AlertDescription>{t("server.projectMemory.pinnedWarning", { count: count() })}</AlertDescription>
          </AlertContent>
        </Alert>
      )}
    </Show>
  );
}

/** A new version of the item, pre-filled with the current one: the harness replaces the whole content. */
export function ProjectMemoryCorrectDialog(
  props: ProjectMemoryDialogProps & { onSave: (change: ProjectMemoryCorrection) => void },
): JSX.Element {
  const { t } = useText();
  const [form, setForm] = createSignal<ProjectMemoryCorrection>({
    title: props.item.title,
    body: props.item.body,
    aspect: props.item.aspect || "TO_BE",
    trust: props.item.trust === "HISTORICAL" ? "AUTHORITATIVE" : props.item.trust,
    scope: props.item.scope,
  });
  const edit = (patch: Partial<ProjectMemoryCorrection>) => setForm({ ...form(), ...patch });
  const Choice = (choice: { label: string; value: string; options: string[]; onChange: (value: string) => void }) => (
    <Field label={choice.label}>
      <Select<string>
        options={choice.options}
        value={choice.value}
        onChange={(value) => value && choice.onChange(value)}
        itemComponent={(item) => <SelectItem item={item.item}>{item.item.rawValue}</SelectItem>}
      >
        <SelectTrigger aria-label={choice.label}>
          <SelectValue<string>>{(state) => state.selectedOption()}</SelectValue>
        </SelectTrigger>
        <SelectContent mount={props.menuMount} />
      </Select>
    </Field>
  );
  return (
    <Shell
      title={t("server.projectMemory.correctTitle", { key: props.item.key })}
      icon={<Pencil />}
      onClose={props.onClose}
    >
      <form
        class="custom-provider-body"
        onSubmit={(event) => {
          event.preventDefault();
          if (form().title.trim()) props.onSave(form());
        }}
      >
        <div class="custom-provider-form">
          <PinnedWarning item={props.item} />
          <Field label={t("server.projectMemory.title")} required>
            <Input value={form().title} onValueChange={(title) => edit({ title })} />
          </Field>
          <Field label={t("server.projectMemory.body")}>
            <Textarea rows={6} value={form().body} onValueChange={(body) => edit({ body })} />
          </Field>
          <div class="project-memory-dialog-row">
            <Choice
              label={t("server.projectMemory.trust")}
              value={form().trust}
              options={["AUTHORITATIVE", "OBSERVED", "CANDIDATE"]}
              onChange={(trust) => edit({ trust })}
            />
            <Choice
              label={t("server.projectMemory.aspect")}
              value={form().aspect}
              options={["TO_BE", "AS_IS"]}
              onChange={(aspect) => edit({ aspect })}
            />
          </div>
          <Field label={t("server.projectMemory.scope")}>
            <Input value={form().scope} spellcheck={false} onValueChange={(scope) => edit({ scope })} />
          </Field>
        </div>
        <footer class="project-memory-dialog-footer">
          <Button type="button" variant="ghost" onClick={props.onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={props.busy || !form().title.trim()}>
            {t("server.projectMemory.save")}
          </Button>
        </footer>
      </form>
    </Shell>
  );
}

/** Ends the item with a reason; optionally merged into another key of the same project. */
export function ProjectMemoryDisableDialog(
  props: ProjectMemoryDialogProps & { onSave: (reason: string, mergeInto: string) => void },
): JSX.Element {
  const { t } = useText();
  const [reason, setReason] = createSignal("");
  const [mergeInto, setMergeInto] = createSignal("");
  return (
    <Shell
      title={t("server.projectMemory.disableTitle", { key: props.item.key })}
      icon={<Ban />}
      onClose={props.onClose}
    >
      <form
        class="custom-provider-body"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason().trim()) props.onSave(reason().trim(), mergeInto().trim());
        }}
      >
        <div class="custom-provider-form">
          <PinnedWarning item={props.item} />
          <Field label={t("server.projectMemory.reason")} required>
            <Textarea rows={3} value={reason()} onValueChange={setReason} />
          </Field>
          <Field label={t("server.projectMemory.mergeInto")}>
            <Input value={mergeInto()} spellcheck={false} onValueChange={setMergeInto} />
          </Field>
        </div>
        <footer class="project-memory-dialog-footer">
          <Button type="button" variant="ghost" onClick={props.onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="destructive" disabled={props.busy || !reason().trim()}>
            {t("server.projectMemory.disable")}
          </Button>
        </footer>
      </form>
    </Shell>
  );
}
