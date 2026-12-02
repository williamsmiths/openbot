import {
  BACK_WALL,
  FLOOR_D,
  FLOOR_W,
  type Painter,
  seeded,
  TILE_X,
  TILE_Y,
  WORLD_H,
  WORLD_W,
  wx,
  wy,
} from "./office-paint";

/** The windows on the back wall: start tile and width in tiles. */
export const WINDOWS: readonly (readonly [number, number])[] = [
  [1.0, 3.2],
  [5.0, 2.4],
  [19.6, 2.8],
  [24.4, 1.6],
];

/** One window's view: its rectangle in world pixels, the buildings in it and the stars of its sky. */
export interface Skyline {
  x: number;
  y: number;
  w: number;
  h: number;
  buildings: { x: number; w: number; h: number; lit: boolean[] }[];
  stars: [number, number][];
}

type FloorKind = "wood" | "tile" | "carpet";

function floorArea(
  p: Painter,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  c1: string,
  c2: string,
  kind: FloorKind,
) {
  p.px(wx(x0), wy(y0), (x1 - x0) * TILE_X, (y1 - y0) * TILE_Y, c1);
  for (let y = y0; y < y1; y++) {
    if (kind === "wood") {
      for (let x = x0 - (y % 2 ? 0.5 : 0); x < x1; x += 1.5) {
        const a = Math.max(x, x0);
        const b = Math.min(x + 1.5, x1);
        p.px(wx(a), wy(y), (b - a) * TILE_X - 1, TILE_Y / 2 - 1, (x * 2 + y) % 3 ? c1 : c2);
        p.px(wx(a), wy(y + 0.5), (b - a) * TILE_X - 1, TILE_Y / 2 - 1, (x * 2 + y + 1) % 3 ? c2 : c1);
      }
    } else if (kind === "tile") {
      for (let x = x0; x < x1; x++) p.px(wx(x), wy(y), TILE_X - 1, TILE_Y - 1, (x + y) % 2 ? c1 : c2);
    } else {
      for (let x = x0; x < x1; x++) if ((x * 7 + y * 3) % 5 === 0) p.px(wx(x) + 6, wy(y) + 5, 3, 2, c2);
    }
  }
}

function frame(p: Painter, x: number, w: number, z: number, h: number, color: string) {
  p.px(wx(x) - 2, wy(0) - z - h - 2, w * TILE_X + 4, h + 4, "#6b4a2e");
  p.px(wx(x), wy(0) - z - h, w * TILE_X, h, color);
}

/** Draws the parts that never change — floors, rugs, the back wall and its pictures — and returns the windows' views. */
export function drawBackground(p: Painter): Skyline[] {
  const random = seeded(5);
  const skylines: Skyline[] = [];
  p.px(0, 0, WORLD_W, WORLD_H, "#2a2433");
  floorArea(p, 0, 26, 0, 9, "#c99a6b", "#bf8f60", "wood");
  floorArea(p, 26, 32, 0, 9, "#eef2f0", "#cfe3df", "tile");
  floorArea(p, 0, 32, 9, 12, "#d9c9ad", "#cfbe9f", "tile");
  floorArea(p, 0, 9, 12, 22, "#e9e2d6", "#ded5c6", "tile");
  floorArea(p, 9, 22, 12, 22, "#8fb0cc", "#84a5c2", "carpet");
  floorArea(p, 22, 32, 12, 22, "#a9cc97", "#9cc08a", "carpet");
  // the corridor runner, the lobby mat and the rugs
  p.px(wx(0.6), wy(10.05), 30.8 * TILE_X, TILE_Y * 0.9, "#b4524f");
  p.px(wx(0.6), wy(10.05) + 2, 30.8 * TILE_X, 1, "#e0a070");
  p.px(wx(0.6), wy(10.95) - 3, 30.8 * TILE_X, 1, "#e0a070");
  p.px(wx(4.7), wy(21), 1.8 * TILE_X, TILE_Y * 0.8, "#8a6a4a");
  p.px(wx(14.2), wy(5.4), 4.6 * TILE_X, TILE_Y * 1.1, "#d9b38c");
  p.px(wx(14.4), wy(5.5), 4.2 * TILE_X, TILE_Y * 0.9, "#c79c74");
  p.px(wx(1.0), wy(18.1), 3.4 * TILE_X, TILE_Y * 2.4, "#c98f6a");
  p.px(wx(1.2), wy(18.3), 3.0 * TILE_X, TILE_Y * 2, "#d9a47e");
  p.px(wx(24.3), wy(14.8), 5.6 * TILE_X, TILE_Y * 3.4, "#93b882");
  // the back wall
  const width = FLOOR_W * TILE_X;
  p.px(wx(0), wy(0) - BACK_WALL, width, BACK_WALL, "#efe2cb");
  p.px(wx(0), wy(0) - 20, width, 20, "#dcc6a6");
  p.px(wx(0), wy(0) - 21, width, 2, "#f8efdf");
  p.px(wx(0), wy(0) - 4, width, 4, "#8a6a4e");
  p.px(wx(0), wy(0) - BACK_WALL - 6, width, 6, "#fbf5ea");
  p.px(wx(0), wy(0) - BACK_WALL, width, 1, "#cdb48f");
  for (let x = 0; x < FLOOR_W; x += 2) p.px(wx(x), wy(0) - 20, 1, 16, "#c9b08e");
  p.px(wx(26), wy(0) - BACK_WALL, 6 * TILE_X, BACK_WALL - 4, "#d8ece8");
  for (let x = 26; x < 32; x += 0.5)
    for (let z = 8; z < BACK_WALL; z += 8) p.px(wx(x), wy(0) - z, TILE_X / 2 - 1, 1, "#bcd9d3");
  // window frames; their views are drawn each frame, with the time of day
  for (const [x, w] of WINDOWS) {
    const left = wx(x);
    const top = wy(0) - 56;
    const span = w * TILE_X;
    const tall = 34;
    p.px(left - 3, top - 3, span + 6, tall + 6, "#ffffff");
    p.px(left - 3, top + tall + 1, span + 6, 3, "#d8cbb4");
    const buildings = Array.from({ length: 6 }, () => ({
      x: left + random() * (span - 8),
      w: 6 + random() * 8,
      h: 6 + random() * 14,
      lit: Array.from({ length: 8 }, () => random() > 0.5),
    }));
    const stars = Array.from({ length: 5 }, (): [number, number] => [random() * span, random() * 18]);
    skylines.push({ x: left, y: top, w: span, h: tall, buildings, stars });
  }
  // pictures and boards
  frame(p, 8.0, 0.6, 32, 14, "#f2c14e");
  frame(p, 18.2, 0.6, 34, 12, "#7fd3ff");
  p.px(wx(6.8), wy(0) - 52, TILE_X, 34, "#ffffff");
  const notes = ["#f2c14e", "#7fd3ff", "#ef6f8e"];
  for (let i = 0; i < 6; i++)
    p.px(wx(6.85) + (i % 2) * 11 + 2, wy(0) - 48 + Math.floor(i / 2) * 10, 8, 7, notes[i % 3] ?? "#f2c14e");
  frame(p, 22.9, 1.2, 28, 22, "#9cc08a");
  p.px(wx(22.9) + 6, wy(0) - 42, 16, 10, "#3f8f5a");
  p.px(wx(26.6), wy(0) - 58, 2.2 * TILE_X, 18, "#2f3a33");
  for (let i = 0; i < 3; i++) p.px(wx(26.6) + 5, wy(0) - 54 + i * 5, 22 + (i % 2) * 10, 2, "#f6f2e7");
  // the front edge of the floor and the side walls
  const sideHeight = FLOOR_D * TILE_Y + BACK_WALL + 18;
  p.px(wx(0), wy(FLOOR_D), width, 12, "#7a5a40");
  p.px(wx(0), wy(FLOOR_D), width, 2, "#9a7a58");
  p.px(wx(0) - 8, wy(0) - BACK_WALL - 6, 8, sideHeight, "#f2e6d0");
  p.px(wx(0) - 8, wy(0) - BACK_WALL - 6, 2, sideHeight, "#cdb48f");
  p.px(wx(FLOOR_W), wy(0) - BACK_WALL - 6, 8, sideHeight, "#f2e6d0");
  p.px(wx(FLOOR_W) + 6, wy(0) - BACK_WALL - 6, 2, sideHeight, "#cdb48f");
  return skylines;
}
