// @vitest-environment node

import { describe, expect, it } from "vitest";
import { isPlanLimitDiagnostic } from "./provider-diagnostics";

describe("isPlanLimitDiagnostic", () => {
  it.each([
    "You've hit your session limit · resets 8:40pm",
    "You've hit your 5-hour limit · resets 8:40pm",
    "You've hit your usage limit. Try again at 10:34 AM.",
    "You've hit your Opus limit · resets 3am",
    // A model family that the earlier word list did not know held a channel lead's routing turn as a failure.
    "You've hit your Fable limit · resets Nov 23, 7am (Asia/Bangkok). Switch to another model, or manage usage credits at https://claude.ai/settings/usage?from=cc_cli_limit_message, to continue.",
    "You've hit your Haiku 5.5 limit · resets 9am",
    "You've reached your weekly usage limit for your plan. Your limit resets at 9am",
  ])("holds a spent plan window: %s", (message) => {
    expect(isPlanLimitDiagnostic(message)).toBe(true);
  });

  it.each([
    "You've hit your rate limit. Slow down.",
    "Your credit balance is too low to access the Anthropic API.",
    "The provider could not generate a profile. Try again.",
  ])("does not hold other failures: %s", (message) => {
    expect(isPlanLimitDiagnostic(message)).toBe(false);
  });
});
