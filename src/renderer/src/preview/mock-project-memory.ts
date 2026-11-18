// Example data for the Project Memory preview. Not real harness data.
import type {
  ProjectMemoryChange,
  ProjectMemoryDetail,
  ProjectMemoryFacet,
  ProjectMemoryItem,
  ProjectMemoryList,
  ProjectMemoryQuery,
  ProjectMemoryWriteResult,
} from "@openbot/contracts/team-protocol/project-memory-v1";

const owner = { id: "p-owner", name: "owner", slug: "", kind: "owner" };
const product = { id: "p-product", name: "Product Lead", slug: "", kind: "agent" };
const engineering = { id: "p-eng", name: "Engineering Lead", slug: "", kind: "agent" };
const shop = { id: "proj-shop", name: "Demo shop", slug: "demo-shop", kind: "" };
const clinic = { id: "proj-clinic", name: "Demo clinic", slug: "demo-clinic", kind: "" };

function item(
  partial: Partial<ProjectMemoryItem> & Pick<ProjectMemoryItem, "id" | "key" | "title">,
): ProjectMemoryItem {
  return {
    level: "PROJECT",
    project: shop,
    version: 1,
    kind: "rule",
    aspect: "TO_BE",
    trust: "AUTHORITATIVE",
    basis: "",
    scope: "feature:checkout",
    body: "",
    applies_when: "",
    limits: "",
    source_count: 1,
    is_current: true,
    ended_reason: "",
    ended_note: "",
    replaced_by: "",
    author: owner,
    created_at: "2026-11-17T09:00:00Z",
    similar: 0,
    usage: { pinned_open: 0, pinned_total: 0, packets: 0 },
    ...partial,
  };
}

const ITEMS: ProjectMemoryItem[] = [
  item({
    id: "k1",
    key: "REQ-PRICE-FORMAT",
    version: 2,
    kind: "requirement",
    title: "Prices show a decimal comma (12,50)",
    body: "Every price on screen uses the decimal comma and two decimals.",
    usage: { pinned_open: 1, pinned_total: 6, packets: 14 },
  }),
  item({
    id: "k2",
    key: "FE-PRICE-FORMAT",
    kind: "ui",
    aspect: "AS_IS",
    trust: "OBSERVED",
    title: "The cart shows prices with a dot",
  }),
  item({
    id: "k3",
    key: "ASM-CART-1",
    kind: "decision",
    trust: "CANDIDATE",
    basis: "inferred",
    title: "Assume the dot format stays as it is",
    author: engineering,
    similar: 1,
  }),
  item({
    id: "k4",
    key: "ASM-CART-2",
    kind: "decision",
    trust: "CANDIDATE",
    basis: "inferred",
    title: "Assume the dot format stays",
    author: engineering,
    similar: 1,
  }),
  item({
    id: "k5",
    key: "EXP-SHOP-1",
    kind: "experience",
    aspect: "AS_IS",
    trust: "CANDIDATE",
    basis: "inferred",
    title: "Lesson: the format helper ignored the product rule",
    author: product,
  }),
  item({
    id: "k6",
    key: "QUEUE-PRIORITY",
    project: clinic,
    scope: "",
    trust: "CANDIDATE",
    basis: "proposed",
    title: "Patients over 70 are called first",
    author: product,
  }),
  item({
    id: "k7",
    key: "EXP-RETEST",
    level: "GLOBAL",
    project: null,
    kind: "experience",
    aspect: "AS_IS",
    scope: "",
    title: "Run the full test suite after a schema change",
    applies_when: "A task changes a migration",
    limits: "Not for UI-only changes",
    usage: null,
  }),
  item({
    id: "k8",
    key: "FE-CART-TOTAL",
    kind: "ui",
    aspect: "AS_IS",
    trust: "OBSERVED",
    scope: "feature:cart",
    title: "Cart total rounds to whole numbers",
    usage: { pinned_open: 0, pinned_total: 2, packets: 5 },
  }),
  item({
    id: "k9",
    key: "REQ-CART-TOTAL",
    kind: "requirement",
    scope: "feature:cart",
    title: "Cart total keeps two decimals",
    author: product,
    usage: { pinned_open: 1, pinned_total: 3, packets: 9 },
  }),
  item({
    id: "k0",
    key: "REQ-PRICE-FORMAT",
    kind: "requirement",
    title: "Prices show two decimals",
    is_current: false,
    trust: "HISTORICAL",
    ended_reason: "superseded",
    replaced_by: "k1",
    usage: { pinned_open: 1, pinned_total: 6, packets: 14 },
  }),
];

function facet(
  values: ProjectMemoryItem[],
  value: (item: ProjectMemoryItem) => string,
  label = value,
): ProjectMemoryFacet[] {
  const counts = new Map<string, ProjectMemoryFacet>();
  for (const entry of values) {
    const key = value(entry);
    const current = counts.get(key) ?? { value: key, label: label(entry), count: 0 };
    current.count += 1;
    counts.set(key, current);
  }
  return [...counts.values()];
}

export function mockProjectMemoryList(query: ProjectMemoryQuery): ProjectMemoryList {
  const state = query.state ?? "current";
  const q = (query.q ?? "").toLowerCase();
  const items = ITEMS.filter(
    (entry) =>
      (state === "all" || (state === "current") === entry.is_current) &&
      (!query.kind || entry.kind === query.kind) &&
      (!query.trust || entry.trust === query.trust) &&
      (!query.agent || entry.author.id === query.agent) &&
      (!query.project || (entry.project?.id ?? "global") === query.project) &&
      (!q || `${entry.key} ${entry.title}`.toLowerCase().includes(q)),
  );
  const current = ITEMS.filter((entry) => entry.is_current);
  return {
    items,
    total: items.length,
    facets: {
      project: facet(
        current,
        (entry) => entry.project?.id ?? "global",
        (entry) => entry.project?.slug ?? "GLOBAL",
      ),
      agent: facet(
        current,
        (entry) => entry.author.id,
        (entry) => entry.author.name,
      ),
      level: facet(current, (entry) => entry.level),
      kind: facet(current, (entry) => entry.kind),
      trust: facet(current, (entry) => entry.trust),
      aspect: facet(current, (entry) => entry.aspect),
      scope: facet(current, (entry) => entry.scope || "-"),
      state: facet(ITEMS, (entry) => (entry.is_current ? "current" : "ended")),
    },
  };
}

export function mockProjectMemoryDetail(id: string): ProjectMemoryDetail {
  const found = ITEMS.find((entry) => entry.id === id) ?? ITEMS[0];
  if (!found) throw new Error("No example item.");
  const versions = ITEMS.filter((entry) => entry.key === found.key).sort((a, b) => b.version - a.version);
  return {
    item: found,
    versions: versions.length ? versions : [found],
    sources: [
      {
        id: "s1",
        kind: "prd",
        origin: "OWNER",
        uri: "docs/prd.md#pricing",
        content: "Prices use the decimal comma of the market.",
        truncated: false,
        author: "owner",
        created_at: "2026-11-17T08:00:00Z",
      },
    ],
    events: [
      {
        seq: 1,
        type: "KNOWLEDGE_ADDED",
        actor: found.author.name,
        reason: "",
        version: 1,
        created_at: found.created_at,
      },
    ],
    tasks: found.usage?.pinned_total
      ? [{ key: "T-12", title: "Show the cart total", state: "RUNNABLE", pinned_version: 1, packets: 4 }]
      : [],
    relations: [{ from: "FE-PRICE-FORMAT", type: "impacts", to: found.key, live: true }],
  };
}

export function mockProjectMemoryChange(change: ProjectMemoryChange): ProjectMemoryWriteResult {
  return { id: change.id, version: change.expected_version + (change.op === "correct" ? 1 : 0) };
}
