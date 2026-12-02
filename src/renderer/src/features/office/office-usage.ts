import { analyticsRange, analyticsTokens } from "@openbot/contracts/ipc";
import { createEffect, createStore, onSettled } from "solid-js";
import { usagePort } from "../usage/usage-port";

const RANGE_DAYS = 30;
/** A burst of finished turns refreshes the report once. */
const REFRESH_DELAY_MS = 4000;

export interface OfficeUsage {
  /** `unsupported` when the server reports no usage; the badges then stay hidden. */
  phase: "loading" | "ready" | "unsupported";
  tokens: Record<string, number>;
  total: number;
}

/**
 * The tokens of each agent of a server in the last 30 days, from the same host report as the Usage
 * page. It loads when the page opens and again after turns finish.
 */
export function createOfficeUsage(serverId: () => string) {
  const [usage, setUsage] = createStore<OfficeUsage>({ phase: "loading", tokens: {}, total: 0 });
  let request = 0;
  let timer: number | undefined;

  async function load(id: string) {
    const current = ++request;
    const { startDate, endDate, timeZone } = analyticsRange("", RANGE_DAYS);
    try {
      const report = await usagePort().agent.getHostAnalytics({ startDate, endDate, timeZone }, id);
      if (current !== request) return;
      setUsage((draft) => {
        if (!report) {
          draft.phase = "unsupported";
          return;
        }
        const tokens: Record<string, number> = {};
        for (const row of report.agents) tokens[row.agentId] = analyticsTokens(row);
        draft.tokens = tokens;
        draft.total = analyticsTokens(report.totals);
        draft.phase = "ready";
      });
    } catch {
      // A failed refresh keeps the last numbers; a failed first load hides the badges.
      if (current === request)
        setUsage((draft) => {
          if (draft.phase === "loading") draft.phase = "unsupported";
        });
    }
  }

  // A new server starts from an empty report, so its badges never show the numbers of the last one.
  createEffect(serverId, (id) => {
    window.clearTimeout(timer);
    setUsage((draft) => {
      draft.phase = "loading";
      draft.tokens = {};
      draft.total = 0;
    });
    void load(id);
  });
  onSettled(() => () => window.clearTimeout(timer));

  return {
    usage,
    /** Loads the report again a little later, once the turns that just ended are recorded. */
    refreshSoon() {
      window.clearTimeout(timer);
      const id = serverId();
      timer = window.setTimeout(() => void load(id), REFRESH_DELAY_MS);
    },
  };
}
