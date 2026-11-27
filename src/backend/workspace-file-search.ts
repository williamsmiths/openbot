import { opendir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { attachmentCall } from "./attachment-effects";

/** The search stops after this many folder entries, so a large workspace does not delay a link. */
const SEARCH_ENTRY_LIMIT = 20_000;
/** The search reads folders to this depth below the workspace root. */
const SEARCH_DEPTH_LIMIT = 8;
/** Folders of tools, packages and build output. The agent does not cite a file in them by its name. */
const SKIPPED_FOLDERS = new Set(["node_modules", "__pycache__", "venv", "target", "dist", "build"]);

/** Why the search stopped early: the answer is `null` in both cases. */
type Stop = "limit" | "ambiguous";

/** A file name in one Unicode form, so `café.md` written on macOS (NFD) matches the name in a link (NFC). */
const normalName = (name: string) => name.normalize("NFC");

/**
 * The one file in the workspace tree with one of `names`, for a link that names a file only, such as
 * `layout.json`, when the file is in a subfolder. Agents often cite a file by its name. The first name
 * wins: when a file has it, the other names are not used. Two files with the same name, or a search
 * that stops at its limit, give `null`, so a link does not open a different file with the same name.
 * Hidden folders and tool folders are not read, and a link is not followed. The result is a real path,
 * so the caller's workspace check also sees a file that became a link to the outside after the search.
 */
export const findWorkspaceFileByName = Effect.fn("Workspace.findWorkspaceFileByName")(function* (
  workspaceRoot: string,
  names: readonly string[],
) {
  const wanted = names.map(normalName);
  const matches = new Map<string, string[]>(wanted.map((name) => [name, []]));
  const stopped = yield* attachmentCall(() => walk(workspaceRoot, wanted, matches)).pipe(
    Effect.orElseSucceed(() => "limit" as const),
  );
  if (stopped !== null) return null;
  for (const name of wanted) {
    const found = matches.get(name) ?? [];
    if (found.length > 1) return null;
    const [path] = found;
    if (path === undefined) continue;
    return yield* attachmentCall(() => realpath(path)).pipe(Effect.orElseSucceed(() => null));
  }
  return null;
});

/** Reads the tree breadth first and counts each entry, so one large folder also stops at the limit. */
async function walk(root: string, wanted: readonly string[], matches: Map<string, string[]>): Promise<Stop | null> {
  const first = wanted[0];
  let folders = [root];
  let entries = 0;
  for (let depth = 0; depth <= SEARCH_DEPTH_LIMIT && folders.length > 0; depth += 1) {
    const next: string[] = [];
    for (const folder of folders) {
      // A folder that the host may not read does not stop the search.
      const directory = await opendir(folder).catch(() => null);
      if (directory === null) continue;
      for await (const child of directory) {
        entries += 1;
        if (entries > SEARCH_ENTRY_LIMIT) return "limit";
        if (child.isFile()) {
          const found = matches.get(normalName(child.name));
          if (found === undefined) continue;
          found.push(join(folder, child.name));
          // Two files with the first name: no later file can change the answer.
          if (found.length > 1 && normalName(child.name) === first) return "ambiguous";
        } else if (child.isDirectory() && !child.name.startsWith(".") && !SKIPPED_FOLDERS.has(child.name)) {
          next.push(join(folder, child.name));
        }
      }
    }
    folders = next;
  }
  return null;
}
