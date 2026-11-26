import type { AgentFolderBrowse } from "@openbot/contracts/ipc";
import { HostFolderPicker } from "@openbot/ui/features/conversation/HostFolderPicker";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

// Example folders of a host: the home folder holds a few projects; every other folder is empty.
const HOME = "/home/demo";
const HOME_FOLDERS = [
  "animated-shorts-lab",
  "backups",
  "bin",
  "bridge-short",
  "claude-animated-shorts",
  "claude-remote",
  "cosmic-beans",
  "db-backups",
  "deepseek-harness",
  "Desktop",
  "docs",
  "Documents",
  "Downloads",
  "Projects",
];

async function browse(path: string | null): Promise<AgentFolderBrowse> {
  const folder = path ?? HOME;
  const parent = folder === "/" ? null : folder.slice(0, folder.lastIndexOf("/")) || "/";
  const names = folder === HOME ? HOME_FOLDERS : folder === "/" ? ["home", "opt", "var"] : [];
  return {
    path: folder,
    parentPath: parent,
    entries: names.map((name) => ({ name, path: `${folder === "/" ? "" : folder}/${name}` })),
    truncated: false,
    home: HOME,
    volumes: [{ name: "/", path: "/" }],
  };
}

const args: Parameters<typeof HostFolderPicker>[0] = {
  request: { mode: "add", agentName: "Product Lead", start: null, title: "Choose the project folder" },
  browse,
  onDone: fn(),
};

const meta = {
  title: "Conversation/HostFolderPicker",
  component: HostFolderPicker,
  args,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof HostFolderPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Finder's icon view of the home folder of the host. */
export const HomeFolder: Story = {};

/** A folder with no folders in it. */
export const EmptyFolder: Story = {
  args: { request: { mode: "add", agentName: "Product Lead", start: `${HOME}/docs` } },
};
