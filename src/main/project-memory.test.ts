import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Result } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listPath, ProjectMemoryProxy } from "./project-memory";
import { HttpError } from "./team-api/http-error";

const ID = "11111111-2222-3333-4444-555555555555";

interface Seen {
  method: string;
  url: string;
  /** The raw JSON text of the request body, "" when none. */
  body: string;
}

let dir: string;
let socket: string;
let server: Server;
let seen: Seen[];
let answer: (seen: Seen) => { status: number; body: object };

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let text = "";
    request.on("data", (chunk) => {
      text += chunk;
    });
    request.on("end", () => resolve(text));
  });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "pm-proxy-"));
  socket = join(dir, "owner.sock");
  seen = [];
  answer = () => ({ status: 200, body: { ok: true } });
  server = createServer(async (request, response) => {
    const entry = { method: request.method ?? "", url: request.url ?? "", body: await readBody(request) };
    seen.push(entry);
    const { status, body } = answer(entry);
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(socket, resolve));
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
});

async function failure(effect: Effect.Effect<object, { cause: unknown }>): Promise<HttpError> {
  const result = await Effect.runPromise(Effect.result(effect));
  if (Result.isSuccess(result)) throw new Error("expected a failure");
  const cause = result.failure.cause;
  if (!(cause instanceof HttpError)) throw new Error("expected an HttpError");
  return cause;
}

describe("ProjectMemoryProxy", () => {
  it("is available only while the socket exists", () => {
    expect(new ProjectMemoryProxy(socket).available()).toBe(true);
    expect(new ProjectMemoryProxy(join(dir, "missing.sock")).available()).toBe(false);
  });

  it("keeps only allowlisted filters", () => {
    expect(listPath({ project: "global", q: "dấu phẩy", evil: "x", offset: 100 })).toBe(
      "/v1/memory/items?limit=100&project=global&q=d%E1%BA%A5u+ph%E1%BA%A9y&offset=100",
    );
  });

  it("refuses an id that is not a uuid before it reaches the harness", async () => {
    const cause = await failure(new ProjectMemoryProxy(socket).call({ op: "detail", id: "../system/events" }));
    expect(cause).toBeInstanceOf(HttpError);
    expect(seen).toHaveLength(0);
  });

  it("keeps sources, basis and limits of the old version on a correction", async () => {
    answer = ({ method }) =>
      method === "GET"
        ? {
            status: 200,
            body: {
              item: { basis: "inferred", applies_when: "when", limits: "limit", source_ids: ["s1", "s2"] },
            },
          }
        : { status: 201, body: { ID: ID, Version: 2 } };
    const result = await Effect.runPromise(
      new ProjectMemoryProxy(socket).call({
        op: "correct",
        id: ID,
        expected_version: 1,
        title: "New",
        body: "Body",
        aspect: "TO_BE",
        trust: "CANDIDATE",
        scope: "feature:x",
      }),
    );
    expect(result).toEqual({ id: ID, version: 2 });
    expect(seen.map((entry) => `${entry.method} ${entry.url}`)).toEqual([
      `GET /v1/memory/items/${ID}`,
      `POST /v1/knowledge/${ID}/supersede`,
    ]);
    expect(JSON.parse(seen[1]?.body ?? "")).toMatchObject({
      expected_version: 1,
      Basis: "inferred",
      AppliesWhen: "when",
      Limits: "limit",
      SourceIDs: ["s1", "s2"],
      Title: "New",
    });
  });

  it("passes a harness conflict with its message and hides other failures", async () => {
    answer = () => ({ status: 409, body: { error: "2 task(s) pin REQ-1" } });
    const conflict = await failure(
      new ProjectMemoryProxy(socket).call({ op: "disable", id: ID, expected_version: 1, reason: "wrong" }),
    );
    expect(conflict).toMatchObject({ status: 409, message: "Harness: 2 task(s) pin REQ-1" });
    expect(JSON.parse(seen[0]?.body ?? "")).toEqual({ expected_version: 1, reason: "wrong" });

    answer = () => ({ status: 500, body: { error: "lỗi nội bộ" } });
    const failed = await failure(new ProjectMemoryProxy(socket).call({ op: "list", filter: {} }));
    expect(failed).toMatchObject({ status: 502 });
  });
});
