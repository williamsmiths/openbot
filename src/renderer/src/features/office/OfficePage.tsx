import type { AppTextKey } from "@openbot/i18n";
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
import { type OfficeDoneRow, OfficeWorkList, type OfficeWorkRow } from "./OfficeWorkList";
import { OfficeCamera } from "./office-camera";
import { assignDesks, type RoomId } from "./office-geometry";
import { agentShirt, officeOrigin, officeStatus, STATUS_LABEL } from "./office-model";
import { TILE_X } from "./office-paint";
import { OfficeScene, ORIGIN_TINT } from "./office-scene";
import type { OfficeStatus } from "./office-sprites";
import { createOfficeUsage } from "./office-usage";

/**
 * The office page: every agent of the server as a pixel person at a desk. A person types while its
 * agent works, envelopes bring new turns from the channel screen, and badges show 30-day tokens.
 */
/** The states whose current step shows in a bubble over the head. */
const SHOWS_STEP: ReadonlySet<OfficeStatus> = new Set([
  "thinking",
  "typing",
  "running",
  "delegating",
  "waiting",
  "failed",
]);

const DAY_MS = 24 * 60 * 60 * 1000;

const ROOM_NAME = {
  research: "app.office.room.research",
  lead: "app.office.room.lead",
  review: "app.office.room.review",
  pantry: "app.office.room.pantry",
  lobby: "app.office.room.lobby",
  dev: "app.office.room.dev",
  lounge: "app.office.room.lounge",
} as const satisfies Record<RoomId, AppTextKey>;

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
  // The person under the pointer: its name plate opens and shows the tokens and the last activity.
  const [hovered, setHovered] = createSignal<string | null>(null);
  let focus: string | null = null;

  const people = createMemo(() =>
    agentList().map((agent) => ({
      agent,
      color: agentShirt(agent),
      status: officeStatus(agentMoods()[agent.id], turnProgress()[agent.id]?.activity),
    })),
  );
  // Each agent gets a desk in the room of its role; the desks only change when the agents do.
  const desks = createMemo(() =>
    assignDesks(agentList().map((agent) => ({ id: agent.id, text: `${agent.name} ${agent.title}` }))),
  );
  const seated = createMemo(() =>
    people().flatMap((person) => {
      const desk = desks().get(person.agent.id);
      return desk === undefined ? [] : [{ ...person, desk }];
    }),
  );
  const chosen = createMemo(() => people().find((person) => person.agent.id === selected()));
  const signNames = createMemo(
    (): Record<RoomId, string> => ({
      research: t(ROOM_NAME.research),
      lead: t(ROOM_NAME.lead),
      review: t(ROOM_NAME.review),
      pantry: t(ROOM_NAME.pantry),
      lobby: t(ROOM_NAME.lobby),
      dev: t(ROOM_NAME.dev),
      lounge: t(ROOM_NAME.lounge),
    }),
  );

  // When each running turn started, and the turns that ended last, newest first. Both come from the
  // turn events this page has seen; a turn that started before the page opened has no start time.
  const [startedAt, setStartedAt] = createSignal<Record<string, number>>({});
  const [finished, setFinished] = createSignal<{ id: string; at: number }[]>([]);
  const markFinished = (id: string) => {
    setStartedAt(({ [id]: _ended, ...rest }) => rest);
    setFinished((list) => [{ id, at: Date.now() }, ...list.filter((entry) => entry.id !== id).slice(0, 4)]);
  };

  let canvas: HTMLCanvasElement | undefined;
  let stage: HTMLDivElement | undefined;
  let zoomLabel: HTMLSpanElement | undefined;
  const badges = new Map<string, HTMLElement>();
  const steps = new Map<string, HTMLElement>();
  // "5m ago" moves on by itself: the clock of the labels ticks every 15 seconds.
  const [now, setNow] = createSignal(Date.now());
  onSettled(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 15_000);
    // Provider update offers stay open in the top corner; the office hides them while it is open.
    document.documentElement.dataset.officeOpen = "";
    return () => {
      window.clearInterval(clock);
      delete document.documentElement.dataset.officeOpen;
    };
  });
  const agoAt = (at: number) => {
    const minutes = Math.max(0, Math.floor((now() - at) / 60_000));
    if (minutes < 1) return t("app.office.ago.now");
    if (minutes < 60) return t("app.office.ago.minutes", { count: minutes });
    if (minutes < 60 * 24) return t("app.office.ago.hours", { count: Math.floor(minutes / 60) });
    return t("app.office.ago.days", { count: Math.floor(minutes / (60 * 24)) });
  };
  const ago = (agent: { updatedAt?: string | null | undefined; time: string }) => {
    const at = agent.updatedAt ? Date.parse(agent.updatedAt) : Number.NaN;
    return Number.isNaN(at) ? agent.time : agoAt(at);
  };
  /** True for an agent with no activity in the last day: its name plate is dim. */
  const stale = (agent: { updatedAt?: string | null | undefined }) => {
    const at = agent.updatedAt ? Date.parse(agent.updatedAt) : Number.NaN;
    return !Number.isNaN(at) && now() - at > DAY_MS;
  };
  const working = createMemo<OfficeWorkRow[]>(() =>
    people()
      .filter((person) => person.status !== "idle" && person.status !== "done")
      .map((person) => {
        const started = startedAt()[person.agent.id];
        return {
          id: person.agent.id,
          name: person.agent.name,
          color: person.color,
          status: person.status,
          step: turnProgress()[person.agent.id]?.detail,
          since: started === undefined ? undefined : agoAt(started),
        };
      })
      .sort((a, b) => (startedAt()[a.id] ?? 0) - (startedAt()[b.id] ?? 0)),
  );
  // An agent that works again shows only in the running list.
  const recent = createMemo<OfficeDoneRow[]>(() =>
    finished().flatMap(({ id, at }) => {
      if (working().some((row) => row.id === id)) return [];
      const person = people().find((entry) => entry.agent.id === id);
      return person ? [{ id, name: person.agent.name, color: person.color, when: agoAt(at) }] : [];
    }),
  );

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
    let framed = false;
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
      const list = seated().map((person) => ({
        id: person.agent.id,
        color: person.color,
        status: person.status,
        desk: person.desk,
      }));
      for (const person of list) {
        if (person.status === "delegating" && previous.get(person.id) !== "delegating") scene.delegate(person.id);
        if (person.status !== "idle" && previous.get(person.id) === "idle") focus = person.id;
        // A turn can end before this page sees its event, so the end of the work also counts.
        const was = previous.get(person.id);
        if (was && was !== "idle" && was !== "done" && (person.status === "idle" || person.status === "done"))
          markFinished(person.id);
        previous.set(person.id, person.status);
      }
      scene.sync(list);
      scene.signs = signNames();
      // The first view frames the desks that have people, so a small team fills the stage.
      if (!framed && camera.stageWidth > 1) {
        const box = scene.occupiedBox();
        if (box) {
          camera.frame(box);
          framed = true;
        }
      }
      scene.update(Math.min(50, now - last));
      last = now;
      const date = new Date();
      scene.render(now, date.getHours() + date.getMinutes() / 60);
      camera.approach(scene.headOf(selected() ?? focus ?? ""));
      camera.present(context, scene.world, ratio);
      if (zoomLabel) zoomLabel.textContent = `${camera.percent()}%`;
      // Each desk's name plate hangs on the front of the desk and is not much wider than the desk.
      const plateWidth = `${Math.round(camera.scale(TILE_X * 2.9))}px`;
      for (const [id, bubble] of steps) {
        const head = scene.headOf(id);
        if (!bubble.isConnected || !head) {
          if (!bubble.isConnected) steps.delete(id);
          continue;
        }
        const point = camera.toScreen(head.x, head.y - 22);
        const transform = `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) translate(-50%, -100%)`;
        if (bubble.style.transform !== transform) bubble.style.transform = transform;
      }
      for (const [id, badge] of badges) {
        const plate = scene.plateOf(id);
        if (!badge.isConnected || !plate) {
          if (!badge.isConnected) badges.delete(id);
          continue;
        }
        const point = camera.toScreen(plate.x, plate.y);
        const transform = `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) translate(-50%, -100%)`;
        if (badge.style.transform !== transform) badge.style.transform = transform;
        if (badge.style.maxWidth !== plateWidth) badge.style.maxWidth = plateWidth;
      }
    };
    frame = requestAnimationFrame(tick);

    const unsubscribe = usagePort().agent.onScopedEvent(({ serverId, event }) => {
      if (serverId !== props.serverId) return;
      if (event.type === "turn-started") {
        scene.arrive(event.agentId, officeOrigin(event.origin));
        focus = event.agentId;
        setStartedAt((started) => ({ ...started, [event.agentId]: Date.now() }));
      } else if (event.type === "turn-completed") {
        scene.complete(event.agentId);
        refreshSoon();
        markFinished(event.agentId);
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
    if (!point) {
      if (!canvas || event.pointerType !== "mouse") return;
      const rect = canvas.getBoundingClientRect();
      const world = camera.toWorld(event.clientX - rect.left, event.clientY - rect.top);
      setHovered(scene.pick(world.x, world.y));
      return;
    }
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
  let lastTap: { id: string | null; at: number } = { id: null, at: 0 };
  const onPointerUp = (event: PointerEvent) => {
    const tap = pointers.size === 1 && moved < 5;
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (!tap || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const world = camera.toWorld(event.clientX - rect.left, event.clientY - rect.top);
    const id = scene.pick(world.x, world.y);
    // A second tap on the same person within a moment opens its chat; one tap opens its card.
    const double = id !== null && lastTap.id === id && event.timeStamp - lastTap.at < 400;
    lastTap = { id, at: event.timeStamp };
    if (double && id) {
      selectAgent(id);
      return;
    }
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
      <div class="office-body">
        <div class="office-floor">
          <div class="office-stage" ref={stage}>
            <canvas
              class="office-canvas"
              ref={canvas}
              role="img"
              aria-label={t("app.office.sceneLabel")}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerLeave={() => setHovered(null)}
              onPointerCancel={(event) => {
                pointers.delete(event.pointerId);
                pinch = 0;
              }}
            />
            <div class="office-overlay" aria-hidden="true">
              <For each={seated()} keyed={(person) => person.agent.id}>
                {(person) => (
                  <span
                    class="office-badge"
                    style={{ "--office-agent": person().color }}
                    data-status={person().status}
                    data-stale={person().status === "idle" && stale(person().agent) ? "" : undefined}
                    data-open={hovered() === person().agent.id || selected() === person().agent.id ? "" : undefined}
                    ref={(element) => badges.set(person().agent.id, element)}
                  >
                    <span class="office-badge-dot" />
                    <span class="office-badge-name">{person().agent.name}</span>
                    <span class="office-badge-meta">
                      <Show when={usage.phase === "ready"}>
                        <span>{format.compact(usage.tokens[person().agent.id] ?? 0)}</span>
                      </Show>
                      <span>{ago(person().agent)}</span>
                    </span>
                  </span>
                )}
              </For>
              <For
                each={seated().filter((person) => SHOWS_STEP.has(person.status))}
                keyed={(person) => person.agent.id}
              >
                {(person) => (
                  <span
                    class="office-step"
                    data-status={person().status}
                    ref={(element) => steps.set(person().agent.id, element)}
                  >
                    {turnProgress()[person().agent.id]?.detail || t(STATUS_LABEL[person().status])}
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
                  lastActive={ago(person().agent)}
                  onOpenChat={() => selectAgent(person().agent.id)}
                  onClose={() => setSelected(null)}
                />
              )}
            </Show>
            <OfficeWorkList
              active={working()}
              recent={recent()}
              selected={selected()}
              onPick={(id) => {
                setSelected(id);
                focus = id;
                syncFollow(true);
              }}
            />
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
              <IconButton
                label={t("app.office.zoomOut")}
                variant="ghost"
                size="icon-sm"
                onClick={() => zoomBy(1 / 1.4)}
              >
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
        <span class="office-staff-note">{t("app.office.staff")}</span>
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
