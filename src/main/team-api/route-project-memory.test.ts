import type { TeamMemberSummary } from "@openbot/contracts/ipc";
import { PROJECT_MEMORY_CAPABILITY, PROJECT_MEMORY_ROUTES } from "@openbot/contracts/team-protocol/project-memory-v1";
import { describe, expect, it } from "vitest";
import { HttpError } from "./http-error";
import { checkProjectMemoryAccess, projectMemoryCall } from "./route-project-memory";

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

const CAPS: ReadonlySet<string> = new Set([PROJECT_MEMORY_CAPABILITY]);

function refusal(run: () => void): number {
  try {
    run();
  } catch (error) {
    if (error instanceof HttpError) return error.status;
    throw error;
  }
  return 0;
}

describe("project-memory-v1 route", () => {
  it("lets only the server owner through (AC-MV-007)", () => {
    expect(refusal(() => checkProjectMemoryAccess(member("owner"), true, CAPS))).toBe(0);
    expect(refusal(() => checkProjectMemoryAccess(member("admin"), true, CAPS))).toBe(403);
    expect(refusal(() => checkProjectMemoryAccess(member("member"), true, CAPS))).toBe(403);
  });

  it("is not served without the harness socket or the client capability", () => {
    expect(refusal(() => checkProjectMemoryAccess(member("owner"), false, CAPS))).toBe(400);
    expect(refusal(() => checkProjectMemoryAccess(member("owner"), true, new Set()))).toBe(400);
  });

  it("builds the harness call from allowlisted fields only", () => {
    expect(
      projectMemoryCall(PROJECT_MEMORY_ROUTES.list, {
        project: "global",
        q: "x",
        offset: 100,
        path: "/v1/system/events",
      }),
    ).toEqual({ op: "list", filter: { project: "global", q: "x", offset: 100 } });
    expect(projectMemoryCall(PROJECT_MEMORY_ROUTES.disable, { id: "i", expected_version: 2, reason: "wrong" })).toEqual(
      {
        op: "disable",
        id: "i",
        expected_version: 2,
        reason: "wrong",
        replaced_by_key: "",
      },
    );
    expect(
      projectMemoryCall(PROJECT_MEMORY_ROUTES.confirm, { id: "i", expected_version: 1, method: "DELETE" }),
    ).toEqual({
      op: "confirm",
      id: "i",
      expected_version: 1,
    });
  });
});
