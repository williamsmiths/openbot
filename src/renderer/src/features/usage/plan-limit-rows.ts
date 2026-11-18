import { DEFAULT_PROVIDER_ACCOUNT_ID } from "@openbot/contracts/ipc";
import { accountUsageProviderRows, withHeldModelWindows } from "@openbot/ui/features/account/account-usage-view";
import { useText } from "@openbot/ui/text";
import { createMemo } from "solid-js";
import { useTurns } from "../../turns";
import { useAuth } from "../account/account-context";
import { useAgents } from "../agents/agents-context";
import { withHostAccountUsage } from "../agents/host-provider-accounts";

/**
 * One row per provider account of the active server, for the rail rings. A model that the plan
 * refused adds a used-up line with its own name to its account (`withHeldModelWindows`).
 */
export function usePlanLimitRows() {
  const text = useText();
  const auth = useAuth();
  const { agentStatus, hostAccountLimits, agentList, modelOptions } = useAgents();
  const { usageLimits, usageLimitedModels } = useTurns();
  return createMemo(() => {
    const rows = accountUsageProviderRows(
      withHostAccountUsage(auth.accountUsage(), hostAccountLimits()),
      agentStatus().providers,
      text,
    );
    const limits = usageLimits();
    const held = usageLimitedModels().map((limit) => {
      const account = limit.providerAccountId ?? DEFAULT_PROVIDER_ACCOUNT_ID;
      // The reset is the one of an agent that the limit holds.
      const agent = agentList().find(
        (candidate) =>
          candidate.id in limits &&
          candidate.provider === limit.provider &&
          candidate.model === limit.model &&
          (candidate.providerAccountId ?? DEFAULT_PROVIDER_ACCOUNT_ID) === account,
      );
      return {
        provider: limit.provider,
        providerAccountId: limit.providerAccountId,
        name:
          modelOptions().find((option) => option.provider === limit.provider && option.id === limit.model)?.name ??
          limit.model,
        resetsAt: agent ? (limits[agent.id] ?? null) : null,
      };
    });
    return withHeldModelWindows(rows, held, text);
  });
}
