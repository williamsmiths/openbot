/**
 * Pixel drawing for the office scene: crisp rectangles, shaded blocks and colour helpers.
 *
 * The scene is pixel art drawn on a canvas, so its colours are art data, not interface tokens. They
 * stay in the office modules, as generated-asset colours stay at their boundary.
 */

/** The size of a floor tile in world pixels: 24 wide, 18 deep (a 3/4 top-down view). */
export const TILE_X = 24;
export const TILE_Y = 18;
/** The floor, in tiles. */
export const FLOOR_W = 32;
export const FLOOR_D = 22;
/** Room around the floor: the back wall above it and a margin at the sides. */
export const ORIGIN_X = 16;
export const ORIGIN_Y = 78;
export const BACK_WALL = 66;
export const WORLD_W = ORIGIN_X * 2 + FLOOR_W * TILE_X;
export const WORLD_H = ORIGIN_Y + FLOOR_D * TILE_Y + 16;

/** World pixel x of a floor coordinate in tiles. */
export const wx = (x: number) => ORIGIN_X + x * TILE_X;
/** World pixel y of a floor coordinate in tiles. */
export const wy = (y: number) => ORIGIN_Y + y * TILE_Y;

function channels(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** A colour with alpha, from `#rrggbb`. */
export function hexA(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** A lighter (k > 1) or darker (k < 1) `#rrggbb`. */
export function shade(hex: string, k: number): string {
  const part = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * k)))
      .toString(16)
      .padStart(2, "0");
  return `#${channels(hex).map(part).join("")}`;
}

/** The colour between two `#rrggbb` colours. */
export function mix(a: string, b: string, k: number): string {
  const ca = channels(a);
  const cb = channels(b);
  const part = (i: 0 | 1 | 2) => Math.round(ca[i] * (1 - k) + cb[i] * k);
  return `rgb(${part(0)},${part(1)},${part(2)})`;
}

/** `#rrggbb` from a hue in degrees. */
export function hueColor(hue: number, saturation = 62, lightness = 60): string {
  const s = saturation / 100;
  const l = lightness / 100;
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const TONES = new Map<string, string>();
const COLOR_PARTS = /^rgba?\(([^)]+)\)$/;

/**
 * The dark tone of a colour: most of its hue goes, and it becomes a shade of the deep navy of the
 * app. The floor, the walls and the furniture use it, so the office reads as one dark room and the
 * people, the screens and the lamps are the bright parts. Accepts `#rrggbb`, `rgb()` and `rgba()`.
 */
export function darkTone(color: string): string {
  const known = TONES.get(color);
  if (known) return known;
  let alpha = 1;
  let rgb: number[];
  if (color.startsWith("#")) rgb = channels(color);
  else {
    const parts = COLOR_PARTS.exec(color)?.[1]?.split(",").map(Number) ?? [];
    rgb = [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
    alpha = parts[3] ?? 1;
  }
  const [r = 0, g = 0, b = 0] = rgb;
  const light = 0.3 * r + 0.59 * g + 0.11 * b;
  // The curve makes the mid tones darker, so the light parts of the room stand out from the floor.
  const curve = (light / 255) ** 0.35;
  const part = (value: number, scale: number, base: number) =>
    Math.round(base + Math.max(0, light + (value - light) * TONE_HUE) * curve * scale);
  const toned = `rgba(${part(r, 0.15, 7)},${part(g, 0.24, 14)},${part(b, 0.32, 22)},${alpha})`;
  TONES.set(color, toned);
  return toned;
}

/** How much of its own hue a toned colour keeps. */
const TONE_HUE = 0.55;

/** A seeded random number generator, so the skyline looks the same on every open. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Draws pixel shapes on one 2D context. With `tone`, every shape except `lit` gets that tone. */
export class Painter {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    private readonly tone?: (color: string) => string,
  ) {}

  /** A crisp rectangle at whole pixels. */
  px(x: number, y: number, w: number, h: number, color: string): void {
    this.lit(x, y, w, h, this.tone ? this.tone(color) : color);
  }

  /** A rectangle that keeps its colour on a toned painter: a screen, a lamp, an agent's colour. */
  lit(x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  /**
   * A block on the floor: an outline, the top face at height `z + h` and the front face from `z` to
   * `z + h`. Coordinates are tiles, heights are pixels.
   */
  blk(x: number, y: number, w: number, d: number, z: number, h: number, color: string, top?: string): void {
    const left = wx(x);
    const width = w * TILE_X;
    const topY = wy(y) - z - h;
    const depth = d * TILE_Y;
    const frontY = wy(y + d) - z - h;
    this.px(left - 1, topY - 1, width + 2, depth + h + 2, shade(color, 0.42));
    this.px(left, topY, width, depth, top ?? shade(color, 1.12));
    this.px(left, frontY, width, h, color);
    this.px(left, frontY, width, 1, shade(color, 1.3));
    this.px(left, frontY + h - 1, width, 1, shade(color, 0.7));
    this.px(left + width - 1, topY, 1, depth + h, shade(color, 0.8));
  }

  /** A soft shadow on the floor in front of a block. */
  shadow(x: number, y: number, w: number, d: number, alpha = 0.16): void {
    this.px(wx(x) + 3, wy(y) + 2, w * TILE_X, d * TILE_Y * 0.5 + 3, `rgba(70,45,25,${alpha})`);
  }

  /** A radial glow, added to what is below it. */
  glow(x: number, y: number, radius: number, rgb: string, alpha: number): void {
    const gradient = this.ctx.createRadialGradient(x, y, 1, x, y, radius);
    gradient.addColorStop(0, `rgba(${rgb},${alpha})`);
    gradient.addColorStop(1, `rgba(${rgb},0)`);
    this.ctx.fillStyle = gradient;
    this.ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
}
