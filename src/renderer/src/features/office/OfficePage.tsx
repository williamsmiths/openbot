import { IconButton, LocateFixed, Maximize2, ZoomIn, ZoomOut } from "@openbot/ui";
import { PageHeader } from "@openbot/ui/features/window/PageHeader";
import { useText } from "@openbot/ui/text";
import { prefersReducedMotion } from "@openbot/ui/utils";
import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { useNavigation } from "../../navigation";
import { useTurns } from "../../turns";
import { createAgentActivity } from "../agents/agent-activity";
import { useAgents } from "../agents/agents-context";
import { usagePort } from "../usage/usage-port";
import { createPageHeaderFrame } from "../window/page-header-frame";
import { OfficeAgentSheet } from "./OfficeAgentSheet";
import { OfficeCamera } from "./office-camera";
import { agentShirt, officeOrigin, officeStatus } from "./office-model";
import { STAGE_BACKGROUND } from "./office-paint";
import { OfficeScene, ORIGIN_TINT } from "./office-scene";
import type { OfficeStatus } from "./office-sprites";
import { createOfficeUsage } from "./office-usage";

/**
 * The office page: every agent of the server as a pixel person at a desk. A person types while its
 * agent works, envelopes bring new turns from the channel screen, and badges show 30-day tokens.
 */
export function OfficePage(props: { serverId: string }) {
  const { t, format } = useText();
  const { agentList } = useAgents();
  const { turnProgress } = useTurns();
  const { agentMoods } = createAgentActivity();
  const { selectAgent } = useNavigation();
  const headerFrame = createPageHeaderFrame();
  const { usage, refreshSoon } = createOfficeUsage(() => props.serverId);
  const reduceMotion = prefersReducedMotion();
  const scene = new OfficeScene(reduceMotion);
  const camera = new OfficeCamera();
  const [selected, setSelected] = createSignal<string | null>(null);
  const [following, setFollowing] = createSignal(false);
  let focus: string | null = null;

  const people = createMemo(() =>
    agentList().map((agent) => ({
      agent,
      color: agentShirt(agent),
      status: officeStatus(agentMoods()[agent.id], turnProgress()[agent.id]?.activity),
    })),
  );
  const seated = createMemo(() => people().slice(0, OfficeScene.capacity));
  const chosen = createMemo(() => people().find((person) => person.agent.id === selected()));

  let canvas: HTMLCanvasElement | undefined;
  let stage: HTMLDivElement | undefined;
  let zoomLabel: HTMLSpanElement | undefined;
  const badges = new Map<string, HTMLElement>();

  const syncFollow = (on: boolean) => {
    camera.follow = on;
    setFollowing(on);
  };
  const zoomBy = (factor: number) => {
    syncFollow(false);
    camera.zoomAt(factor, camera.stageWidth / 2, camera.stageHeight / 2);
  };

  onSettled(() => {
    const view = canvas;
    const box = stage;
    const context = view?.getContext("2d");
    if (!view || !box || !context) return;
    let ratio = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      const rect = box.getBoundingClientRect();
      ratio = Math.min(2, window.devicePixelRatio || 1);
      view.width = Math.round(rect.width * ratio);
      view.height = Math.round(rect.height * ratio);
      camera.resize(rect.width, rect.height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(box);
    resize();

    const previous = new Map<string, OfficeStatus>();
    let last = performance.now();
    let frame = 0;
    // The art changes every 100–250 ms, so about 30 frames a second is enough; a hidden window draws none.
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (document.hidden || now - last < 32) return;
      try {
        draw(now);
      } catch (error) {
        // One bad frame must not stop the office; the next frame tries again.
        reportError(error);
      }
    };
    const draw = (now: number) => {
      const list = seated().map((person) => ({ id: person.agent.id, color: person.color, status: person.status }));
      for (const person of list) {
        if (person.status === "delegating" && previous.get(person.id) !== "delegating") scene.delegate(person.id);
        if (person.status !== "idle" && previous.get(person.id) === "idle") focus = person.id;
        previous.set(person.id, person.status);
      }
      scene.sync(list);
      scene.update(Math.min(50, now - last));
      last = now;
      const date = new Date();
      scene.render(now, date.getHours() + date.getMinutes() / 60);
      camera.approach(scene.headOf(selected() ?? focus ?? ""));
      camera.present(context, scene.world, ratio, STAGE_BACKGROUND);
      if (zoomLabel) zoomLabel.textContent = `${camera.percent()}%`;
      for (const [id, badge] of badges) {
        const head = scene.headOf(id);
        if (!badge.isConnected || !head) {
          if (!badge.isConnected) badges.delete(id);
          continue;
        }
        const point = camera.toScreen(head.x + 11, head.y + 6);
        const transform = `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px)`;
        if (badge.style.transform !== transform) badge.style.transform = transform;
      }
    };
    frame = requestAnimationFrame(tick);

    const unsubscribe = usagePort().agent.onScopedEvent(({ serverId, event }) => {
      if (serverId !== props.serverId) return;
      if (event.type === "turn-started") {
        scene.arrive(event.agentId, officeOrigin(event.origin));
        focus = event.agentId;
      } else if (event.type === "turn-completed") {
        scene.complete(event.agentId);
        refreshSoon();
      }
    });

    // Wheel zoom must cancel the page scroll, so the listener is not passive.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      syncFollow(false);
      const rect = view.getBoundingClientRect();
      camera.zoomAt(Math.exp(-event.deltaY * 0.0015), event.clientX - rect.left, event.clientY - rect.top);
    };
    view.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      unsubscribe();
      view.removeEventListener("wheel", wheel);
    };
  });

  // Drag to pan, pinch to zoom, tap to pick an agent.
  const pointers = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let pinch = 0;
  const onPointerDown = (event: PointerEvent) => {
    canvas?.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved = 0;
    const [a, b] = [...pointers.values()];
    pinch = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const onPointerMove = (event: PointerEvent) => {
    const point = pointers.get(event.pointerId);
    if (!point) return;
    const dx = event.clientX - point.x;
    const dy = event.clientY - point.y;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 4) syncFollow(false);
    const [a, b] = [...pointers.values()];
    if (a && b && canvas) {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = canvas.getBoundingClientRect();
      if (pinch) camera.zoomAt(distance / pinch, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
      pinch = distance;
    } else camera.pan(dx, dy);
  };
  const onPointerUp = (event: PointerEvent) => {
    const tap = pointers.size === 1 && moved < 5;
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (!tap || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const world = camera.toWorld(event.clientX - rect.left, event.clientY - rect.top);
    const id = scene.pick(world.x, world.y);
    setSelected(id);
    if (id) focus = id;
  };

  return (
    <div class="office-page">
      <PageHeader title={t("app.office.title")} frame={headerFrame()}>
        <Show when={usage.phase === "ready"}>
          <span class="office-total">{t("app.office.total", { tokens: format.compact(usage.total) })}</span>
        </Show>
      </PageHeader>
      <div class="office-stage" ref={stage}>
        <canvas
          class="office-canvas"
          ref={canvas}
          role="img"
          aria-label={t("app.office.sceneLabel")}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={(event) => {
            pointers.delete(event.pointerId);
            pinch = 0;
          }}
        />
        <div class="office-overlay" aria-hidden="true">
          <For each={usage.phase === "ready" ? seated() : []}>
            {(person) => (
              <span
                class="office-badge"
                data-live={person.status !== "idle" ? "" : undefined}
                ref={(element) => badges.set(person.agent.id, element)}
              >
                {format.compact(usage.tokens[person.agent.id] ?? 0)}
              </span>
            )}
          </For>
        </div>
        <Show when={agentList().length === 0}>
          <p class="office-empty">{t("app.office.empty")}</p>
        </Show>
        <Show when={chosen()}>
          {(person) => (
            <OfficeAgentSheet
              agent={person().agent}
              color={person().color}
              status={person().status}
              step={turnProgress()[person().agent.id]?.detail}
              tokens={usage.phase === "ready" ? (usage.tokens[person().agent.id] ?? 0) : undefined}
              onOpenChat={() => selectAgent(person().agent.id)}
              onClose={() => setSelected(null)}
            />
          )}
        </Show>
        <div class="office-controls">
          <span class="office-zoom" ref={zoomLabel} />
          <IconButton
            label={t("app.office.follow")}
            variant={following() ? "secondary" : "ghost"}
            size="icon-sm"
            aria-pressed={following() ? "true" : "false"}
            onClick={() => syncFollow(!following())}
          >
            <LocateFixed />
          </IconButton>
          <IconButton label={t("app.office.zoomOut")} variant="ghost" size="icon-sm" onClick={() => zoomBy(1 / 1.4)}>
            <ZoomOut />
          </IconButton>
          <IconButton label={t("app.office.zoomIn")} variant="ghost" size="icon-sm" onClick={() => zoomBy(1.4)}>
            <ZoomIn />
          </IconButton>
          <IconButton
            label={t("app.office.fit")}
            variant="ghost"
            size="icon-sm"
            onClick={() => {
              syncFollow(false);
              camera.zoom = camera.fitZoom();
              camera.clamp();
            }}
          >
            <Maximize2 />
          </IconButton>
        </div>
      </div>
      <footer class="office-footer">
        <span class="office-legend-title">{t("app.office.legend")}</span>
        <span class="office-legend" style={{ "--office-dot": ORIGIN_TINT.user }}>
          {t("app.office.origin.user")}
        </span>
        <span class="office-legend" style={{ "--office-dot": ORIGIN_TINT.routine }}>
          {t("app.office.origin.routine")}
        </span>
        <span class="office-legend" style={{ "--office-dot": ORIGIN_TINT.agent }}>
          {t("app.office.origin.agent")}
        </span>
        <span class="office-legend" style={{ "--office-dot": ORIGIN_TINT.unknown }}>
          {t("app.office.origin.unknown")}
        </span>
        <Show when={agentList().length > OfficeScene.capacity}>
          <span class="office-more">
            {t("app.office.moreAgents", { count: agentList().length - OfficeScene.capacity })}
          </span>
        </Show>
        <Show when={usage.phase === "unsupported"}>
          <span class="office-more">{t("app.office.usageUnavailable")}</span>
        </Show>
      </footer>
    </div>
  );
}
