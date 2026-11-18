import type { TeamMemberSummary } from "@openbot/contracts/ipc";
import { HARNESS_PROJECT_CAPABILITY } from "@openbot/contracts/team-protocol/harness-project-v1";
import { describe, expect, it } from "vitest";
import { HttpError } from "./http-error";
import { checkHarnessProjectAccess } from "./route-harness-project";

function member(role: TeamMemberSummary["role"]): TeamMemberSummary {
  return {
    id: `m-${role}`,
    username: role,
    email: null,
    name: null,
    role,
    createdAt: "2026-11-18T00:00:00Z",
    disabled: false,
  };
}

const CAPS: ReadonlySet<string> = new Set([HARNESS_PROJECT_CAPABILITY]);

function refusal(run: () => void): number {
  try {
    run();
  } catch (error) {
    if (error instanceof HttpError) return error.status;
    throw error;
  }
  return 0;
}

describe("harness-project-v1 route", () => {
  it("lets only the server owner through (AC-010)", () => {
    expect(refusal(() => checkHarnessProjectAccess(member("owner"), true, CAPS))).toBe(0);
    expect(refusal(() => checkHarnessProjectAccess(member("admin"), true, CAPS))).toBe(403);
    expect(refusal(() => checkHarnessProjectAccess(member("member"), true, CAPS))).toBe(403);
  });

  it("is not served without the harness or the client capability (AC-002)", () => {
    expect(refusal(() => checkHarnessProjectAccess(member("owner"), false, CAPS))).toBe(400);
    expect(refusal(() => checkHarnessProjectAccess(member("owner"), true, new Set()))).toBe(400);
  });
});
