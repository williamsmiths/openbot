import type { Prop } from "./office-furniture";
import { type Point, route, type Spot } from "./office-geometry";
import { type Painter, wx, wy } from "./office-paint";
import { type Actor, drawPerson, type Look } from "./office-sprites";
import { walkAlong } from "./office-walk";

/**
 * The office staff: a receptionist, a waiter, a cleaner and the office cat. They only make the floor
 * lively. They are not agents, use no tokens, have no name plate, and a tap does not pick them.
 */
type StaffKind = "reception" | "waiter" | "cleaner" | "cat";

interface Staff {
  kind: StaffKind;
  actor: Actor;
  /** The spots the person visits in turn; the receptionist has one and stays there. */
  stops: readonly Spot[];
  next: number;
  at: Spot;
  path: Point[];
  waitUntil: number;
  /** How long the person stays at each stop, in milliseconds. */
  pause: number;
  speed: number;
}

const WALK_SPEED = 0.0028;

function actorFor(id: string, color: string, look: Look, at: Spot): Actor {
  return {
    id,
    color,
    look,
    x: at.x,
    y: at.y,
    seated: false,
    walking: false,
    front: true,
    facing: 0,
    side: 0,
    status: "idle",
    hopUntil: 0,
    handUntil: 0,
  };
}

function staff(kind: StaffKind, color: string, look: Look, stops: readonly Spot[], pause: number, speed = 1): Staff {
  const first = stops[0] ?? { x: 0, y: 0, room: "lobby" };
  return {
    kind,
    actor: actorFor(`staff-${kind}`, color, look, first),
    stops,
    next: 1 % stops.length,
    at: first,
    path: [],
    waitUntil: 3000 + stops.length * 1500,
    pause,
    speed,
  };
}

/** The office staff and how they move. Stops are on the room lanes, which stay free of furniture. */
export class OfficeStaff {
  private readonly people: Staff[] = [
    staff(
      "reception",
      "#2f6b8a",
      { style: "bun", skin: "#f6d6b8", hair: "#3a2418", glasses: false, cap: "" },
      [{ x: 3.6, y: 14.5, room: "lobby" }],
      9000,
    ),
    staff(
      "waiter",
      "#f4f1ea",
      { style: "short", skin: "#e8b48c", hair: "#151515", glasses: false, cap: "" },
      [
        { x: 28.4, y: 4.4, room: "pantry" },
        { x: 14.2, y: 18.2, room: "dev" },
        { x: 10.8, y: 6.6, room: "lead" },
        { x: 3.4, y: 6.6, room: "research" },
        { x: 21.6, y: 6.6, room: "review" },
      ],
      2600,
    ),
    staff(
      "cleaner",
      "#5aa06a",
      { style: "cap", skin: "#d9a47e", hair: "#2a2a2a", glasses: false, cap: "#2f7a5a" },
      [
        { x: 4.6, y: 18.4, room: "lobby" },
        { x: 19.8, y: 18.2, room: "dev" },
        { x: 27.4, y: 18.6, room: "lounge" },
        { x: 6.4, y: 6.6, room: "research" },
        { x: 16.6, y: 6.6, room: "lead" },
      ],
      4200,
      0.8,
    ),
    staff(
      "cat",
      "#e8a050",
      { style: "short", skin: "#e8a050", hair: "#e8a050", glasses: false, cap: "" },
      [
        { x: 14.4, y: 6.6, room: "lead" },
        { x: 2.6, y: 6.6, room: "research" },
        { x: 23.8, y: 18.6, room: "lounge" },
        { x: 24.6, y: 6.6, room: "review" },
      ],
      7000,
      1.25,
    ),
  ];

  /** Moves the staff on. `clock` is the scene time in milliseconds. */
  update(elapsed: number, clock: number): void {
    for (const person of this.people) {
      const { actor } = person;
      if (person.kind === "reception") {
        // The receptionist waves now and then.
        if (clock > person.waitUntil) {
          actor.handUntil = clock + 900;
          person.waitUntil = clock + person.pause;
        }
        continue;
      }
      if (!actor.walking) {
        if (clock < person.waitUntil) continue;
        const to = person.stops[person.next];
        if (!to) continue;
        person.next = (person.next + 1) % person.stops.length;
        person.path = route(person.at, to);
        person.at = to;
        actor.walking = true;
      }
      walkAlong(actor, person.path, elapsed * WALK_SPEED * person.speed);
      if (person.path.length === 0) {
        actor.walking = false;
        actor.side = 0;
        actor.front = true;
        person.waitUntil = clock + person.pause;
      }
    }
  }

  /** The staff as props, so the scene sorts them with the furniture and the agents. */
  props(time: number, clock: number, reduceMotion: boolean): Prop[] {
    return this.people.map((person) => ({
      depth: person.actor.y,
      lit: true,
      draw: (p: Painter) => {
        if (person.kind === "cat") drawCat(p, person.actor, time, reduceMotion);
        else {
          if (person.kind === "cleaner") drawMop(p, person.actor, time, reduceMotion);
          drawPerson(p, person.actor, time, clock, reduceMotion);
          if (person.kind === "waiter") drawTray(p, person.actor);
        }
      },
    }));
  }
}

/** A tray with a cup, held at the side of the waiter. */
function drawTray(p: Painter, a: Actor): void {
  const x = Math.round(wx(a.x)) + (a.facing < 0 ? -14 : 6);
  const y = Math.round(wy(a.y)) - 17;
  p.px(x - 1, y - 1, 10, 4, "#2a1e24");
  p.px(x, y, 8, 2, "#c9ced6");
  p.px(x + 2, y - 5, 4, 5, "#2a1e24");
  p.px(x + 3, y - 4, 2, 4, "#ffffff");
}

/** A mop that sweeps while the cleaner stands still, and a yellow bucket. */
function drawMop(p: Painter, a: Actor, time: number, reduceMotion: boolean): void {
  const x = Math.round(wx(a.x));
  const feet = Math.round(wy(a.y));
  const sweep = a.walking || reduceMotion ? 0 : Math.round(Math.sin(time / 180) * 3);
  p.px(x - 13 + sweep, feet - 24, 2, 23, "#8a5a34");
  p.px(x - 17 + sweep, feet - 2, 10, 3, "#d8d8d0");
  p.px(x + 9, feet - 7, 8, 7, "#2a1e24");
  p.px(x + 10, feet - 6, 6, 6, "#f2c14e");
  p.px(x + 10, feet - 6, 6, 1, "#fff0a0");
}

/** The office cat: a small pixel sprite that faces the way it walks. */
function drawCat(p: Painter, a: Actor, time: number, reduceMotion: boolean): void {
  const flip = a.facing < 0 ? -1 : 1;
  const x0 = Math.round(wx(a.x));
  const feet = Math.round(wy(a.y));
  const step = a.walking && !reduceMotion ? Math.floor(time / 140) % 2 : 0;
  const q = (dx: number, dy: number, w: number, h: number, color: string) =>
    p.px(flip > 0 ? x0 + dx : x0 - dx - w, feet + dy, w, h, color);
  const fur = "#e8a050";
  const dark = "#b8702c";
  const line = "#2a1e24";
  p.px(x0 - 7, feet - 1, 14, 2, "rgba(60,40,25,.22)");
  q(-7, -8, 12, 7, line);
  q(-6, -7, 10, 5, fur);
  q(-4, -7, 2, 5, dark);
  q(0, -7, 2, 5, dark);
  q(3, -12, 7, 7, line);
  q(4, -11, 5, 5, fur);
  q(4, -13, 2, 2, line);
  q(7, -13, 2, 2, line);
  q(7, -9, 1, 1, line);
  const tail = a.walking || reduceMotion ? 0 : Math.round(Math.sin(time / 400) * 2);
  q(-9, -12 + tail, 2, 6 - tail, line);
  q(-6 + step, -2, 2, 2, line);
  q(2 - step, -2, 2, 2, line);
}
