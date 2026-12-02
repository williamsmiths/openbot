import type { HarnessProjectInspection } from "@openbot/contracts/team-protocol/harness-project-v1";
import { createSignal } from "solid-js";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { ChannelProjectFields } from "../src/features/channels/ChannelProjectFields";
import { STORY_AGENTS } from "./fixtures";

/*
 * The V5 Team part of New channel with repositories in more than one place: the project folder is
 * one repository, and two places elsewhere add a repository and a folder of two.
 */

const FOLDER = "/home/demo/Projects/shop-api";
const EXTRAS = ["/srv/shared/shop-web", "/home/demo/Work/libs"];
const INSPECTION: HarnessProjectInspection = {
  slug: "shop",
  folder: FOLDER,
  action: "use",
  repos: [
    { name: "shop-api", path: FOLDER, uncommitted: 3 },
    { name: "shop-web", path: "/srv/shared/shop-web", uncommitted: 12, extra: true },
    { name: "ui-kit", path: "/home/demo/Work/libs/ui-kit", uncommitted: 0, extra: true },
    { name: "auth-sdk", path: "/home/demo/Work/libs/auth-sdk", uncommitted: null, extra: true },
  ],
  multi: false,
  problem: null,
  detail: "",
  registered: null,
};

function Fields() {
  const [extras, setExtras] = createSignal<readonly string[]>(EXTRAS);
  const [chosen, setChosen] = createSignal<readonly string[]>(["/srv/shared/shop-web", "/home/demo/Work/libs/ui-kit"]);
  return (
    <div class="channel-create-form" style={{ "max-width": "560px", padding: "16px", "box-sizing": "border-box" }}>
      <div class="channel-project-body">
        <ChannelProjectFields
          mode="existing"
          onMode={fn()}
          path={FOLDER}
          onPath={fn()}
          onBrowse={fn()}
          checking={false}
          inspection={{
            ...INSPECTION,
            repos: INSPECTION.repos.filter((repo) => !repo.extra || extras().some((e) => repo.path.startsWith(e))),
          }}
          chosen={chosen()}
          onChoose={(path, checked) =>
            setChosen((list) => (checked ? [...list, path] : list.filter((item) => item !== path)))
          }
          extras={extras()}
          onAddExtra={fn()}
          onRemoveExtra={(path) => setExtras((list) => list.filter((item) => item !== path))}
          leads={STORY_AGENTS.slice(0, 4)}
        />
      </div>
    </div>
  );
}

const meta = {
  title: "Channels/V5 Project Fields",
  component: Fields,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Fields>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ExtraFolders: Story = {};
