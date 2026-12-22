import { Code, ConnectError, type Interceptor } from "@connectrpc/connect";
import { context as otelContext, SpanKind, SpanStatusCode } from "@opentelemetry/api";
import { logger } from "../logger";
import { verifyServiceAssertion, type Signer } from "../service-identity";
import { extractTrace, tracer } from "../tracing";
import { RPC_CALLER, scopeOf, type RpcRegistration } from "./define";
import { inboundCall } from "./client-context";

/** Parses gRPC's timeout header ("250m", "5S", ...) into milliseconds. */
export function parseGrpcTimeout(value: string | null): number | null {
  const match = value?.match(/^(\d{1,8})([HMSmun])$/);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = { H: 3_600_000, M: 60_000, S: 1000, m: 1, u: 0.001, n: 0.000001 }[match[2] as "H"];
  return amount * unit;
}

/** The timeout a request carries: gRPC's grpc-timeout, or the Connect protocol's (in-memory transport). */
export function requestTimeout(header: Headers): number | null {
  const connect = header.get("connect-timeout-ms");
  if (connect !== null) return /^\d{1,10}$/.test(connect) ? Number(connect) : null;
  return parseGrpcTimeout(header.get("grpc-timeout"));
}

/** Rewrites the remaining time on a retried request, in whichever protocol header it carries. */
export function setRequestTimeout(header: Headers, ms: number): void {
  const value = Math.max(1, Math.ceil(ms));
  if (header.has("connect-timeout-ms")) header.set("connect-timeout-ms", String(value));
  else header.set("grpc-timeout", `${value}m`);
}

/**
 * Server-side rules for every internal call: the caller proves who it is with a single-use
 * Ed25519 service assertion scoped to this exact method, and must be on the method's caller list.
 * Unauthenticated or unlisted callers fail closed. Health checks are open (they reveal nothing and
 * mTLS, where enabled, still applies).
 */
export function serverInterceptors(registrations: readonly RpcRegistration[]): Interceptor[] {
  const byService = new Map(registrations.map((registration) => [registration.service.typeName, registration]));

  const trace: Interceptor = (next) => async (req) => {
    const parent = extractTrace(req.header);
    return otelContext.with(parent, () => tracer().startActiveSpan(`${req.service.typeName}/${req.method.name}`, {
      kind: SpanKind.SERVER,
      attributes: { "rpc.system": "grpc", "rpc.service": req.service.typeName, "rpc.method": req.method.name },
    }, async (span) => {
      try {
        return await next(req);
      } catch (error) {
        const connectError = ConnectError.from(error);
        span.setStatus({ code: SpanStatusCode.ERROR, message: `${Code[connectError.code]}: ${connectError.rawMessage}` });
        if (connectError.code === Code.Internal || connectError.code === Code.Unknown) logger.error({ err: error, method: req.method.name }, "Internal call failed");
        throw connectError;
      } finally {
        span.end();
      }
    }));
  };

  const authorize: Interceptor = (next) => async (req) => {
    if (req.service.typeName === "grpc.health.v1.Health") return next(req);
    const registration = byService.get(req.service.typeName);
    if (!registration) throw new ConnectError("Unknown service.", Code.Unimplemented);
    const token = req.header.get("authorization")?.replace(/^Bearer /, "");
    const claims = verifyServiceAssertion(token, { audience: registration.owner, scope: scopeOf(req.service, req.method) });
    if (!claims) throw new ConnectError("A valid service assertion for this method is required.", Code.Unauthenticated);
    const allowed = (registration.callers as Record<string, readonly Signer[]>)[req.method.localName] ?? [];
    if (!allowed.includes(claims.iss)) {
      logger.warn({ caller: claims.iss, method: scopeOf(req.service, req.method) }, "Internal call refused by policy");
      throw new ConnectError(`${claims.iss} may not call ${req.method.name}.`, Code.PermissionDenied);
    }
    req.contextValues.set(RPC_CALLER, claims.iss);
    return next(req);
  };

  const deadline: Interceptor = (next) => async (req) => {
    const timeout = requestTimeout(req.header);
    if (timeout === null) return next(req);
    const call = { deadline: Date.now() + timeout, active: true };
    try {
      return await inboundCall.run(call, () => next(req));
    } finally {
      call.active = false;
    }
  };

  return [trace, authorize, deadline];
}
