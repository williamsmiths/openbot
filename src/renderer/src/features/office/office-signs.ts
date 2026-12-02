import { ROOM_SIGNS, type RoomId } from "./office-geometry";
import { type Painter, TILE_X, wx, wy } from "./office-paint";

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

const FONT = "bold 8px ui-monospace, Menlo, Consolas, monospace";
const HEIGHT = 13;
const MAX_TEXT = TILE_X * 4.4;

/**
 * A wooden sign with the room's name over each door, fixed to the top of the glass wall. The text is
 * drawn at world size, so the camera zoom turns it into pixels like the rest of the art.
 */
export function drawRoomSigns(p: Painter, names: Readonly<Record<RoomId, string>>): void {
  const { ctx } = p;
  ctx.save();
  ctx.font = FONT;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const [room, at] of ROOM_SIGNS) {
    const text = names[room].toLocaleUpperCase();
    const textWidth = Math.min(MAX_TEXT, Math.ceil(ctx.measureText(text).width));
    const width = textWidth + 18;
    const left = Math.round(wx(at.x) - width / 2);
    const top = Math.round(wy(at.y + 0.1) - 41 - HEIGHT + 3);
    // brackets on the glass frame, then the board with a light top edge and a dark bottom edge
    p.px(left + 4, top + HEIGHT - 1, 2, 4, "#3a2618");
    p.px(left + width - 6, top + HEIGHT - 1, 2, 4, "#3a2618");
    p.px(left - 1, top - 1, width + 2, HEIGHT + 2, "#3a2618");
    p.px(left, top, width, HEIGHT, "#8a5a34");
    p.px(left, top, width, 1, "#c08a58");
    p.px(left, top + HEIGHT - 2, width, 2, "#6b4226");
    p.px(left + 1, top + 1, 1, 1, "#e8c890");
    p.px(left + width - 2, top + 1, 1, 1, "#e8c890");
    p.px(left + 4, top + 4, 5, 5, "#3a2618");
    p.px(left + 5, top + 5, 3, 3, ROOM_MARK[room]);
    const x = left + 13;
    const y = top + HEIGHT / 2;
    ctx.fillStyle = "#3a2618";
    ctx.fillText(text, x, y + 1, MAX_TEXT);
    ctx.fillStyle = "#fff4dc";
    ctx.fillText(text, x, y, MAX_TEXT);
  }
  ctx.restore();
}
