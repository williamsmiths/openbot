import type { ProjectMemoryItem } from "@openbot/contracts/team-protocol/project-memory-v1";
import {
  initials,
  matchesFilter,
  matchesSearch,
  memoryAuthors,
  memoryChanges,
  memoryGroup,
  memoryStatus,
  memorySummary,
  productModel,
} from "@openbot/ui/features/servers/project-memory-view";
import { describe, expect, it } from "vitest";

const owner = { id: "o", name: "owner", slug: "", kind: "owner" };
const agent = { id: "a", name: "Product Lead", slug: "", kind: "agent" };

function item(partial: Partial<ProjectMemoryItem> & Pick<ProjectMemoryItem, "id">): ProjectMemoryItem {
  return {
    level: "PROJECT",
    project: { id: "p", name: "Shop", slug: "shop", kind: "" },
    key: partial.id.toUpperCase(),
    version: 1,
    kind: "rule",
    aspect: "TO_BE",
    trust: "AUTHORITATIVE",
    basis: "",
    scope: "feature:cart",
    title: "Title",
    body: "",
    applies_when: "",
    limits: "",
    source_count: 0,
    is_current: true,
    ended_reason: "",
    ended_note: "",
    replaced_by: "",
    author: owner,
    created_at: "2026-11-18T01:00:00Z",
    similar: 0,
    usage: null,
    ...partial,
  };
}

const ITEMS = [
  item({ id: "r1", title: "Đơn đặt hàng giữ hai chữ số" }),
  item({ id: "d1", kind: "decision", trust: "CANDIDATE", author: agent, similar: 1 }),
  item({ id: "l1", kind: "experience", trust: "CANDIDATE", aspect: "AS_IS", author: agent, scope: "" }),
  item({ id: "o1", kind: "ui", trust: "OBSERVED", aspect: "AS_IS" }),
  item({
    id: "r0",
    is_current: false,
    trust: "HISTORICAL",
    ended_reason: "superseded",
    created_at: "2026-11-17T01:00:00Z",
  }),
];

describe("project memory view", () => {
  it("finds Vietnamese text without accents, including đ", () => {
    const [first] = ITEMS;
    if (!first) throw new Error("no item");
    expect(matchesSearch(first, "don dat hang")).toBe(true);
    expect(matchesSearch(first, "ĐƠN hai")).toBe(true);
    expect(matchesSearch(first, "ba chu so")).toBe(false);
  });

  it("separates product knowledge, decisions and lessons, and marks guesses as unverified", () => {
    expect(ITEMS.map(memoryGroup)).toEqual(["knowledge", "decision", "lesson", "knowledge", "knowledge"]);
    expect(ITEMS.map(memoryStatus)).toEqual(["confirmed", "unverified", "unverified", "observed", "ended"]);
    expect(ITEMS.filter((entry) => matchesFilter(entry, "unverified")).map((entry) => entry.id)).toEqual(["d1", "l1"]);
  });

  it("counts current items only", () => {
    expect(memorySummary(ITEMS)).toEqual({ knowledge: 2, decision: 1, lesson: 1, unverified: 2, similar: 1 });
  });

  it("lists the owner first, then agents by how much they wrote", () => {
    expect(memoryAuthors(ITEMS).map((author) => [author.name, author.count])).toEqual([
      ["owner", 2],
      ["Product Lead", 2],
    ]);
    expect(initials("Product Lead")).toBe("PL");
    expect(initials("owner")).toBe("OW");
  });

  it("puts each scope's as-is next to its to-be, scoped groups first", () => {
    const groups = productModel(ITEMS.filter((entry) => entry.is_current));
    expect(groups.map((group) => [group.name, group.asIs.length, group.toBe.length])).toEqual([
      ["cart", 1, 2],
      ["", 1, 0],
    ]);
  });

  it("lists changes newest first and marks new versions", () => {
    const changes = memoryChanges([...ITEMS, item({ id: "r2", version: 2, created_at: "2026-11-18T02:00:00Z" })]);
    expect(changes[0]).toMatchObject({ kind: "corrected", day: "2026-11-18" });
    expect(changes.at(-1)?.item.id).toBe("r0");
  });
});
