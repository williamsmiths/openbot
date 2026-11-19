import { clampConversationSubagents, isConversationSubagents } from "../ipc-conversation-subagents";
import { isDynamicRecord } from "../runtime-values";
import { CHANNEL_ROUTES } from "./channels-v1";
import type { TeamProtocolV2Json } from "./v2";

/**
 * Frozen optional channel-subagents-v1 contract: the subagents that a channel member started in one
 * turn. Without it a client of a joined server showed them as a list of titles, with no progress and
 * no steps, while a client on the host showed the card. It adds, beside the frozen keys of
 * channels-v1:
 *
 * - `subagents` on the inner `message` of a message of `POST /v1/channels/read`: the value that
 *   subagents-v1 sends on an agent page (a `ConversationSubagent[]`, with the same clamp). Each
 *   channel message gets the list of its own source message: a revised turn keeps the inner message
 *   id in two channel messages, so the lists go by position, not by that id.
 * - All the lists of one page together hold at most `CHANNEL_SUBAGENTS_WIRE_BUDGET` UTF-16 code
 *   units, as `JSON.stringify` writes them. The newest messages get the budget first; an older list
 *   over it is left out, and its message keeps its text.
 *
 * The host adds it only on a request that advertises the capability, so the wire of every released
 * client stays as it was. Such a client reads the message as its fallback: its text lists the
 * subagents by title. A host without the capability never sends `subagents`, so a client accepts it
 * whenever it is present. A present list that `isConversationSubagents` refuses fails closed.
 * Widening any of it needs a second capability string.
 */
export const CHANNEL_SUBAGENTS_CAPABILITY = "channel-subagents-v1";

const CHANNEL_SUBAGENTS_WIRE_BUDGET = 1_000_000;

/** `projected` with the subagents of each message of `source`, which the channels-v1 codec dropped. */
export function withChannelSubagents(path: string, projected: TeamProtocolV2Json, source: unknown): TeamProtocolV2Json {
  if (new URL(path, "http://openbot.invalid").pathname !== CHANNEL_ROUTES.read) return projected;
  if (!isDynamicRecord(projected) || !Array.isArray(projected.messages) || !isDynamicRecord(source)) return projected;
  const entries = source.messages;
  if (!Array.isArray(entries)) return projected;
  // The channels-v1 codec keeps the order of the messages, so each projected message has its source
  // at its index. Messages run oldest first, so the walk goes back from the newest (AC-006).
  const lists = new Map<number, TeamProtocolV2Json>();
  let used = 0;
  for (const [offset, entry] of [...entries].reverse().entries()) {
    const index = entries.length - 1 - offset;
    const inner = isDynamicRecord(entry) ? entry.message : undefined;
    if (!isDynamicRecord(inner) || inner.subagents === undefined) continue;
    // AC-004: a present list that is not valid fails closed.
    if (!isConversationSubagents(inner.subagents)) throw new Error("Invalid channel subagents.");
    // The guard accepts an empty list, and the clamp gives null for it.
    const json = JSON.stringify(clampConversationSubagents(inner.subagents) ?? []);
    if (used + json.length > CHANNEL_SUBAGENTS_WIRE_BUDGET) continue;
    used += json.length;
    lists.set(index, JSON.parse(json));
  }
  if (lists.size === 0) return projected;
  return {
    ...projected,
    messages: projected.messages.map((entry, index) => {
      const subagents = lists.get(index);
      if (subagents === undefined || !isDynamicRecord(entry) || !isDynamicRecord(entry.message)) return entry;
      return { ...entry, message: { ...entry.message, subagents } };
    }),
  };
}
