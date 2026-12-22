import type { DescMethod, DescService } from "@bufbuild/protobuf";
import { createContextKey, type ServiceImpl } from "@connectrpc/connect";
import type { ServiceName } from "../../services/registry";
import type { Signer } from "../service-identity";

/**
 * A gRPC service implementation and who may call it. Each method lists the signers allowed to
 * call it: scoped authorization lives next to the code it protects, and the type forces a list for
 * every method. A token for one method cannot call another (the scope is the method).
 */
export type RpcRegistration<S extends DescService = DescService> = {
  owner: ServiceName;
  service: S;
  impl: ServiceImpl<S>;
  callers: { readonly [K in keyof ServiceImpl<S>]: readonly Signer[] };
};

export function defineRpc<S extends DescService>(registration: RpcRegistration<S>): RpcRegistration<S> {
  return registration;
}

/** The scope a service assertion must carry to call a method. */
export const scopeOf = (service: DescService, method: DescMethod) => `${service.typeName}/${method.name}`;

/** The verified calling service, for handlers that answer differently per caller. */
export const RPC_CALLER = createContextKey<Signer | null>(null, { description: "verified calling service" });

type Idempotency = "NO_SIDE_EFFECTS" | "IDEMPOTENT" | "UNKNOWN";

/** The proto method's idempotency_level: only NO_SIDE_EFFECTS and IDEMPOTENT methods are retried. */
export function idempotencyOf(method: DescMethod): Idempotency {
  // MethodOptions.IdempotencyLevel: 0 unknown, 1 no side effects, 2 idempotent.
  const level = Number(method.idempotency);
  return level === 1 ? "NO_SIDE_EFFECTS" : level === 2 ? "IDEMPOTENT" : "UNKNOWN";
}

/**
 * Default deadline per call. Override with RPC_DEADLINE_MS (every method) or
 * RPC_DEADLINE_MS__<SERVICE>__<METHOD>, e.g. RPC_DEADLINE_MS__IDENTITY__GETSESSION=800.
 */
export function deadlineFor(owner: ServiceName, method: DescMethod, env: NodeJS.ProcessEnv = process.env): number {
  const specific = env[`RPC_DEADLINE_MS__${owner.toUpperCase()}__${method.name.toUpperCase()}`];
  const general = env.RPC_DEADLINE_MS;
  const value = Number(specific ?? general ?? NaN);
  if (Number.isFinite(value) && value > 0) return value;
  if (method.methodKind === "server_streaming") return 120_000;
  return idempotencyOf(method) === "NO_SIDE_EFFECTS" ? 2_000 : 5_000;
}
