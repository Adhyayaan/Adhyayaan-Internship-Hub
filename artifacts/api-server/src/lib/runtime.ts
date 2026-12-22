import { isServiceName, type ServiceName } from "../services/registry";

/**
 * What this process runs, from the SERVICE environment variable:
 * - unset or "all": the whole API in one process, exactly as before the split (the rollback target).
 * - "gateway": the public /api and /ws entry point, with Identity inside it.
 * - a service name: that service's private API, reached only through the gateway.
 * - "jobhunt-worker": JobHunt's scheduled indexing and notice reading, with no public listener.
 */
export type Runtime =
  | { mode: "all" }
  | { mode: "gateway" }
  | { mode: "service"; service: Exclude<ServiceName, "identity"> }
  | { mode: "worker"; worker: "jobhunt" };

export function parseRuntime(value: string | undefined = process.env.SERVICE): Runtime {
  const name = (value ?? "").trim();
  if (!name || name === "all") return { mode: "all" };
  if (name === "gateway") return { mode: "gateway" };
  if (name === "jobhunt-worker") return { mode: "worker", worker: "jobhunt" };
  if (isServiceName(name) && name !== "identity") return { mode: "service", service: name };
  throw new Error(`Unknown SERVICE "${name}". Use all, gateway, jobhunt-worker or one of the service names.`);
}

export const runtime: Runtime = parseRuntime();

/** The name this process signs internal requests with. */
export function selfName(current: Runtime = runtime): string {
  if (current.mode === "service") return current.service;
  if (current.mode === "worker") return "jobhunt-worker";
  return current.mode === "gateway" ? "gateway" : "all";
}

/** Whether this process holds the given service's code and data, so it can act without a network call. */
export function owns(service: ServiceName, current: Runtime = runtime): boolean {
  switch (current.mode) {
    case "all": return true;
    case "gateway": return service === "identity";
    case "service": return current.service === service;
    case "worker": return service === "jobhunt";
  }
}

/**
 * The service identity shared code signs calls with: the service a process runs, Identity in the
 * gateway, JobHunt in its worker. In single-process mode every identity is held; shared code acts
 * as Identity there.
 */
export function primarySigner(current: Runtime = runtime): ServiceName {
  switch (current.mode) {
    case "service": return current.service;
    case "worker": return "jobhunt";
    default: return "identity";
  }
}
