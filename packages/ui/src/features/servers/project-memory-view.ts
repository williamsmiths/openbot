import type {
  ProjectMemoryFacet,
  ProjectMemoryItem,
  ProjectMemoryQuery,
} from "@openbot/contracts/team-protocol/project-memory-v1";

/** The badge tone of a trust level: the Owner's word, a fact read from code, a guess, an old version. */
export function trustVariant(trust: string): "success-light" | "info-light" | "warning-light" | "secondary" {
  switch (trust) {
    case "AUTHORITATIVE":
      return "success-light";
    case "OBSERVED":
      return "info-light";
    case "CANDIDATE":
      return "warning-light";
    default:
      return "secondary";
  }
}

/** The count of a facet value, 0 when absent. */
export function facetCount(facets: readonly ProjectMemoryFacet[] | undefined, value: string): number {
  return facets?.find((facet) => facet.value === value)?.count ?? 0;
}

/** The option of a select that means "no filter". A select shows no label for an empty value. */
export const ALL = "*";

/** The facet options with the "all" entry first. */
export function facetOptions(facets: readonly ProjectMemoryFacet[] | undefined): string[] {
  return [ALL, ...(facets ?? []).map((facet) => facet.value)];
}

export function facetLabel(facets: readonly ProjectMemoryFacet[] | undefined, value: string): string {
  const facet = facets?.find((entry) => entry.value === value);
  return facet ? `${facet.label} · ${facet.count}` : value;
}

/** One scope of the Live Product Model: what runs now next to what must run. */
export interface ProductModelScope {
  scope: string;
  asIs: ProjectMemoryItem[];
  toBe: ProjectMemoryItem[];
}

/** Groups items by project and scope, in the order the harness sorted them. */
export function productModel(items: readonly ProjectMemoryItem[]): ProductModelScope[] {
  const groups = new Map<string, ProductModelScope>();
  for (const item of items) {
    const project = item.project?.slug ?? "GLOBAL";
    const scope = `${project} · ${item.scope}`;
    let group = groups.get(scope);
    if (!group) {
      group = { scope: item.scope ? scope : project, asIs: [], toBe: [] };
      groups.set(scope, group);
    }
    (item.aspect === "AS_IS" ? group.asIs : group.toBe).push(item);
  }
  return [...groups.values()];
}

/** A filter with its empty fields left out, as the wire expects. */
export function compactQuery(query: ProjectMemoryQuery): ProjectMemoryQuery {
  const out: ProjectMemoryQuery = {};
  for (const key of ["project", "agent", "level", "kind", "trust", "aspect", "scope", "state", "q"] as const) {
    const value = query[key];
    if (value) out[key] = value;
  }
  if (query.offset) out.offset = query.offset;
  return out;
}
