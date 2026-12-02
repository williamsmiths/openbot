import type { Point } from "./office-geometry";

/** The part of a person that a walk moves and turns. Positions are floor tiles. */
export interface Walker {
  x: number;
  y: number;
  front: boolean;
  facing: number;
  side: number;
}

/**
 * Moves `walker` up to `distance` tiles along `path`, turning it to face the way it goes. Points that
 * it reaches leave `path` and, when `reached` is given, go into it.
 */
export function walkAlong(walker: Walker, path: Point[], distance: number, reached?: Point[]): void {
  let move = distance;
  while (move > 0 && path.length > 0) {
    const next = path[0];
    if (!next) break;
    const dx = next.x - walker.x;
    const dy = next.y - walker.y;
    const d = Math.hypot(dx, dy);
    if (d > 0) {
      walker.front = dy > 0.01 || (Math.abs(dy) <= 0.01 && walker.front);
      if (Math.abs(dx) > 0.01) walker.facing = Math.sign(dx);
      if (dy < -0.01) walker.front = false;
      walker.side = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0;
    }
    if (d <= move) {
      walker.x = next.x;
      walker.y = next.y;
      reached?.push(next);
      path.shift();
      move -= d;
    } else {
      walker.x += (dx / d) * move;
      walker.y += (dy / d) * move;
      move = 0;
    }
  }
}
