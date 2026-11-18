// The thin proxy behind `project-memory-v1`: the Team API to the owner socket of the kongCowork
// Intelligence Harness on this machine (`~/.config/kc-harness/run/owner.sock`).
//
// The harness knows its caller from the process tree on the socket, not from a token: this host
// process is not an enrolled agent, so the harness treats it as the Owner. That is why the proxy
// sends only a fixed set of paths built here, never a path or a method from the client. Without the
// socket file, the host does not serve the capability.

import { statSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { type Effect, Schema } from "effect";
import { causeHelpers } from "../backend/effect-boundary";
import { HttpError } from "./team-api/http-error";

class ProjectMemoryFailure extends Schema.TaggedError<ProjectMemoryFailure>()("ProjectMemoryFailure", {
  cause: Schema.Defect(),
}) {}

const { io } = causeHelpers(ProjectMemoryFailure);

const SOCKET_CACHE_MS = 5_000;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Harness refusals the owner can act on; their message has no secret. Any other failure is a 502. */
const PASSED_STATUSES: ReadonlyMap<number, number> = new Map([
  [403, 403],
  [404, 404],
  [409, 409],
  [422, 400],
]);

export type ProjectMemoryCall =
  | { op: "list"; filter: Record<string, string | number> }
  | { op: "detail"; id: string }
  | { op: "confirm"; id: string; expected_version: number }
  | {
      op: "correct";
      id: string;
      expected_version: number;
      title: string;
      body: string;
      aspect: string;
      trust: string;
      scope: string;
    }
  | { op: "disable"; id: string; expected_version: number; reason: string; replaced_by_key?: string | undefined };

interface Upstream {
  method: "GET" | "POST";
  path: string;
  body?: object;
}

const LIST_FILTERS = ["project", "agent", "level", "kind", "trust", "aspect", "scope", "state", "q", "offset"] as const;

function itemPath(id: string, action?: string): string {
  if (!UUID.test(id)) throw new HttpError(400, "Unknown memory item.");
  return action ? `/v1/knowledge/${id}/${action}` : `/v1/memory/items/${id}`;
}

export function listPath(filter: Record<string, string | number>): string {
  const query = new URLSearchParams({ limit: "100" });
  for (const key of LIST_FILTERS) {
    const value = filter[key];
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  return `/v1/memory/items?${query}`;
}

/** The write answer of the harness is a knowledge row with Go field names; keep its id and version. */
function writeResult(value: unknown): { id: string; version: number } {
  if (!isDynamicRecord(value) || !isString(value.ID) || typeof value.Version !== "number")
    throw new HttpError(502, "The harness sent an invalid answer.");
  return { id: value.ID, version: value.Version };
}

export class ProjectMemoryProxy {
  readonly #socketPath: string;
  #cached: { ok: boolean; at: number } | null = null;

  constructor(socketPath: string = join(homedir(), ".config", "kc-harness", "run", "owner.sock")) {
    this.#socketPath = socketPath;
  }

  /** True while the owner socket exists. This is what `#protocolSupport` advertises `project-memory-v1` on. */
  available(): boolean {
    const now = Date.now();
    if (this.#cached && now - this.#cached.at < SOCKET_CACHE_MS) return this.#cached.ok;
    let ok = false;
    try {
      ok = statSync(this.#socketPath).isSocket();
    } catch {
      ok = false;
    }
    this.#cached = { ok, at: now };
    return ok;
  }

  call(call: ProjectMemoryCall): Effect.Effect<object, ProjectMemoryFailure> {
    return io(() => this.#run(call));
  }

  async #run(call: ProjectMemoryCall): Promise<object> {
    switch (call.op) {
      case "list":
        return this.#send({ method: "GET", path: listPath(call.filter) });
      case "detail":
        return this.#send({ method: "GET", path: itemPath(call.id) });
      case "confirm":
        return writeResult(
          await this.#send({
            method: "POST",
            path: itemPath(call.id, "confirm"),
            body: { expected_version: call.expected_version },
          }),
        );
      case "disable":
        return writeResult(
          await this.#send({
            method: "POST",
            path: itemPath(call.id, "invalidate"),
            body: {
              expected_version: call.expected_version,
              reason: call.reason,
              ...(call.replaced_by_key ? { replaced_by_key: call.replaced_by_key } : {}),
            },
          }),
        );
      case "correct":
        return writeResult(await this.#correct(call));
    }
  }

  /** A correction keeps what the owner did not edit: sources, basis, applies_when and limits. */
  async #correct(call: Extract<ProjectMemoryCall, { op: "correct" }>): Promise<unknown> {
    const detail = await this.#send({ method: "GET", path: itemPath(call.id) });
    const old = isDynamicRecord(detail) && isDynamicRecord(detail.item) ? detail.item : null;
    if (!old) throw new HttpError(502, "The harness sent an invalid answer.");
    const basis = isString(old.basis) && old.basis !== "" ? old.basis : "proposed";
    return this.#send({
      method: "POST",
      path: itemPath(call.id, "supersede"),
      // The harness decodes the content with Go field names (no JSON tags on memory.Content).
      body: {
        expected_version: call.expected_version,
        Aspect: call.aspect,
        Trust: call.trust,
        Basis: call.trust === "CANDIDATE" ? basis : "",
        Scope: call.scope,
        Title: call.title,
        Body: call.body,
        AppliesWhen: isString(old.applies_when) ? old.applies_when : "",
        Limits: isString(old.limits) ? old.limits : "",
        SourceIDs: Array.isArray(old.source_ids) ? old.source_ids.filter(isString) : [],
      },
    });
  }

  #send(upstream: Upstream): Promise<object> {
    if (!this.available()) return Promise.reject(new HttpError(503, "The harness is not running on this server."));
    const payload = upstream.body === undefined ? undefined : JSON.stringify(upstream.body);
    return new Promise((resolve, reject) => {
      // One deadline for the whole call; the socket timeout alone restarts on each chunk.
      const deadline = setTimeout(() => {
        req.destroy();
        reject(new HttpError(502, "The harness did not answer in time."));
      }, REQUEST_TIMEOUT_MS);
      const settle =
        <T>(done: (value: T) => void) =>
        (value: T) => {
          clearTimeout(deadline);
          done(value);
        };
      resolve = settle(resolve);
      reject = settle(reject);
      const req = httpRequest(
        {
          socketPath: this.#socketPath,
          path: upstream.path,
          method: upstream.method,
          timeout: REQUEST_TIMEOUT_MS,
          headers: {
            accept: "application/json",
            ...(payload === undefined
              ? {}
              : { "content-type": "application/json", "content-length": Buffer.byteLength(payload) }),
          },
        },
        (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          response.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
              req.destroy();
              reject(new HttpError(502, "The harness answer is too large."));
              return;
            }
            chunks.push(chunk);
          });
          response.on("end", () => {
            const status = response.statusCode ?? 0;
            let parsed: unknown = null;
            try {
              parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            } catch {
              parsed = null;
            }
            if (status >= 200 && status < 300 && parsed !== null && typeof parsed === "object") {
              resolve(parsed);
              return;
            }
            const passed = PASSED_STATUSES.get(status);
            const message =
              isDynamicRecord(parsed) && isString(parsed.error)
                ? `Harness: ${parsed.error.slice(0, 500)}`
                : "The harness refused.";
            reject(new HttpError(passed ?? 502, passed ? message : "The harness failed."));
          });
          response.on("error", () => reject(new HttpError(502, "The harness did not answer.")));
        },
      );
      req.on("timeout", () => req.destroy(new Error("timeout")));
      req.on("error", () => reject(new HttpError(502, "The harness did not answer.")));
      if (payload !== undefined) req.write(payload);
      req.end();
    });
  }
}
