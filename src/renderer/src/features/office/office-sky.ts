import { type Skyline, WINDOWS } from "./office-background";
import { clamp01, hexA, mix, type Painter, WORLD_H, WORLD_W, wx, wy } from "./office-paint";

/** The light of the office at one hour: daylight, the warm light of morning and evening, and night. */
export interface OfficeLight {
  hour: number;
  day: number;
  warm: number;
  night: number;
}

/** The light at a local hour (0–24). The office follows the computer's clock. */
export function lightAt(hour: number): OfficeLight {
  const day = hour < 6 ? 0 : hour < 7.5 ? (hour - 6) / 1.5 : hour < 17 ? 1 : clamp01(1 - (hour - 17) / 2.5);
  const warm =
    hour >= 6 && hour < 9.5
      ? 0.12 * clamp01((9.5 - hour) / 3.5)
      : hour > 16 && hour < 20.5
        ? 0.2 * Math.sin(((hour - 16) / 4.5) * Math.PI)
        : 0;
  const night = hour < 6 ? 0.5 : hour < 7 ? 0.5 * (7 - hour) : clamp01((hour - 18.6) / 1.6) * 0.5;
  return { hour, day, warm, night };
}

/** The sky, the clouds and the city in each window. */
export function drawWindows(p: Painter, skylines: readonly Skyline[], light: OfficeLight, time: number): void {
  const sunset = clamp01(1 - Math.abs(light.hour - 18.2) / 1.8);
  const dark = light.night / 0.5;
  const top = dark > 0 ? mix("#f29a6b", "#0f1633", dark) : mix("#7cc4f0", "#f29a6b", sunset);
  const bottom = dark > 0 ? mix("#ffd08a", "#2a2f5c", dark) : mix("#cdebff", "#ffd08a", sunset);
  const { ctx } = p;
  for (const sky of skylines) {
    const gradient = ctx.createLinearGradient(0, sky.y, 0, sky.y + sky.h);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, bottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(sky.x, sky.y, sky.w, sky.h);
    if (dark > 0.3)
      for (const [sx, sy] of sky.stars)
        if (Math.sin(time / 500 + sx) > -0.3) p.px(sky.x + sx, sky.y + sy, 1, 1, "#ffffff");
    ctx.save();
    ctx.beginPath();
    ctx.rect(sky.x, sky.y, sky.w, sky.h);
    ctx.clip();
    if (dark < 0.6)
      for (let k = 0; k < 2; k++) {
        const cloudX = sky.x + ((time / 120 + k * 37 + sky.x) % (sky.w + 30)) - 15;
        const cloudY = sky.y + 6 + k * 9;
        p.px(cloudX, cloudY, 14, 4, hexA("#ffffff", 1 - dark));
        p.px(cloudX + 3, cloudY - 3, 7, 3, hexA("#ffffff", 1 - dark));
      }
    const building = mix("#a9c7dd", "#1a1f3e", Math.max(dark, sunset * 0.5));
    for (const b of sky.buildings) {
      p.px(b.x, sky.y + sky.h - b.h, b.w, b.h, building);
      if (dark > 0.2)
        b.lit.forEach((on, i) => {
          if (on) p.px(b.x + 2 + (i % 2) * 3, sky.y + sky.h - b.h + 2 + Math.floor(i / 2) * 3, 1, 1, "#f7d37a");
        });
    }
    ctx.restore();
    p.px(sky.x + sky.w / 2 - 1, sky.y, 2, sky.h, "#ffffff");
    p.px(sky.x, sky.y + sky.h / 2 - 1, sky.w, 2, "#ffffff");
  }
}

const DUST = Array.from({ length: 36 }, (_, i) => ({
  window: i % WINDOWS.length,
  u: (i * 0.618) % 1,
  v: (i * 0.383) % 1,
  speed: 0.2 + ((i * 7) % 10) / 20,
}));

/** Sunbeams on the floor below the windows, with dust in them unless motion is reduced. */
export function drawSunlight(p: Painter, light: OfficeLight, time: number, reduceMotion: boolean): void {
  if (light.day <= 0) return;
  const { ctx } = p;
  const tint = light.warm > 0.08 ? "255,190,120" : "255,236,170";
  for (const [x, w] of WINDOWS) {
    ctx.fillStyle = `rgba(${tint},${0.22 * light.day})`;
    ctx.beginPath();
    ctx.moveTo(wx(x), wy(0));
    ctx.lineTo(wx(x + w), wy(0));
    ctx.lineTo(wx(x + w + 1.6), wy(4.2));
    ctx.lineTo(wx(x + 1.6), wy(4.2));
    ctx.fill();
  }
  if (reduceMotion) return;
  for (const mote of DUST) {
    const [x, w] = WINDOWS[mote.window] ?? [0, 1];
    const v = (mote.v + (time / 40000) * mote.speed) % 1;
    const u = (mote.u + Math.sin(time / 2000 + mote.v * 9) * 0.03 + 1) % 1;
    const floorY = v * 4.2;
    p.px(wx(x + u * w + floorY * (1.6 / 4.2)), wy(floorY) - 30 + v * 24, 1, 1, `rgba(255,250,220,${0.7 * light.day})`);
  }
}

/** The evening tint, the dark of night and the lamps that light it. */
export function drawNight(
  p: Painter,
  light: OfficeLight,
  lamps: readonly { x: number; y: number }[],
  screens: readonly { x: number; y: number }[],
): void {
  const { ctx } = p;
  if (light.warm > 0) {
    ctx.fillStyle = `rgba(255,150,70,${light.warm})`;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }
  if (light.night <= 0) return;
  ctx.fillStyle = `rgba(16,20,58,${light.night})`;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.globalCompositeOperation = "lighter";
  const k = light.night / 0.5;
  for (const lamp of lamps) p.glow(lamp.x, lamp.y, 46, "255,214,140", 0.38 * k);
  for (let x = 3; x < 32; x += 5) p.glow(wx(x), wy(10.6), 40, "255,226,170", 0.22 * k);
  for (const [x, y] of [
    [4, 17],
    [15, 17],
    [27, 17],
    [29, 4],
    [16, 5],
  ] as const)
    p.glow(wx(x), wy(y), 70, "255,214,150", 0.2 * k);
  for (const screen of screens) p.glow(screen.x, screen.y, 26, "140,200,255", 0.3 * k);
  ctx.globalCompositeOperation = "source-over";
}
