import type { Prop } from "./office-furniture";
import { ROOM_SIGNS, type RoomId } from "./office-geometry";
import { TILE_X, wx, wy } from "./office-paint";

/** The colour of the small mark at the left of each sign, so a room is easy to find again. */
const ROOM_MARK: Record<RoomId, string> = {
  research: "#8f62c4",
  lead: "#e0902a",
  review: "#e05656",
  pantry: "#3fae8c",
  lobby: "#3c8fd8",
  dev: "#2f7a5a",
  lounge: "#ef6f8e",
};

/**
 * Where each sign hangs at its door: on the left (-1) or the right (1) of the door gap, and how many
 * tiles of glass it can use there. The side is the one with no furniture in front of the glass.
 * `depth` moves a sign in the draw order; the lobby sign hangs in front of the top of the logo wall.
 */
const PLACE: Record<RoomId, { side: -1 | 1; span: number; depth?: number }> = {
  research: { side: -1, span: 4 },
  lead: { side: 1, span: 5 },
  review: { side: -1, span: 3.2 },
  pantry: { side: 1, span: 2.1 },
  lobby: { side: -1, span: 2.6, depth: 13.3 },
  dev: { side: -1, span: 5 },
  lounge: { side: 1, span: 5 },
};

const FONT = "bold 8px ui-monospace, Menlo, Consolas, monospace";
const HEIGHT = 13;
const MAX_TEXT = TILE_X * 4.4;
/** Half of a door gap in tiles, with room for a person who walks through the door. */
const DOOR_HALF = 0.95;

/**
 * A wooden sign with the room's name beside each door, hung on the glass wall from its top rail. A
 * sign is not over the door and not above the wall, so nobody walks or stands behind it: a sign
 * covers no person and no person covers a sign. The text is drawn at world size, so the camera zoom
 * turns it into pixels like the rest of the art. The scene sorts the signs with the other props.
 */
export function signProps(names: Readonly<Record<RoomId, string>>): Prop[] {
  return ROOM_SIGNS.map(([room, at]) => {
    const place = PLACE[room];
    const text = names[room].toLocaleUpperCase();
    const maxText = Math.min(MAX_TEXT, place.span * TILE_X - 18);
    // The rooms at the back have people on the lane behind the glass, so their signs hang high. The
    // rooms at the front have the corridor behind the glass, so their signs hang below its walkers.
    const rail = Math.round(wy(at.y + 0.1) - 41);
    const top = rail + (at.y < 10 ? 3 : 10);
    return {
      depth: place.depth ?? at.y + 0.03,
      draw: (p) => {
        const { ctx } = p;
        ctx.save();
        ctx.font = FONT;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        const width = Math.min(maxText, Math.ceil(ctx.measureText(text).width)) + 18;
        const edge = Math.round(wx(at.x + place.side * DOOR_HALF));
        const left = place.side > 0 ? edge : edge - width;
        // two hangers from the rail, then the board with a light top edge and a dark bottom edge
        p.px(left + 4, rail, 2, top - rail, "#3a2618");
        p.px(left + width - 6, rail, 2, top - rail, "#3a2618");
        p.px(left - 1, top - 1, width + 2, HEIGHT + 2, "#3a2618");
        p.px(left, top, width, HEIGHT, "#8a5a34");
        p.px(left, top, width, 1, "#c08a58");
        p.px(left, top + HEIGHT - 2, width, 2, "#6b4226");
        p.px(left + 1, top + 1, 1, 1, "#e8c890");
        p.px(left + width - 2, top + 1, 1, 1, "#e8c890");
        p.px(left + 4, top + 4, 5, 5, "#3a2618");
        p.lit(left + 5, top + 5, 3, 3, ROOM_MARK[room]);
        const x = left + 13;
        const y = top + HEIGHT / 2;
        ctx.fillStyle = "#0b1118";
        ctx.fillText(text, x, y + 1, maxText);
        ctx.fillStyle = "#fff4dc";
        ctx.fillText(text, x, y, maxText);
        ctx.restore();
      },
    };
  });
}
