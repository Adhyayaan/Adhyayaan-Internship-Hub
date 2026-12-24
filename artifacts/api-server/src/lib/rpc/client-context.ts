import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The deadline (epoch ms) of the RPC this code runs inside, so calls it makes cannot outlive it.
 * `active` turns false when that RPC finishes: async context also flows into callbacks created
 * during the call that outlive it (a pooled database connection opened inside a handler, say),
 * and a finished call's deadline must not cut short work that merely inherited its context.
 */
export type InboundCall = { deadline: number; active: boolean };
export const inboundCall = new AsyncLocalStorage<InboundCall>();

/** The deadline still binding on code running now, if any. */
export function activeInboundDeadline(): number | null {
  const call = inboundCall.getStore();
  return call?.active ? call.deadline : null;
}
