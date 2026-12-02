import { WORLD_H, WORLD_W } from "./office-paint";

const MAX_ZOOM = 4;
const FOLLOW_ZOOM = 2.2;

/** The view of the world canvas inside the stage: its centre in world pixels and its zoom. */
export class OfficeCamera {
  x = WORLD_W / 2;
  y = WORLD_H / 2;
  zoom = 1;
  follow = false;
  private width = 1;
  private height = 1;

  /** The zoom at which the whole floor fits the stage. */
  fitZoom(): number {
    return Math.min(this.width / WORLD_W, this.height / WORLD_H);
  }

  /**
   * Sets the stage size in CSS pixels. The first size fits the floor; a later size keeps the same
   * share of the fitted zoom, so the floor grows and shrinks with the window.
   */
  resize(width: number, height: number): void {
    const share = this.width === 1 ? 1 : this.zoom / this.fitZoom();
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.zoom = this.fitZoom() * share;
    this.clamp();
  }

  get stageWidth(): number {
    return this.width;
  }

  get stageHeight(): number {
    return this.height;
  }

  clamp(): void {
    this.zoom = Math.max(this.fitZoom(), Math.min(MAX_ZOOM, this.zoom));
    const halfW = this.width / 2 / this.zoom;
    const halfH = this.height / 2 / this.zoom;
    this.x = WORLD_W * this.zoom <= this.width ? WORLD_W / 2 : Math.max(halfW, Math.min(WORLD_W - halfW, this.x));
    this.y = WORLD_H * this.zoom <= this.height ? WORLD_H / 2 : Math.max(halfH, Math.min(WORLD_H - halfH, this.y));
  }

  toScreen(x: number, y: number): { x: number; y: number } {
    return { x: (x - this.x) * this.zoom + this.width / 2, y: (y - this.y) * this.zoom + this.height / 2 };
  }

  toWorld(x: number, y: number): { x: number; y: number } {
    return { x: (x - this.width / 2) / this.zoom + this.x, y: (y - this.height / 2) / this.zoom + this.y };
  }

  /** Zooms by `factor`, keeping the world point under the stage point (sx, sy) in place. */
  zoomAt(factor: number, sx: number, sy: number): void {
    const before = this.toWorld(sx, sy);
    this.zoom *= factor;
    this.clamp();
    const after = this.toWorld(sx, sy);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
    this.clamp();
  }

  pan(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
    this.clamp();
  }

  /** Eases toward a world point, zoomed in, while Follow is on. */
  approach(target: { x: number; y: number } | null): void {
    if (!this.follow || !target) return;
    const zoom = Math.max(this.fitZoom() * FOLLOW_ZOOM, Math.min(this.zoom, 3));
    this.zoom += (zoom - this.zoom) * 0.06;
    this.x += (target.x - this.x) * 0.06;
    this.y += (target.y + 20 - this.y) * 0.06;
    this.clamp();
  }

  /** Zooms and centres on a world box, at least `minimum` of the floor wide, so a few people fill the stage. */
  frame(box: { x0: number; y0: number; x1: number; y1: number }, minimum = 0.45): void {
    const width = Math.max(box.x1 - box.x0, WORLD_W * minimum);
    const height = Math.max(box.y1 - box.y0, WORLD_H * minimum);
    this.zoom = Math.min(this.width / width, this.height / height);
    this.x = (box.x0 + box.x1) / 2;
    this.y = (box.y0 + box.y1) / 2;
    this.clamp();
  }

  /** World pixels to stage pixels at the current zoom. */
  scale(length: number): number {
    return length * this.zoom;
  }

  /** The share of the fitted zoom, for the zoom label. */
  percent(): number {
    return Math.round((this.zoom / this.fitZoom()) * 100);
  }

  /** Draws the world canvas into the stage canvas at device pixel ratio `ratio`. */
  present(target: CanvasRenderingContext2D, world: HTMLCanvasElement, ratio: number): void {
    target.setTransform(ratio, 0, 0, ratio, 0, 0);
    target.clearRect(0, 0, this.width, this.height);
    target.imageSmoothingEnabled = this.zoom < 1;
    const left = Math.round((this.width / 2 - this.x * this.zoom) * ratio) / ratio;
    const top = Math.round((this.height / 2 - this.y * this.zoom) * ratio) / ratio;
    target.drawImage(world, left, top, WORLD_W * this.zoom, WORLD_H * this.zoom);
  }
}
