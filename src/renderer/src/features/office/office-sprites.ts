import { type Painter, shade, wx, wy } from "./office-paint";

/** What a person shows. `delegating` is a working turn that hands work on. */
export type OfficeStatus = "idle" | "thinking" | "typing" | "running" | "delegating" | "waiting" | "done" | "failed";

export type HairStyle = "short" | "spiky" | "long" | "bob" | "bun" | "cap";

export interface Look {
  style: HairStyle;
  skin: string;
  hair: string;
  glasses: boolean;
  cap: string;
}

/** A person in the office. Positions are floor tiles; times are scene milliseconds. */
export interface Actor {
  id: string;
  color: string;
  look: Look;
  x: number;
  y: number;
  seated: boolean;
  walking: boolean;
  front: boolean;
  facing: number;
  side: number;
  status: OfficeStatus;
  /** Scene time until which the person hops (a finished turn). */
  hopUntil: number;
  /** Scene time until which the person raises a hand (a new turn). */
  handUntil: number;
}

const STYLES: readonly HairStyle[] = ["short", "spiky", "long", "bob", "bun", "cap"];
const SKINS = ["#f1c7a0", "#f6d6b8", "#e8b48c", "#d9a47e", "#c68e62"];
const HAIRS = ["#2b1d14", "#1a1424", "#3a2418", "#6a3420", "#151515", "#4a2a18", "#2a2a2a", "#5a3a1a"];
const CAPS = ["#3c7fb8", "#a0522d", "#e05656", "#2f6b8a"];
const OUTLINE = "#2a1e24";

/** A stable look for an agent id, so a person looks the same on every open. */
export function lookFor(id: string): Look {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  const pick = <T>(list: readonly T[], salt: number, fallback: T): T => list[(hash >>> salt) % list.length] ?? fallback;
  return {
    style: pick(STYLES, 0, "short"),
    skin: pick(SKINS, 3, "#f1c7a0"),
    hair: pick(HAIRS, 6, "#2b1d14"),
    glasses: (hash >>> 9) % 4 === 0,
    cap: pick(CAPS, 11, "#3c7fb8"),
  };
}

type Pen = (dx: number, dy: number, w: number, h: number, color: string) => void;

function drawHead(a: Actor, q: Pen, view: "front" | "back" | "side", time: number) {
  const { hair, skin, style, cap, glasses } = a.look;
  const light = shade(hair, 1.7);
  const skinDark = shade(skin, 0.86);
  if (view === "back") {
    q(3, 0, 10, 1, hair);
    q(2, 1, 12, 12, hair);
    q(1, 3, 14, 8, hair);
    q(4, 1, 5, 1, light);
    q(3, 3, 2, 4, light);
    if (style === "long") q(1, 11, 14, 7, hair);
    if (style === "bob") q(1, 10, 14, 3, hair);
    if (style === "bun") q(5, -4, 6, 4, hair);
    if (style === "spiky") {
      q(3, -2, 2, 2, hair);
      q(7, -3, 2, 3, hair);
      q(11, -2, 2, 2, hair);
    }
    if (style === "cap") {
      q(2, 0, 12, 4, cap);
      q(1, 3, 14, 2, cap);
    }
    return;
  }
  if (view === "side") {
    q(4, 5, 10, 8, skin);
    q(13, 9, 2, 2, skinDark);
    q(3, 3, 10, 3, hair);
    q(1, 1, 9, 10, hair);
    q(4, 0, 9, 3, hair);
    q(5, 1, 4, 1, light);
    q(6, 8, 2, 3, skinDark);
    q(11, 8, 2, 2, "#1b1726");
    q(11, 8, 1, 1, "#ffffff");
    q(11, 11, 2, 1, "#b0605a");
    q(9, 10, 2, 1, "#ec9c94");
    if (style === "long") q(0, 6, 5, 12, hair);
    if (style === "bob") q(0, 6, 5, 6, hair);
    if (style === "bun") q(1, -3, 5, 4, hair);
    if (style === "cap") {
      q(2, 0, 12, 4, cap);
      q(10, 4, 6, 2, shade(cap, 0.8));
    }
    if (glasses) {
      q(10, 7, 4, 4, "#1b1726");
      q(11, 8, 2, 2, "#cfe8ff");
    }
    return;
  }
  q(2, 5, 12, 8, skin);
  q(3, 12, 10, 1, skinDark);
  q(3, 0, 10, 1, hair);
  q(2, 1, 12, 2, hair);
  q(1, 3, 14, 3, hair);
  q(4, 1, 4, 1, light);
  q(1, 5, 1, 4, hair);
  q(14, 5, 1, 4, hair);
  q(2, 5, 5, 1, hair);
  q(10, 5, 3, 1, hair);
  if (style === "spiky") {
    q(3, -2, 2, 2, hair);
    q(7, -3, 2, 3, hair);
    q(11, -2, 2, 2, hair);
  }
  if (style === "long") {
    q(0, 4, 2, 14, hair);
    q(14, 4, 2, 14, hair);
    q(2, 5, 12, 1, hair);
  }
  if (style === "bob") {
    q(0, 4, 2, 9, hair);
    q(14, 4, 2, 9, hair);
    q(2, 5, 12, 2, hair);
  }
  if (style === "bun") q(5, -4, 6, 4, hair);
  if (style === "cap") {
    q(2, 0, 12, 4, cap);
    q(1, 3, 14, 2, cap);
    q(2, 5, 12, 1, shade(cap, 0.75));
  }
  const o = a.facing < 0 ? -1 : a.facing > 0 ? 1 : 0;
  if (Math.floor((time + a.id.length * 370) / 120) % 30 === 0) {
    q(4 + o, 9, 2, 1, "#1b1726");
    q(10 + o, 9, 2, 1, "#1b1726");
  } else {
    q(4 + o, 8, 2, 2, "#1b1726");
    q(10 + o, 8, 2, 2, "#1b1726");
    q(4 + o, 8, 1, 1, "#ffffff");
    q(10 + o, 8, 1, 1, "#ffffff");
  }
  if (glasses) {
    q(3 + o, 7, 4, 1, "#1b1726");
    q(9 + o, 7, 4, 1, "#1b1726");
    q(3 + o, 10, 4, 1, "#1b1726");
    q(9 + o, 10, 4, 1, "#1b1726");
    q(7 + o, 8, 2, 1, "#1b1726");
  }
  q(3, 10, 2, 1, "#ec9c94");
  q(11, 10, 2, 1, "#ec9c94");
  if (a.status === "done") {
    q(6 + o, 11, 4, 1, "#9a4a46");
    q(7 + o, 12, 2, 1, "#9a4a46");
  } else if (a.status === "failed") {
    q(7 + o, 12, 2, 1, "#9a4a46");
    q(6 + o, 11, 1, 1, "#9a4a46");
    q(9 + o, 11, 1, 1, "#9a4a46");
  } else q(7 + o, 11, 2, 1, "#b0605a");
  if (a.status === "running") q(14, 4, 2, 3, "#9fd8ff");
}

function drawBody(a: Actor, L: number, T: number, time: number, clock: number, outline: string | null) {
  return (p: Painter) => {
    const view = a.walking && a.side ? "side" : a.front ? "front" : "back";
    const mirror = a.walking && a.side < 0;
    const q: Pen = (dx, dy, w, h, color) => p.px(L + (mirror ? 16 - dx - w : dx), T + dy, w, h, outline ?? color);
    const step = a.walking ? Math.floor(time / 140) % 2 : 0;
    const typing = a.seated && (a.status === "typing" || a.status === "running" || a.status === "delegating");
    const shirt = a.color;
    drawHead(a, q, view, time);
    q(6, 13, 4, 2, shade(a.look.skin, 0.86));
    if (view === "side") {
      q(4, 15, 9, 9, shirt);
      q(4, 15, 9, 1, shade(shirt, 1.18));
      q(4, 23, 9, 1, "#3a3040");
      const swing = step ? 2 : -2;
      q(7 + swing, 16, 3, 7, shade(shirt, 0.85));
      q(7 + swing, 23, 3, 2, a.look.skin);
      q(5 + swing, 24, 4, 6, "#2b2d42");
      q(7 - swing, 24, 4, 6, "#353850");
      q(5 + swing, 30, 6, 2, "#3a2a20");
      q(7 - swing, 30, 6, 2, "#4a3628");
      return;
    }
    q(2, 15, 12, 9, shirt);
    q(11, 15, 3, 9, shade(shirt, 0.82));
    q(2, 15, 12, 1, shade(shirt, 1.18));
    if (view === "front") {
      q(6, 15, 4, 1, shade(a.look.skin, 0.86));
      q(7, 16, 2, 1, shade(a.look.skin, 0.86));
    }
    q(2, 23, 12, 1, "#3a3040");
    const arm = a.walking ? (step ? -2 : 2) : 0;
    const tap = typing ? Math.floor(time / 160) % 2 : 0;
    if (a.handUntil > clock) {
      q(14, 6, 2, 9, shirt);
      q(14, 4, 2, 2, a.look.skin);
    } else {
      q(14, 16 + Math.max(0, -arm) - (typing ? 1 - tap : 0), 2, 7, shade(shirt, 0.82));
      q(14, 23 + Math.max(0, -arm), 2, 2, shade(a.look.skin, 0.86));
    }
    q(0, 16 + Math.max(0, arm) - tap, 2, 7, shirt);
    q(0, 23 + Math.max(0, arm) - tap, 2, 2, a.look.skin);
    if (a.seated) return;
    const lift = [step ? 2 : 0, step ? 0 : 2] as const;
    q(3, 24, 4, 6 - lift[0], "#2b2d42");
    q(9, 24, 4, 6 - lift[1], "#2b2d42");
    q(2, 30 - lift[0], 5, 2, "#3a2a20");
    q(9, 30 - lift[1], 5, 2, "#3a2a20");
  };
}

/** How high a hopping person is, in pixels. */
export const hopHeight = (a: Actor, clock: number) =>
  a.hopUntil > clock ? Math.abs(Math.sin((a.hopUntil - clock) / 110)) * 6 : 0;

/** The top of a person's head in world pixels. */
export function headOf(a: Actor, clock: number): { x: number; y: number } {
  return { x: wx(a.x), y: wy(a.y) - (a.seated ? 31 : 32) - hopHeight(a, clock) };
}

/** A person with a dark pixel outline, and the sparks of a working turn above a seated one. */
export function drawPerson(p: Painter, a: Actor, time: number, clock: number, reduceMotion: boolean): void {
  const L = Math.round(wx(a.x)) - 8;
  const feet = Math.round(wy(a.y));
  const typing = a.seated && (a.status === "typing" || a.status === "running" || a.status === "delegating");
  const bob = typing && Math.floor(time / 220) % 2 ? 1 : 0;
  const T = feet - (a.seated ? 31 : 32) - Math.round(hopHeight(a, clock)) + bob;
  if (!a.seated) {
    p.px(L, feet - 1, 16, 3, "rgba(60,40,25,.25)");
    p.px(L + 2, feet + 2, 12, 1, "rgba(60,40,25,.25)");
  }
  for (const [ox, oy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const)
    drawBody(a, L + ox, T + oy, time, clock, OUTLINE)(p);
  drawBody(a, L, T, time, clock, null)(p);
  if (typing && !reduceMotion)
    for (let i = 0; i < 3; i++) {
      const phase = (time / 900 + i / 3) % 1;
      const color = a.status === "running" ? "242,193,78" : "255,255,255";
      p.px(
        L + 4 + i * 4 + Math.round(Math.sin(phase * 6 + i) * 2),
        T - 4 - phase * 16,
        2,
        2,
        `rgba(${color},${1 - phase})`,
      );
    }
}
