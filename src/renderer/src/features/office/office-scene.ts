import { drawBackground, type Skyline } from "./office-background";
import { buildProps, type Prop } from "./office-furniture";
import {
  CHANNEL_SCREEN,
  DESK_SLOTS,
  type Desk,
  type Point,
  pantrySpot,
  type RoomId,
  route,
  type Spot,
  seatOf,
} from "./office-geometry";
import { drawChair, drawDesk, drawEnvelope, drawStatusMark, drawWallLife } from "./office-marks";
import { BACK_WALL, darkTone, Painter, TILE_X, WORLD_H, WORLD_W, wx, wy } from "./office-paint";
import { signProps } from "./office-signs";
import { drawNight, drawSunlight, drawWindows, lightAt } from "./office-sky";
import { type Actor, drawPerson, headOf, lookFor, type OfficeStatus } from "./office-sprites";
import { OfficeStaff } from "./office-staff";
import { walkAlong } from "./office-walk";

/** What the page tells the scene about one agent. */
export interface OfficeAgentInput {
  id: string;
  color: string;
  status: OfficeStatus;
  /** The index of the agent's desk in `DESK_SLOTS`. */
  desk: number;
}

/** Who started a turn: the envelope that brings it has the colour of its origin. */
export type OfficeOrigin = "user" | "routine" | "agent" | "unknown";
export const ORIGIN_TINT: Record<OfficeOrigin, string> = {
  user: "#3c8fd8",
  routine: "#8f62c4",
  agent: "#e0902a",
  unknown: "#e05656",
};

interface Person {
  actor: Actor;
  desk: Desk;
  /** The desk seat, the spot the person returns to. */
  seat: Spot;
  /** Where the person is or is going. */
  at: Spot;
  path: Point[];
  /** The route points reached since the person last left a spot, so a walk can turn back the same way. */
  trail: Point[];
  /** Idle people sometimes walk to the pantry: when the next walk may start, and when a break ends. */
  breakAt: number;
  breakUntil: number;
}

interface Envelope {
  agentId: string;
  /** True when the envelope goes from the agent to the channel screen. */
  outgoing: boolean;
  start: number;
  tint: string;
}

const WALK_SPEED = 0.0034;
const ENVELOPE_MS = 1500;
const SCREEN_POINT = { x: wx(CHANNEL_SCREEN.x), y: wy(CHANNEL_SCREEN.y) - 40 };

/** The office: its people, their walks and envelopes, drawn on one world canvas. */
export class OfficeScene {
  readonly world: HTMLCanvasElement;
  /** Draws the room in the dark tone. */
  private readonly painter: Painter;
  /** Draws the people, the windows and the marks in their own colours. */
  private readonly plain: Painter;
  private readonly background: HTMLCanvasElement;
  private readonly skylines: Skyline[];
  private readonly props: Prop[];
  private readonly people = new Map<string, Person>();
  private envelopes: Envelope[] = [];
  private bars: { color: string; at: number }[] = [];
  private readonly staff = new OfficeStaff();
  /** The room names on the signs, in the user's language; no signs show until the page sets them. */
  signs: Readonly<Record<RoomId, string>> | null = null;
  /** The sign props of `signsBuilt`, kept so a frame does not build them again. */
  private signList: Prop[] = [];
  private signsBuilt: Readonly<Record<RoomId, string>> | null = null;
  /** Scene time in milliseconds. */
  private clock = 0;

  constructor(private readonly reduceMotion: boolean) {
    this.world = document.createElement("canvas");
    this.world.width = WORLD_W;
    this.world.height = WORLD_H;
    const context = this.world.getContext("2d");
    this.background = document.createElement("canvas");
    this.background.width = WORLD_W;
    this.background.height = WORLD_H;
    const backgroundContext = this.background.getContext("2d");
    if (!context || !backgroundContext) throw new Error("Canvas 2D is not available.");
    this.painter = new Painter(context, darkTone);
    this.plain = new Painter(context);
    this.skylines = drawBackground(new Painter(backgroundContext, darkTone));
    this.props = buildProps();
  }

  /** The number of desks: agents after these have no place on the floor. */
  static readonly capacity = DESK_SLOTS.length;

  /** Adds, updates and removes people so that they match `agents`, in desk order. */
  sync(agents: readonly OfficeAgentInput[]): void {
    const seen = new Set<string>();
    agents.forEach((agent, index) => {
      const slot = DESK_SLOTS[agent.desk];
      if (!slot) return;
      seen.add(agent.id);
      let person = this.people.get(agent.id);
      if (!person || person.desk !== slot) {
        const seat = seatOf(slot);
        person = {
          actor: {
            id: agent.id,
            color: agent.color,
            look: lookFor(agent.id),
            x: seat.x,
            y: seat.y,
            seated: true,
            walking: false,
            front: true,
            facing: 0,
            side: 0,
            status: agent.status,
            hopUntil: 0,
            handUntil: 0,
          },
          desk: slot,
          seat,
          at: seat,
          path: [],
          trail: [],
          breakAt: this.clock + 20_000 + index * 7_000,
          breakUntil: 0,
        };
        this.people.set(agent.id, person);
      }
      person.actor.color = agent.color;
      person.actor.status = agent.status;
      if (agent.status !== "idle" && person.at !== person.seat) this.goHome(person);
    });
    for (const id of [...this.people.keys()]) if (!seen.has(id)) this.people.delete(id);
  }

  /** A turn starts: an envelope flies from the channel screen to the agent, who raises a hand. */
  arrive(agentId: string, origin: OfficeOrigin): void {
    const person = this.people.get(agentId);
    if (!person) return;
    this.envelopes.push({ agentId, outgoing: false, start: this.clock, tint: ORIGIN_TINT[origin] });
    this.bars = [...this.bars.slice(-4), { color: person.actor.color, at: this.clock }];
  }

  /** The agent hands work on: an envelope flies from the agent to the channel screen. */
  delegate(agentId: string): void {
    const person = this.people.get(agentId);
    if (!person) return;
    this.envelopes.push({ agentId, outgoing: true, start: this.clock, tint: person.actor.color });
  }

  /** A turn ends: the agent hops. */
  complete(agentId: string): void {
    const person = this.people.get(agentId);
    if (person) person.actor.hopUntil = this.clock + 1600;
  }

  /** The top of an agent's head in world pixels, or null when the agent has no desk. */
  headOf(agentId: string): { x: number; y: number } | null {
    const person = this.people.get(agentId);
    return person ? headOf(person.actor, this.clock) : null;
  }

  /** The world box around the occupied desks and the wall behind them, or null with no agents. */
  occupiedBox(): { x0: number; y0: number; x1: number; y1: number } | null {
    let box: { x0: number; y0: number; x1: number; y1: number } | null = null;
    for (const { desk } of this.people.values()) {
      const x0 = wx(desk.x) - TILE_X * 1.5;
      const x1 = wx(desk.x + 2) + TILE_X * 1.5;
      const y0 = desk.y < 9 ? wy(0) - BACK_WALL : wy(desk.y) - 60;
      const y1 = wy(desk.y + 1) + 36;
      box = box
        ? { x0: Math.min(box.x0, x0), y0: Math.min(box.y0, y0), x1: Math.max(box.x1, x1), y1: Math.max(box.y1, y1) }
        : { x0, y0, x1, y1 };
    }
    return box;
  }

  /**
   * Where the bottom edge of an agent's name plate goes, in world pixels: the middle of the desk, at
   * the foot of its front. The plate hangs on the desk, so it does not cover the row in front of it.
   */
  plateOf(agentId: string): { x: number; y: number } | null {
    const person = this.people.get(agentId);
    return person ? { x: wx(person.desk.x + 1), y: wy(person.desk.y + 1) - 4 } : null;
  }

  /** The agent whose head is nearest to a world point, within reach. */
  pick(x: number, y: number): string | null {
    let best: string | null = null;
    let distance = 22;
    for (const [id, person] of this.people) {
      const head = headOf(person.actor, this.clock);
      const d = Math.hypot(head.x - x, head.y + 14 - y);
      if (d < distance) {
        distance = d;
        best = id;
      }
    }
    return best;
  }

  private walk(person: Person, to: Spot): void {
    person.path = route(person.at, to);
    person.trail = [];
    person.at = to;
    person.actor.walking = true;
    person.actor.seated = false;
  }

  /**
   * Sends a person back to the desk. One on the way out turns back through the points already
   * reached, so the walk stays in the corridors.
   */
  private goHome(person: Person): void {
    if (!person.actor.walking) {
      this.walk(person, person.seat);
      return;
    }
    person.path = [...person.trail].reverse();
    person.path.push({ x: person.seat.x, y: person.seat.y });
    person.trail = [];
    person.at = person.seat;
  }

  /** Moves the people and ends finished envelopes. `elapsed` is in milliseconds. */
  update(elapsed: number): void {
    this.clock += elapsed;
    if (!this.reduceMotion) this.staff.update(elapsed, this.clock);
    for (const person of this.people.values()) {
      const { actor } = person;
      if (!actor.walking && actor.status === "idle" && !this.reduceMotion) {
        if (actor.seated && this.clock > person.breakAt) {
          person.breakUntil = Number.POSITIVE_INFINITY;
          this.walk(person, pantrySpot);
        } else if (!actor.seated && person.at === pantrySpot && this.clock > person.breakUntil) {
          person.breakAt = this.clock + 45_000 + Math.random() * 60_000;
          this.walk(person, person.seat);
        }
      }
      if (!actor.walking && person.at === pantrySpot && actor.status !== "idle") this.goHome(person);
      if (!actor.walking) continue;
      walkAlong(actor, person.path, elapsed * WALK_SPEED, person.trail);
      if (person.path.length === 0) {
        actor.walking = false;
        actor.side = 0;
        actor.front = person.at !== pantrySpot;
        actor.facing = 0;
        actor.seated = person.at !== pantrySpot;
        if (person.at === pantrySpot) person.breakUntil = this.clock + 4000;
      }
    }
    this.envelopes = this.envelopes.filter((envelope) => {
      const done = this.clock - envelope.start >= ENVELOPE_MS;
      if (done && !envelope.outgoing) {
        const person = this.people.get(envelope.agentId);
        if (person) person.actor.handUntil = this.clock + 900;
      }
      return !done;
    });
  }

  /** Draws the whole office for wall-clock `time` (ms, for animation) at local `hour`. */
  render(wallTime: number, hour: number): void {
    // With reduced motion every animation holds its first frame.
    const time = this.reduceMotion ? 0 : wallTime;
    const p = this.painter;
    const light = lightAt(hour);
    // The margin around the floor stays clear, so the page shows through it.
    p.ctx.clearRect(0, 0, WORLD_W, WORLD_H);
    p.ctx.drawImage(this.background, 0, 0);
    drawSunlight(p, light, time, this.reduceMotion);
    drawWindows(this.plain, this.skylines, light, time);
    drawWallLife(
      this.plain,
      this.bars.map((bar) => ({ color: bar.color, fresh: this.clock - bar.at < 1500 })),
      hour,
      time,
    );
    const items: Prop[] = [...this.props, ...this.staff.props(time, this.clock, this.reduceMotion)];
    if (this.signs) {
      if (this.signsBuilt !== this.signs) {
        this.signsBuilt = this.signs;
        this.signList = signProps(this.signs);
      }
      items.push(...this.signList);
    }
    for (const person of this.people.values()) {
      const { desk, actor } = person;
      items.push({ depth: desk.y - 0.45, draw: (painter) => drawChair(painter, desk) });
      items.push({
        depth: desk.y + 1,
        // The room is dark at every hour, so the desk lamps are always on.
        draw: (painter) => drawDesk(painter, desk, actor.color, actor.status),
      });
      items.push({
        depth: actor.y + (actor.seated ? -0.3 : 0),
        lit: true,
        draw: (painter) => drawPerson(painter, actor, time, this.clock, this.reduceMotion),
      });
    }
    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) item.draw(item.lit ? this.plain : p);
    const working = [...this.people.values()].filter((person) => person.actor.status !== "idle");
    drawNight(
      p,
      [...this.people.values()].map((person) => ({ x: wx(person.desk.x + 1.85), y: wy(person.desk.y + 0.3) - 26 })),
      working.map((person) => ({ x: wx(person.desk.x + 0.9), y: wy(person.desk.y + 0.3) - 30 })),
    );
    for (const person of this.people.values()) {
      const head = headOf(person.actor, this.clock);
      const mark =
        person.actor.status === "typing" || person.actor.status === "delegating" ? "idle" : person.actor.status;
      drawStatusMark(this.plain, mark, Math.round(head.x), Math.round(head.y) - 12, time);
    }
    for (const envelope of this.envelopes) {
      const person = this.people.get(envelope.agentId);
      if (!person) continue;
      const head = headOf(person.actor, this.clock);
      const progress = Math.min(1, (this.clock - envelope.start) / ENVELOPE_MS);
      if (envelope.outgoing) drawEnvelope(this.plain, head, SCREEN_POINT, progress, envelope.tint);
      else drawEnvelope(this.plain, SCREEN_POINT, head, progress, envelope.tint);
    }
  }
}
