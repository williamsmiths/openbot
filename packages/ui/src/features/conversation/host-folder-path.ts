/**
 * The steps of a host folder path for the picker's path bar: the root, then each folder down to the
 * open one. A host can be POSIX ("/home/me"), Windows ("C:\\Users\\me") or a Windows network share
 * ("\\\\server\\share\\dir"); each step is an absolute path the host can open.
 */
export interface HostFolderStep {
  name: string;
  path: string;
}

const DRIVE = /^([A-Za-z]:)[\\/]?/u;
const SHARE = /^[\\/]{2}([^\\/]+)[\\/]+([^\\/]+)[\\/]?/u;

export function hostFolderSteps(path: string): HostFolderStep[] {
  const share = SHARE.exec(path);
  const drive = share ? null : DRIVE.exec(path);
  // A POSIX folder name can hold a backslash, so only a Windows path is split on it.
  if (!share && !drive) return downFrom({ name: "/", path: "/" }, path.split("/"), "/");
  const separator = "\\";
  const root: HostFolderStep = share
    ? { name: `\\\\${share[1]}\\${share[2]}`, path: `\\\\${share[1]}\\${share[2]}\\` }
    : { name: drive?.[1] ?? "", path: `${drive?.[1] ?? ""}\\` };
  const rest = path.slice((share ?? drive)?.[0].length ?? 0).split(/[\\/]/u);
  return downFrom(root, rest, separator);
}

function downFrom(root: HostFolderStep, parts: readonly string[], separator: string): HostFolderStep[] {
  const steps = [root];
  let current = root.path;
  for (const part of parts) {
    if (!part) continue;
    current = current.endsWith(separator) ? `${current}${part}` : `${current}${separator}${part}`;
    steps.push({ name: part, path: current });
  }
  return steps;
}
