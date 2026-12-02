import type { Desk } from "./office-geometry";
import { hexA, type Painter, TILE_X, wx, wy } from "./office-paint";
import type { OfficeStatus } from "./office-sprites";

const WORKING: ReadonlySet<OfficeStatus> = new Set(["typing", "running", "delegating"]);
export const isWorking = (status: OfficeStatus) => WORKING.has(status) || status === "thinking";

/** A desk: legs, drawers, the top, the agent's colour tag, a lamp, the back of a monitor and a keyboard. */
export function drawDesk(p: Painter, desk: Desk, color: string, status: OfficeStatus, night: boolean): void {
  const { x, y } = desk;
  p.shadow(x, y + 0.8, 2, 0.4);
  p.px(wx(x) + 3, wy(y + 1) - 14, 3, 14, "#6b4a32");
  p.px(wx(x + 2) - 6, wy(y + 1) - 14, 3, 14, "#6b4a32");
  p.blk(x + 1.45, y + 0.1, 0.5, 0.85, 0, 12, "#8a5e3e", "#b48a62");
  p.px(wx(x + 1.45) + 3, wy(y + 0.95) - 9, 6, 1, "#5a3c28");
  p.px(wx(x + 1.45) + 3, wy(y + 0.95) - 4, 6, 1, "#5a3c28");
  p.blk(x, y, 2, 1, 12, 3, "#9a6c48", "#d8b088");
  p.px(wx(x) + 2, wy(y + 1) - 13, 8, 2, color);
  const lampX = wx(x + 1.85);
  const lampY = wy(y + 0.25) - 15;
  p.px(lampX, lampY - 14, 2, 14, "#4a4a58");
  p.px(lampX - 5, lampY - 18, 9, 5, "#4a4a58");
  p.px(lampX - 4, lampY - 14, 7, 1, night ? "#fff3b0" : "#8a8a96");
  p.blk(x + 0.15, y + 0.15, 0.75, 0.18, 15, 22, "#3a3a46", "#4a4a58");
  p.px(wx(x + 0.45), wy(y + 0.45) - 16, 4, 3, "#3a3a46");
  const active = WORKING.has(status);
  const glow =
    status === "running"
      ? "#f2c14e"
      : active
        ? color
        : status === "done"
          ? "#8fd16a"
          : status === "failed"
            ? "#e05656"
            : "#5a6478";
  p.px(wx(x + 0.9) - 1, wy(y + 0.33) - 37, 2, 22, glow);
  if (active) p.px(wx(x + 0.9), wy(y + 0.3) - 40, 20, 26, hexA(glow, 0.18));
  p.px(wx(x + 1.0), wy(y + 0.55) - 16, 26, 4, "#e4e6ee");
  p.px(wx(x + 1.0), wy(y + 0.55) - 13, 26, 1, "#a0a4b0");
  const mugX = wx(x + 1.75);
  const mugY = wy(y + 0.3) - 22;
  p.px(mugX, mugY, 5, 6, "#f6f2e7");
  p.px(mugX + 5, mugY + 1, 1, 3, "#f6f2e7");
  p.px(mugX, mugY, 5, 1, "#6b4a2a");
}

/** The chair behind a seated person. */
export function drawChair(p: Painter, desk: Desk): void {
  p.blk(desk.x + 1.25 - 0.4, desk.y - 0.15 - 0.4, 0.8, 0.3, 0, 30, "#3a4a6a");
}

/** The mark above a head: dots for thinking, a spinner for a command, a check, an hourglass or `!`. */
export function drawStatusMark(p: Painter, status: OfficeStatus, x: number, y: number, time: number): void {
  if (status === "thinking") {
    const k = Math.floor(time / 250) % 4;
    p.px(x - 10, y - 4, 21, 9, "#ffffff");
    p.px(x - 11, y - 3, 23, 7, "#ffffff");
    p.px(x - 3, y + 5, 3, 2, "#ffffff");
    for (let i = 0; i < 3; i++) p.px(x - 7 + i * 6, y - 1, 3, 3, i < k ? "#7b5cd6" : "#d8d0ea");
  } else if (status === "running") {
    const k = Math.floor(time / 100) % 8;
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      p.px(
        x - 1 + Math.round(Math.cos(angle) * 5),
        y + Math.round(Math.sin(angle) * 5),
        2,
        2,
        i === k ? "#f2a541" : "#c9b48a",
      );
    }
  } else if (status === "done") {
    p.px(x - 7, y - 6, 15, 13, "#3f9a52");
    p.px(x - 8, y - 5, 17, 11, "#3f9a52");
    for (const [dx, dy] of [
      [-4, 0],
      [-3, 1],
      [-2, 2],
      [-1, 3],
      [0, 2],
      [1, 1],
      [2, 0],
      [3, -1],
      [4, -2],
    ] as const)
      p.px(x + dx, y + dy, 2, 2, "#ffffff");
  } else if (status === "waiting") {
    p.px(x - 5, y - 6, 11, 2, "#c0567a");
    p.px(x - 5, y + 6, 11, 2, "#c0567a");
    p.px(x - 4, y - 4, 9, 2, "#f6d6de");
    p.px(x - 2, y - 2, 5, 2, "#f6d6de");
    p.px(x - 1, y, 3, 2, "#c0567a");
    p.px(x - 2, y + 2, 5, 2, "#f6d6de");
    p.px(x - 4, y + 4, 9, 2, "#c0567a");
  } else if (status === "failed") {
    p.px(x - 6, y - 7, 13, 15, "#c0392b");
    p.px(x - 1, y - 4, 3, 7, "#ffffff");
    p.px(x - 1, y + 4, 3, 2, "#ffffff");
  }
}

/** An envelope on its way from `from` to `to`, at `progress` (0–1), with a trail. */
export function drawEnvelope(
  p: Painter,
  from: { x: number; y: number },
  to: { x: number; y: number },
  progress: number,
  tint: string,
): void {
  const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
  const arc = 60;
  const at = (k: number) => {
    const q = ease(k);
    return { x: from.x + (to.x - from.x) * q, y: from.y + (to.y - from.y) * q - Math.sin(Math.PI * k) * arc };
  };
  for (let i = 1; i <= 6; i++) {
    const trail = at(Math.max(0, progress - i * 0.03));
    p.px(trail.x, trail.y, 2, 2, hexA(tint, 0.85 - i * 0.13));
  }
  const now = at(progress);
  const left = Math.round(now.x) - 9;
  const top = Math.round(now.y) - 6;
  p.px(left, top, 18, 12, "#ffffff");
  p.px(left, top + 11, 18, 1, "#b8ae96");
  p.px(left + 17, top, 1, 12, "#cfc6b0");
  for (let i = 0; i < 9; i++) {
    p.px(left + i, top + Math.floor(i * 0.7), 1, 1, "#b8ae96");
    p.px(left + 17 - i, top + Math.floor(i * 0.7), 1, 1, "#b8ae96");
  }
  p.px(left + 7, top + 5, 4, 3, tint);
}

/** The channel screen on the back wall, with one bar for each recent turn, and the wall clock. */
export function drawWallLife(
  p: Painter,
  bars: readonly { color: string; fresh: boolean }[],
  hour: number,
  time: number,
): void {
  const left = wx(13.6);
  const top = wy(0) - 60;
  const width = 4.0 * TILE_X;
  p.px(left - 3, top - 3, width + 6, 42, "#1c1a26");
  p.px(left, top, width, 36, "#13263a");
  p.px(left, top, width, 6, "#1f3a56");
  p.px(left + 3, top + 2, 3, 2, "#f2a541");
  bars.slice(-5).forEach((bar, i) => {
    const y = top + 9 + i * 5;
    p.px(left + 3, y, 3, 3, bar.color);
    p.px(
      left + 9,
      y + 1,
      30 + ((i * 17) % 40),
      1,
      bar.fresh && Math.floor(time / 150) % 2 === 0 ? "#ffffff" : "#8ab0d0",
    );
  });
  const cx = wx(11.6);
  const cy = wy(0) - 50;
  p.px(cx - 7, cy - 7, 14, 14, "#6b4a2e");
  p.px(cx - 6, cy - 6, 12, 12, "#ffffff");
  const minute = (hour % 1) * Math.PI * 2;
  const hourAngle = ((hour % 12) / 12) * Math.PI * 2;
  for (let i = 0; i < 5; i++) p.px(cx + Math.sin(minute) * i, cy - Math.cos(minute) * i, 1, 1, "#1b1726");
  for (let i = 0; i < 3; i++) p.px(cx + Math.sin(hourAngle) * i, cy - Math.cos(hourAngle) * i, 2, 2, "#c0392b");
}
