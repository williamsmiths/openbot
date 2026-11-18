import type { ProjectMemoryItem } from "@openbot/contracts/team-protocol/project-memory-v1";

/**
 * What an item is, for a reader: what the product must do or does (knowledge), a choice an agent
 * made (decision), something an agent learned (lesson). "Unverified" cuts across them: a guess the
 * owner has not confirmed yet.
 */
export type MemoryGroup = "knowledge" | "decision" | "lesson";
export type MemoryFilter = MemoryGroup | "unverified" | "similar" | "all";

export function memoryGroup(item: Pick<ProjectMemoryItem, "kind">): MemoryGroup {
  if (item.kind === "decision") return "decision";
  if (item.kind === "experience") return "lesson";
  return "knowledge";
}

/** The status a reader needs: confirmed by the owner, read from the product, a guess, or ended. */
export type MemoryStatus = "confirmed" | "observed" | "unverified" | "ended";

export function memoryStatus(item: Pick<ProjectMemoryItem, "trust" | "is_current">): MemoryStatus {
  if (!item.is_current || item.trust === "HISTORICAL") return "ended";
  if (item.trust === "AUTHORITATIVE") return "confirmed";
  if (item.trust === "OBSERVED") return "observed";
  return "unverified";
}

/** Lower case without accents, so "dau cham" finds "dấu chấm". */
export function searchText(value: string): string {
  // "đ" is a letter of its own, not "d" with a mark, so NFD keeps it; the harness search folded it.
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[đĐ]/gu, "d")
    .toLocaleLowerCase();
}

export function matchesSearch(item: ProjectMemoryItem, query: string): boolean {
  const words = searchText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = searchText(`${item.key} ${item.title} ${item.body} ${item.scope}`);
  return words.every((word) => text.includes(word));
}

export function matchesFilter(item: ProjectMemoryItem, filter: MemoryFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "unverified":
      return memoryStatus(item) === "unverified";
    case "similar":
      return item.similar > 0;
    default:
      return memoryGroup(item) === filter;
  }
}

export interface MemorySummary {
  knowledge: number;
  decision: number;
  lesson: number;
  unverified: number;
  similar: number;
}

/** The counts of the summary row, over the current items. */
export function memorySummary(items: readonly ProjectMemoryItem[]): MemorySummary {
  const out: MemorySummary = { knowledge: 0, decision: 0, lesson: 0, unverified: 0, similar: 0 };
  for (const item of items) {
    if (!item.is_current) continue;
    out[memoryGroup(item)] += 1;
    if (memoryStatus(item) === "unverified") out.unverified += 1;
    if (item.similar > 0) out.similar += 1;
  }
  return out;
}

/** An agent or the owner who wrote memory, with how many current items each wrote. */
export interface MemoryAuthor {
  id: string;
  name: string;
  owner: boolean;
  count: number;
}

export function memoryAuthors(items: readonly ProjectMemoryItem[]): MemoryAuthor[] {
  const authors = new Map<string, MemoryAuthor>();
  for (const item of items) {
    if (!item.is_current) continue;
    const found = authors.get(item.author.id);
    if (found) found.count += 1;
    else
      authors.set(item.author.id, {
        id: item.author.id,
        name: item.author.name,
        owner: item.author.kind === "owner",
        count: 1,
      });
  }
  return [...authors.values()].sort((a, b) => Number(b.owner) - Number(a.owner) || b.count - a.count);
}

/** Two letters for an avatar: "Product Lead" → "PL", "owner" → "OW". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toLocaleUpperCase();
  return name.trim().slice(0, 2).toLocaleUpperCase();
}

/** One scope of the Live Product Model: what runs now next to what must run. */
export interface ProductModelScope {
  id: string;
  /** The scope without its `feature:` prefix, or "" for items with no scope. */
  name: string;
  project: string;
  asIs: ProjectMemoryItem[];
  toBe: ProjectMemoryItem[];
}

export function scopeName(scope: string): string {
  return scope.replace(/^[a-z]+:/, "");
}

/** Groups items by project and scope; items with a scope come first. */
export function productModel(items: readonly ProjectMemoryItem[]): ProductModelScope[] {
  const groups = new Map<string, ProductModelScope>();
  for (const item of items) {
    const project = item.project?.slug ?? "GLOBAL";
    const id = `${project}\u0000${item.scope}`;
    let group = groups.get(id);
    if (!group) {
      group = { id, name: scopeName(item.scope), project, asIs: [], toBe: [] };
      groups.set(id, group);
    }
    (item.aspect === "AS_IS" ? group.asIs : group.toBe).push(item);
  }
  return [...groups.values()].sort(
    (a, b) => Number(!a.name) - Number(!b.name) || a.project.localeCompare(b.project) || a.name.localeCompare(b.name),
  );
}

/** How a version came in: written first, or written again as a new version. */
export type MemoryChangeKind = "added" | "corrected";

export interface MemoryChange {
  item: ProjectMemoryItem;
  kind: MemoryChangeKind;
  /** The date part of `created_at`, for the day headings of the change list. */
  day: string;
}

/**
 * Every version, newest first. The list API gives the time a version was written, not the time it
 * ended, so an ended version shows at its writing time with its ended status.
 */
export function memoryChanges(items: readonly ProjectMemoryItem[]): MemoryChange[] {
  return [...items]
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.version - a.version)
    .map((item) => ({ item, kind: item.version > 1 ? "corrected" : "added", day: item.created_at.slice(0, 10) }));
}
