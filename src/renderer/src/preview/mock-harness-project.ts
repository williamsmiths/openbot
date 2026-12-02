// The preview of `harness-project-v1` (New channel → V5 Team). Example data only: a folder that holds
// three repositories with work in progress, a single repository, a refused folder, a new product
// and one registered project whose channel reopens.

import type {
  HarnessProjectInput,
  HarnessProjectInspection,
  HarnessProjectRegisterInput,
  HarnessProjectRegistration,
  HarnessProjectState,
} from "@openbot/contracts/team-protocol/harness-project-v1";

const MULTI_FOLDER = "/home/demo/Projects/ielts";
const MULTI_REPOS = [
  { name: "docs", uncommitted: 6 },
  { name: "ieltsmocktest-v2-imto3", uncommitted: 178 },
  { name: "imto-be-core-imto30", uncommitted: 156 },
];

const PICKS = [MULTI_FOLDER, "/home/demo/Work/clinic-api", "/srv/shared/clinic-web"];
let picks = 0;

function slugOf(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** `agentIds` gives the preview agents; the first four play the V5 Leads. `channelIds` the channels. */
export function createMockHarnessProject(agentIds: () => string[], channelIds: () => Promise<string[]>) {
  const registered = new Map<string, { channelId: string; folder: string }>();
  const state = async (): Promise<HarnessProjectState> => {
    const [product, design, engineering, quality] = agentIds();
    const firstChannel = (await channelIds())[0];
    // "Clinic Queue" shows Resume: it is registered and its channel is the first preview channel.
    if (firstChannel && !registered.has("clinic-queue"))
      registered.set("clinic-queue", { channelId: firstChannel, folder: "/var/tmp/kc-work/clinic-queue" });
    return {
      available: true,
      leads: {
        ...(product ? { product } : {}),
        ...(design ? { design } : {}),
        ...(engineering ? { engineering } : {}),
        ...(quality ? { quality } : {}),
      },
      projects: [...registered].map(([slug, project]) => ({
        slug,
        name: slug,
        repo: project.folder,
        mode: "existing",
        channelId: project.channelId,
        kickoff: `Project Onboarding cho ${slug}. Chỉ đọc, không sửa code.`,
      })),
      extraFolders: true,
    };
  };
  /** The repositories of the extra places: the multi folder gives its three, any other path is one repository. */
  const extraRepos = (input: HarnessProjectInput) =>
    (input.extraPaths ?? []).flatMap((extra) =>
      (extra === MULTI_FOLDER
        ? MULTI_REPOS.map((repo) => ({ ...repo, path: `${MULTI_FOLDER}/${repo.name}` }))
        : [{ name: extra.split("/").at(-1) ?? extra, path: extra, uncommitted: 0 }]
      ).map((repo) => ({ ...repo, extra: true })),
    );
  const inspect = async (input: HarnessProjectInput): Promise<HarnessProjectInspection> => {
    await state();
    const slug = slugOf(input.name);
    const path = input.path?.trim() ?? "";
    const base = { slug, folder: path, action: "use" as const, repos: [], multi: false, problem: null, detail: "" };
    if (!slug) return { ...base, problem: "bad-name", registered: null };
    const known = registered.get(slug);
    if (known) return { ...base, folder: known.folder, registered: { channelId: known.channelId } };
    if (!path) {
      if (input.mode === "existing") return { ...base, problem: "no-path", registered: null };
      return { ...base, folder: `/var/tmp/kc-work/${slug}`, action: "create", registered: null };
    }
    if (path === "/home/demo" || path.startsWith("/home/demo/.config"))
      return {
        ...base,
        problem: "refused",
        detail: `${path} would open the whole home: choose the project folder itself`,
        registered: null,
      };
    if (path === MULTI_FOLDER)
      return {
        ...base,
        multi: true,
        repos: [
          ...MULTI_REPOS.map((repo) => ({ ...repo, path: `${MULTI_FOLDER}/${repo.name}` })),
          ...extraRepos(input),
        ],
        registered: null,
      };
    if (input.mode === "new" && path.startsWith("/var/tmp/")) return { ...base, action: "create", registered: null };
    return {
      ...base,
      repos: [{ name: path.split("/").at(-1) ?? path, path, uncommitted: 0 }, ...extraRepos(input)],
      registered: null,
    };
  };
  const register = async (input: HarnessProjectRegisterInput): Promise<HarnessProjectRegistration> => {
    const inspection = await inspect(input);
    if (inspection.problem)
      throw new Error(inspection.detail || `The project folder is not ready: ${inspection.problem}.`);
    const slug = inspection.slug;
    const channelId = registered.get(slug)?.channelId ?? input.channelId;
    const created = !registered.has(slug);
    registered.set(slug, { channelId, folder: inspection.folder });
    const own = inspection.repos.filter((repo) => !repo.extra);
    const chosen = [
      ...(input.repos?.length ? own.filter((repo) => input.repos?.includes(repo.name)) : own),
      ...inspection.repos.filter((repo) => repo.extra),
    ];
    return {
      slug,
      repo: inspection.folder,
      repos: chosen.length ? chosen.map((repo) => repo.path) : [inspection.folder],
      check: "auto",
      created,
      channelId,
      channelName: `${input.name.trim()} · V5`,
      instructions: `Kênh của project ${input.name.trim()} (V5). Thư mục dự án: ${inspection.folder}.`,
      kickoff: `Project Onboarding cho ${input.name.trim()}. Chỉ đọc, không sửa code.`,
    };
  };
  return {
    getHarnessProjects: () => state(),
    inspectHarnessProject: (input: HarnessProjectInput) => inspect(input),
    registerHarnessProject: (input: HarnessProjectRegisterInput) => register(input),
    // The first pick is the folder of several; later picks are single repositories elsewhere, for "Add a folder".
    chooseHarnessFolder: async () => PICKS[picks++ % PICKS.length] ?? MULTI_FOLDER,
  };
}
