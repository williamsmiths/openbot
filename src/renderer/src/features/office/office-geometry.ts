/**
 * The floor plan: rooms, desks and the walking routes between them, in floor tiles.
 *
 * Every desk keeps the column at `desk.x + 2.5` free, so a person leaves it, visits it and is
 * served along that column. A route goes from a spot to its room lane, through the room door to the
 * corridor, and into the other room the same way.
 */

export type RoomId = "research" | "lead" | "review" | "pantry" | "lobby" | "dev" | "lounge";

export interface Point {
  x: number;
  y: number;
}

/** A place where a person stands or sits. `ex` is the free column of a desk seat. */
export interface Spot extends Point {
  room: RoomId;
  ex?: number;
}

interface Room {
  door: number;
  top: boolean;
  lane: number;
}

export const CORRIDOR_LANE = 10.3;

const ROOMS: Record<RoomId, Room> = {
  research: { door: 5, top: true, lane: 6.6 },
  lead: { door: 12.6, top: true, lane: 6.6 },
  review: { door: 23.2, top: true, lane: 6.6 },
  pantry: { door: 29, top: true, lane: 5.6 },
  lobby: { door: 7, top: false, lane: 18.4 },
  dev: { door: 16.2, top: false, lane: 18.2 },
  lounge: { door: 23.4, top: false, lane: 18.6 },
};

/**
 * The desks in fill order. The first agent of the list gets the first desk.
 *
 * A top room has one row of desks only: a second row there puts the step bubble of the front agent
 * on the name plate of the agent behind it. The Engineering room has two rows 5.8 tiles
 * apart, so the bubble of a front agent stays below the name plate behind it down to a zoom of 0.8.
 */
export const DESK_SLOTS: readonly { room: RoomId; x: number; y: number }[] = [
  { room: "lead", x: 8.6, y: 2.2 },
  { room: "lead", x: 11.6, y: 2.2 },
  { room: "research", x: 1.4, y: 2.2 },
  { room: "research", x: 5.0, y: 2.2 },
  { room: "review", x: 19.3, y: 2.2 },
  { room: "review", x: 22.5, y: 2.2 },
  { room: "dev", x: 10.4, y: 14.2 },
  { room: "dev", x: 18.6, y: 14.2 },
  { room: "dev", x: 10.4, y: 20.0 },
  { room: "dev", x: 17.0, y: 20.0 },
  { room: "dev", x: 13.4, y: 14.2 },
  { room: "dev", x: 13.7, y: 20.0 },
  { room: "lounge", x: 22.6, y: 19.4 },
  { room: "lounge", x: 25.8, y: 19.4 },
  { room: "lounge", x: 28.6, y: 19.4 },
];

/**
 * The room that suits an agent, from words in its name and title. The first rule that matches wins,
 * so "Quality Lead" works in Review and "Engineering Lead" in Engineering, not with the leads.
 */
const ROLE_ROOMS: readonly (readonly [RoomId, RegExp])[] = [
  ["review", /review|\bqa\b|quality|test|security|audit/i],
  ["dev", /engineer|builder|develop|\bdev\b|code|coder|devops|infra|pilot/i],
  ["research", /research|design|analyst|\bux\b|\bui\b|writer|copy|editor|spec|content/i],
  ["lead", /\bceo\b|chief|lead|product|manager|director|founder|\bpm\b|head/i],
];

export function roomFor(text: string): RoomId {
  return ROLE_ROOMS.find(([, rule]) => rule.test(text))?.[0] ?? "lounge";
}

/**
 * A desk for each agent, in list order: a free desk in the room of its role, else the first free desk.
 * Returns the index in `DESK_SLOTS` for each agent id; agents after the last desk get none.
 */
export function assignDesks(agents: readonly { id: string; text: string }[]): Map<string, number> {
  const taken = new Set<number>();
  const desks = new Map<string, number>();
  for (const agent of agents) {
    if (taken.size >= DESK_SLOTS.length) break;
    const room = roomFor(agent.text);
    let index = DESK_SLOTS.findIndex((slot, i) => slot.room === room && !taken.has(i));
    if (index < 0) index = DESK_SLOTS.findIndex((_, i) => !taken.has(i));
    taken.add(index);
    desks.set(agent.id, index);
  }
  return desks;
}

/** The door of each room on the glass wall at the corridor; the room's sign hangs beside it. */
export const ROOM_SIGNS: readonly (readonly [RoomId, Point])[] = (
  ["research", "lead", "review", "pantry", "lobby", "dev", "lounge"] as const
).map((id) => [id, { x: ROOMS[id].door, y: ROOMS[id].top ? 9 : 12 }]);

export interface Desk {
  room: RoomId;
  x: number;
  y: number;
}

export const seatOf = (desk: Desk): Spot => ({ x: desk.x + 1.25, y: desk.y - 0.15, room: desk.room, ex: desk.x + 2.5 });
export const pantrySpot: Spot = { x: 27.6, y: 4.6, room: "pantry" };
/** Where an envelope leaves from and lands: the channel screen on the back wall. */
export const CHANNEL_SCREEN: Point = { x: 15.6, y: 0 };

const doorIn = (room: Room) => (room.top ? 8.4 : 12.7);

function exitPoints(spot: Spot, lane: number): Point[] {
  return spot.ex === undefined
    ? [{ x: spot.x, y: lane }]
    : [
        { x: spot.ex, y: spot.y },
        { x: spot.ex, y: lane },
      ];
}

function enterPoints(spot: Spot, lane: number): Point[] {
  return spot.ex === undefined
    ? [
        { x: spot.x, y: lane },
        { x: spot.x, y: spot.y },
      ]
    : [
        { x: spot.ex, y: lane },
        { x: spot.ex, y: spot.y },
        { x: spot.x, y: spot.y },
      ];
}

/** The points a person walks through from one spot to another. */
export function route(from: Spot, to: Spot): Point[] {
  const a = ROOMS[from.room];
  const b = ROOMS[to.room];
  if (from.room === to.room) return [...exitPoints(from, a.lane), ...enterPoints(to, a.lane)];
  return [
    ...exitPoints(from, a.lane),
    { x: a.door, y: a.lane },
    { x: a.door, y: doorIn(a) },
    { x: a.door, y: CORRIDOR_LANE },
    { x: b.door, y: CORRIDOR_LANE },
    { x: b.door, y: doorIn(b) },
    { x: b.door, y: b.lane },
    ...enterPoints(to, b.lane),
  ];
}
