import { drawBackground, type Skyline } from "./office-background";
import { buildProps, type Prop } from "./office-furniture";
import {
  CHANNEL_SCREEN,
  DESK_SLOTS,
  type Desk,
  type Point,
  pantrySpot,
  route,
  type Spot,
  seatOf,
} from "./office-geometry";
import { drawChair, drawDesk, drawEnvelope, drawStatusMark, drawWallLife } from "./office-marks";
import { Painter, WORLD_H, WORLD_W, wx, wy } from "./office-paint";
import { drawNight, drawSunlight, drawWindows, lightAt } from "./office-sky";
import { type Actor, drawPerson, headOf, lookFor, type OfficeStatus } from "./office-sprites";

/** What the page tells the scene about one agent. */
export interface OfficeAgentInput {
  id: string;
  color: string;
  status: OfficeStatus;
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
  private readonly painter: Painter;
  private readonly background: HTMLCanvasElement;
  private readonly skylines: Skyline[];
  private readonly props: Prop[];
  private readonly people = new Map<string, Person>();
  private envelopes: Envelope[] = [];
  private bars: { color: string; at: number }[] = [];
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
    this.painter = new Painter(context);
    this.skylines = drawBackground(new Painter(backgroundContext));
    this.props = buildProps();
  }

  /** The number of desks: agents after these have no place on the floor. */
  static readonly capacity = DESK_SLOTS.length;

  /** Adds, updates and removes people so that they match `agents`, in desk order. */
  sync(agents: readonly OfficeAgentInput[]): void {
    const seen = new Set<string>();
    agents.slice(0, OfficeScene.capacity).forEach((agent, index) => {
      const slot = DESK_SLOTS[index];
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
      let move = elapsed * WALK_SPEED;
      while (move > 0 && person.path.length > 0) {
        const next = person.path[0];
        if (!next) break;
        const dx = next.x - actor.x;
        const dy = next.y - actor.y;
        const d = Math.hypot(dx, dy);
        if (d > 0) {
          actor.front = dy > 0.01 || (Math.abs(dy) <= 0.01 && actor.front);
          if (Math.abs(dx) > 0.01) actor.facing = Math.sign(dx);
          if (dy < -0.01) actor.front = false;
          actor.side = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0;
        }
        if (d <= move) {
          actor.x = next.x;
          actor.y = next.y;
          person.trail.push(next);
          person.path.shift();
          move -= d;
        } else {
          actor.x += (dx / d) * move;
          actor.y += (dy / d) * move;
          move = 0;
        }
      }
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
    p.ctx.drawImage(this.background, 0, 0);
    drawSunlight(p, light, time, this.reduceMotion);
    drawWindows(p, this.skylines, light, time);
    drawWallLife(
      p,
      this.bars.map((bar) => ({ color: bar.color, fresh: this.clock - bar.at < 1500 })),
      hour,
      time,
    );
    const items: Prop[] = [...this.props];
    for (const person of this.people.values()) {
      const { desk, actor } = person;
      items.push({ depth: desk.y - 0.45, draw: (painter) => drawChair(painter, desk) });
      items.push({
        depth: desk.y + 1,
        draw: (painter) => drawDesk(painter, desk, actor.color, actor.status, light.night > 0.05),
      });
      items.push({
        depth: actor.y + (actor.seated ? -0.3 : 0),
        draw: (painter) => drawPerson(painter, actor, time, this.clock, this.reduceMotion),
      });
    }
    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) item.draw(p);
    const working = [...this.people.values()].filter((person) => person.actor.status !== "idle");
    drawNight(
      p,
      light,
      [...this.people.values()].map((person) => ({ x: wx(person.desk.x + 1.85), y: wy(person.desk.y + 0.3) - 26 })),
      working.map((person) => ({ x: wx(person.desk.x + 0.9), y: wy(person.desk.y + 0.3) - 30 })),
    );
    for (const person of this.people.values()) {
      const head = headOf(person.actor, this.clock);
      const mark =
        person.actor.status === "typing" || person.actor.status === "delegating" ? "idle" : person.actor.status;
      drawStatusMark(p, mark, Math.round(head.x), Math.round(head.y) - 12, time);
    }
    for (const envelope of this.envelopes) {
      const person = this.people.get(envelope.agentId);
      if (!person) continue;
      const head = headOf(person.actor, this.clock);
      const progress = Math.min(1, (this.clock - envelope.start) / ENVELOPE_MS);
      if (envelope.outgoing) drawEnvelope(p, head, SCREEN_POINT, progress, envelope.tint);
      else drawEnvelope(p, SCREEN_POINT, head, progress, envelope.tint);
    }
  }
}
