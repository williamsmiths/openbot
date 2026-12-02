import { type Painter, shade, TILE_X, TILE_Y, wx, wy } from "./office-paint";

/** A piece of the room that the scene sorts with the people by `depth`: the y of its front edge. */
export interface Prop {
  depth: number;
  draw: (p: Painter) => void;
  /** True for a person or an animal: it keeps its own colours in the dark room. */
  lit?: boolean;
}

/** A glass partition along x at `y`, cut by door gaps `[centre, width]`. */
function glassAlongX(props: Prop[], y: number, x0: number, x1: number, gaps: readonly (readonly [number, number])[]) {
  const cuts = [x0, ...gaps.flatMap(([centre, width]) => [centre - width / 2, centre + width / 2]), x1].sort(
    (a, b) => a - b,
  );
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const a = cuts[i] ?? 0;
    const b = cuts[i + 1] ?? 0;
    if (b - a < 0.05) continue;
    props.push({
      depth: y + 0.02,
      draw: (p) => {
        p.blk(a, y - 0.1, b - a, 0.2, 0, 12, "#d9cbb3", "#f6eddc");
        p.px(wx(a), wy(y + 0.1) - 40, (b - a) * TILE_X, 28, "rgba(190,225,240,.28)");
        p.px(wx(a), wy(y + 0.1) - 41, (b - a) * TILE_X, 2, "#a8b4bc");
        for (let x = a; x < b - 0.01; x += 2) p.px(wx(x), wy(y + 0.1) - 40, 2, 28, "#a8b4bc");
        p.px(wx(b) - 2, wy(y + 0.1) - 40, 2, 28, "#a8b4bc");
      },
    });
  }
}

/** A glass partition along y at `x`. */
function glassAlongY(props: Prop[], x: number, y0: number, y1: number) {
  props.push({
    depth: y1,
    draw: (p) => {
      const tall = (y1 - y0) * TILE_Y;
      p.px(wx(x) - 3, wy(y0) - 40, 6, tall + 28, "rgba(190,225,240,.35)");
      p.px(wx(x) - 3, wy(y0) - 12, 6, tall + 12, "#d9cbb3");
      p.px(wx(x) - 3, wy(y0) - 41, 6, 2, "#a8b4bc");
      p.px(wx(x) - 3, wy(y1) - 12, 6, 12, "#c4b494");
    },
  });
}

function box(
  props: Prop[],
  x: number,
  y: number,
  w: number,
  d: number,
  z: number,
  h: number,
  color: string,
  top?: string,
) {
  props.push({
    depth: y + d,
    draw: (p) => {
      p.shadow(x, y + d - 0.2, w, 0.4);
      p.blk(x, y, w, d, z, h, color, top);
    },
  });
}

function plant(props: Prop[], x: number, y: number, big: boolean) {
  props.push({
    depth: y + 0.3,
    draw: (p) => {
      const size = big ? 0.7 : 0.5;
      const potHeight = big ? 14 : 10;
      p.shadow(x - 0.1, y + 0.1, size + 0.2, 0.4, 0.2);
      p.blk(x, y - 0.2, size, 0.5, 0, potHeight, "#c07a4e", "#6b3f22");
      const cx = wx(x + size / 2);
      const base = wy(y + 0.3) - potHeight - 1;
      const count = big ? 16 : 11;
      const reach = big ? 30 : 20;
      // drooping leaves, the back ones first
      for (let pass = 0; pass < 2; pass++)
        for (let i = pass; i < count; i += 2) {
          const angle = -Math.PI / 2 + (i / (count - 1) - 0.5) * 2.7;
          const length = reach * (0.6 + 0.4 * (((i * 37) % 10) / 10));
          const color = pass ? (i % 3 ? "#4caf62" : "#6fcf7f") : "#2f8a4a";
          for (let j = 0; j < length; j++)
            p.px(
              cx + Math.cos(angle) * j * 0.95,
              base + Math.sin(angle) * j + (j * j) / (length * 1.5),
              j < length * 0.7 ? 2 : 1,
              2,
              color,
            );
        }
    },
  });
}

function sofa(props: Prop[], x: number, y: number, w: number, color: string) {
  props.push({
    depth: y + 1,
    draw: (p) => {
      p.shadow(x, y + 0.8, w, 0.4);
      p.blk(x, y, w, 0.35, 0, 20, color);
      p.blk(x, y + 0.35, w, 0.65, 0, 9, shade(color, 1.08));
      const seats = Math.max(2, Math.round(w));
      const seam = shade(color, 0.72);
      for (let k = 1; k < seats; k++) {
        const left = wx(x + (k * w) / seats);
        p.px(left, wy(y) - 19, 1, 15, seam);
        p.px(left, wy(y + 0.35) - 9, 1, 0.65 * TILE_Y + 9, seam);
      }
      for (let k = 0; k < seats; k++)
        p.px(wx(x + (k * w) / seats) + 4, wy(y) - 17, (w / seats) * TILE_X - 8, 2, shade(color, 1.25));
      p.blk(x - 0.25, y + 0.1, 0.25, 0.9, 0, 13, shade(color, 0.92));
      p.blk(x + w, y + 0.1, 0.25, 0.9, 0, 13, shade(color, 0.92));
    },
  });
}

function table(props: Prop[], x: number, y: number, w: number, d: number, h: number, color: string) {
  props.push({
    depth: y + d,
    draw: (p) => {
      p.shadow(x, y + d - 0.2, w, 0.4);
      for (const leg of [0.08, w - 0.2]) p.px(wx(x + leg), wy(y + d) - h, 3, h, "#5a4030");
      p.blk(x, y, w, d, h - 3, 3, color);
    },
  });
}

/** Everything that stands on the floor, apart from the desks and the people. */
export function buildProps(): Prop[] {
  const props: Prop[] = [];
  glassAlongX(props, 9, 0, 32, [
    [5, 1.6],
    [12.6, 1.6],
    [23.2, 1.6],
    [29, 1.6],
  ]);
  glassAlongX(props, 12, 0, 32, [
    [7, 1.6],
    [16.2, 1.6],
    [23.4, 1.8],
  ]);
  glassAlongY(props, 8, 0, 9);
  glassAlongY(props, 19, 0, 9);
  glassAlongY(props, 26, 0, 9);
  glassAlongY(props, 9, 12, 22);
  glassAlongY(props, 22, 12, 22);

  // research: a bookshelf on the back wall
  box(props, 3.6, 0.05, 2.4, 0.5, 0, 54, "#8a6040", "#a77a56");
  props.push({
    depth: 0.56,
    draw: (p) => {
      const spines = ["#c0563f", "#3c7fb8", "#d8b04a", "#4f9d69", "#8f62c4", "#d97b46"];
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < 9; i++)
          p.px(wx(3.75) + i * 6, wy(0.55) - 48 + row * 16, 4, 11 - (i % 3), spines[(i + row) % 6] ?? "#c0563f");
    },
  });
  plant(props, 7.2, 7.8, true);
  plant(props, 0.2, 7.8, false);
  plant(props, 7.3, 0.7, false);
  table(props, 1.2, 7.3, 1.0, 0.6, 10, "#e8dcc6");
  // the meeting room
  table(props, 14.6, 3.2, 3.8, 1.6, 16, "#a77a56");
  for (let i = 0; i < 4; i++) box(props, 14.8 + i * 0.9, 2.75, 0.7, 0.25, 0, 24, "#3a4a6a");
  props.push({
    depth: 4.9,
    draw: (p) => {
      p.px(wx(15.3), wy(3.9) - 20, 14, 8, "#ffffff");
      p.px(wx(16.9), wy(3.6) - 19, 6, 5, "#e8e0d0");
      p.px(wx(17.6), wy(3.8) - 19, 6, 5, "#f2c14e");
    },
  });
  plant(props, 18.2, 7.8, true);
  plant(props, 8.5, 7.8, false);
  plant(props, 12.2, 0.7, false);
  // review: filing cabinets
  box(props, 23.4, 0.1, 1.0, 0.6, 0, 30, "#8a919c");
  box(props, 24.5, 0.1, 1.0, 0.6, 0, 30, "#7d848f");
  props.push({
    depth: 0.75,
    draw: (p) => {
      for (const x of [23.4, 24.5])
        for (let i = 0; i < 3; i++) p.px(wx(x) + 4, wy(0.7) - 26 + i * 9, TILE_X - 8, 1, "#5f6670");
    },
  });
  plant(props, 25.2, 7.8, true);
  plant(props, 19.4, 7.9, false);
  // pantry
  props.push({
    depth: 0.95,
    draw: (p) => {
      p.shadow(26.4, 0.8, 5, 0.4);
      p.blk(26.4, 0.1, 4.4, 0.8, 0, 22, "#8fa3a8", "#f2f2ee");
      p.blk(26.7, 0.2, 0.7, 0.5, 22, 16, "#3b3f4a");
      p.px(wx(26.9), wy(0.7) - 32, 6, 4, "#e05656");
      p.blk(27.8, 0.3, 0.3, 0.3, 22, 5, "#f2ece0");
      p.blk(28.3, 0.3, 0.3, 0.3, 22, 5, "#f2c14e");
      p.blk(29.0, 0.25, 0.8, 0.4, 22, 8, "#c0563f");
      for (let i = 0; i < 4; i++) p.px(wx(26.6) + i * 26, wy(0.9) - 14, 20, 1, "#6f8288");
    },
  });
  box(props, 30.9, 0.1, 1.0, 0.9, 0, 52, "#d4dadf", "#eef2f4");
  table(props, 26.8, 6.6, 1.2, 0.8, 14, "#ffffff");
  box(props, 26.5, 7.6, 0.55, 0.45, 0, 10, "#ef6f8e");
  box(props, 27.7, 7.6, 0.55, 0.45, 0, 10, "#ef6f8e");
  table(props, 29.6, 6.6, 1.2, 0.8, 14, "#ffffff");
  box(props, 29.3, 7.6, 0.55, 0.45, 0, 10, "#7fd3ff");
  box(props, 30.5, 7.6, 0.55, 0.45, 0, 10, "#7fd3ff");
  // corridor
  for (const x of [2.2, 10.0, 18.0, 25.4, 31.1]) plant(props, x, 9.35, false);
  for (const x of [3.3, 11.8, 20.3, 30.8]) plant(props, x, 11.75, false);
  box(props, 20.4, 9.25, 1.1, 0.55, 0, 18, "#cfd3de", "#f2f2f2");
  box(props, 7.6, 9.2, 0.5, 0.45, 0, 22, "#e4e9f3");
  box(props, 7.65, 9.25, 0.4, 0.3, 22, 12, "#6fb8ff", "#9fd0ff");
  box(props, 14.2, 11.5, 2.0, 0.4, 0, 8, "#b48a5e");
  // lobby
  // The logo wall and the reception desk are two props: the receptionist stands between them, in
  // front of the wall and behind the desk.
  props.push({
    depth: 13.25,
    draw: (p) => {
      p.blk(1.8, 13.0, 3.8, 0.25, 0, 46, "#5b6b8c", "#7a8aa8");
      p.px(wx(2.9), wy(13.25) - 38, 20, 20, "#f2a541");
      p.px(wx(2.9) + 4, wy(13.25) - 34, 12, 12, "#5b6b8c");
      p.px(wx(2.9) + 7, wy(13.25) - 31, 6, 6, "#7fd3ff");
    },
  });
  props.push({
    depth: 16.2,
    draw: (p) => {
      p.shadow(2, 15.9, 3.4, 0.5);
      p.blk(2.0, 15.1, 3.4, 1.0, 0, 18, "#a76d4c", "#e8d3b0");
      p.px(wx(2.2), wy(16.1) - 9, 3 * TILE_X, 3, "#e0607e");
    },
  });
  sofa(props, 1.1, 18.6, 2.8, "#7a66a2");
  table(props, 1.6, 20.0, 1.8, 0.7, 8, "#a77a56");
  plant(props, 0.2, 12.6, true);
  plant(props, 8.0, 21.0, true);
  plant(props, 0.2, 21.0, false);
  plant(props, 6.4, 12.6, false);
  box(props, 6.6, 15.0, 0.6, 2.4, 0, 9, "#b48a5e");
  // engineering: a kanban board and a server rack
  props.push({
    depth: 13.35,
    draw: (p) => {
      p.blk(16.8, 12.7, 1.8, 0.2, 0, 40, "#e9e6f2", "#ffffff");
      const notes = ["#f2c14e", "#ef6f8e", "#7fd3ff"];
      for (let i = 0; i < 6; i++)
        p.px(wx(16.95) + (i % 3) * 13, wy(12.9) - 34 + Math.floor(i / 3) * 12, 9, 8, notes[i % 3] ?? "#f2c14e");
    },
  });
  box(props, 20.6, 19.4, 0.9, 0.7, 0, 48, "#2b2d42");
  plant(props, 9.3, 21.0, true);
  plant(props, 21.2, 21.0, true);
  plant(props, 21.2, 12.7, false);
  plant(props, 9.3, 12.7, false);
  // lounge: a ping-pong table, sofas and an arcade cabinet
  props.push({
    depth: 17.5,
    draw: (p) => {
      p.shadow(25, 17.3, 4, 0.5);
      for (const leg of [0.1, 3.7]) p.px(wx(25 + leg), wy(17.3) - 14, 3, 14, "#2a2a2a");
      p.blk(25, 15.5, 4, 2, 13, 2, "#2f7a5a", "#3f9a72");
      p.px(wx(25), wy(16.5) - 15, 4 * TILE_X, 1, "#ffffff");
      p.px(wx(27) - 1, wy(15.5) - 15, 2, 2 * TILE_Y, "#ffffff");
      p.px(wx(27) - 1, wy(17.5) - 21, 2, 6, "#f0f0f0");
    },
  });
  sofa(props, 25.0, 12.7, 3.0, "#3c7fb8");
  sofa(props, 28.6, 12.7, 2.6, "#c0563f");
  box(props, 30.7, 15.0, 1.0, 0.8, 0, 40, "#4a5470");
  props.push({
    depth: 15.85,
    draw: (p) => {
      p.px(wx(30.85), wy(15.8) - 34, 18, 13, "#7fd3ff");
      p.px(wx(30.9) + 2, wy(15.8) - 31, 4, 4, "#f2c14e");
    },
  });
  plant(props, 31.1, 21.0, true);
  plant(props, 22.4, 21.0, false);
  return props;
}
