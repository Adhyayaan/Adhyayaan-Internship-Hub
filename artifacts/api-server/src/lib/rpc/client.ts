import type { DescMethod, DescService } from "@bufbuild/protobuf";
import { Code, ConnectError, createClient, createRouterTransport, type CallOptions, type Client, type Interceptor, type Transport } from "@connectrpc/connect";
import { createGrpcTransport } from "@connectrpc/connect-node";
import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import type { ServiceName } from "../../services/registry";
import { grpcUrl } from "../discovery";
import { clientTlsOptions, tlsMaterial } from "../internal-tls";
import { logger } from "../logger";
import { runtime } from "../runtime";
import { signServiceAssertion, signersFor, type Signer } from "../service-identity";
import { injectTrace, tracer } from "../tracing";
import { CircuitBreaker, DEFAULT_BREAKER, type BreakerOptions } from "./breaker";
import { deadlineFor, idempotencyOf, scopeOf, type RpcRegistration } from "./define";
import { requestTimeout, serverInterceptors, setRequestTimeout } from "./server-interceptors";

import { activeInboundDeadline } from "./client-context";

const MAX_ATTEMPTS = 3;
const RETRYABLE = new Set([Code.Unavailable]);
/** Codes that mean the target is unwell. Business answers (NotFound, PermissionDenied, ...) do not trip a breaker. */
const INFRASTRUCTURE_FAILURES = new Set([Code.Unavailable, Code.DeadlineExceeded, Code.Internal, Code.Unknown, Code.ResourceExhausted, Code.DataLoss]);

const breakers = new Map<string, CircuitBreaker>();
let breakerOptions: BreakerOptions = DEFAULT_BREAKER;
/** Tests use a faster breaker. */
export function setBreakerOptions(options: BreakerOptions) { breakerOptions = options; breakers.clear(); }
export function breakerFor(target: ServiceName, method: string): CircuitBreaker {
  const key = `${target}/${method}`;
  let breaker = breakers.get(key);
  if (!breaker) breakers.set(key, (breaker = new CircuitBreaker(breakerOptions)));
  return breaker;
}

const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});


/**
 * Client-side rules for every internal call, in order: tracing, breaker, retries of idempotent
 * methods on UNAVAILABLE (bounded, jittered, inside the deadline), and a fresh single-use service
 * assertion per attempt.
 */
function clientInterceptor(caller: Signer, target: ServiceName): Interceptor {
  return (next) => async (req) => {
    const breaker = breakerFor(target, req.method.name);
    return tracer().startActiveSpan(`${req.service.typeName}/${req.method.name}`, {
      kind: SpanKind.CLIENT,
      attributes: { "rpc.system": "grpc", "rpc.service": req.service.typeName, "rpc.method": req.method.name, "adhyayaan.caller": caller, "peer.service": target },
    }, async (span) => {
      try {
        if (!breaker.allow()) {
          throw new ConnectError(`${target} is failing; not calling ${req.method.name} for a moment.`, Code.Unavailable);
        }
        const retryable = req.method.methodKind === "unary" && idempotencyOf(req.method) !== "UNKNOWN";
        const deadline = Date.now() + (requestTimeout(req.header) ?? 0);
        for (let attempt = 1; ; attempt++) {
          req.header.set("authorization", `Bearer ${signServiceAssertion({ iss: caller, aud: target, scope: scopeOf(req.service, req.method) })}`);
          const remaining = deadline - Date.now();
          if (remaining <= 0) throw new ConnectError("Deadline exceeded before the call could be made.", Code.DeadlineExceeded);
          setRequestTimeout(req.header, remaining);
          injectTrace(req.header);
          try {
            const response = await next(req);
            breaker.record(true);
            span.setAttribute("rpc.attempts", attempt);
            return response;
          } catch (error) {
            const code = ConnectError.from(error).code;
            breaker.record(!INFRASTRUCTURE_FAILURES.has(code));
            const backoff = 25 * 2 ** (attempt - 1) + Math.random() * 25;
            if (!retryable || !RETRYABLE.has(code) || attempt >= MAX_ATTEMPTS || deadline - Date.now() <= backoff || !breaker.allow()) throw error;
            logger.warn({ target, method: req.method.name, attempt, code: Code[code] }, "Retrying internal call");
            await sleep(backoff, req.signal);
          }
        }
      } catch (error) {
        const connectError = ConnectError.from(error);
        span.setStatus({ code: SpanStatusCode.ERROR, message: `${Code[connectError.code]}: ${connectError.rawMessage}` });
        throw connectError;
      } finally {
        span.end();
      }
    });
  };
}

/** A call's deadline: the method's default, cut to what the inbound call (if any) has left. */
function timeoutFor(target: ServiceName, method: DescMethod): number {
  let timeout = deadlineFor(target, method);
  const inbound = activeInboundDeadline();
  if (inbound !== null) timeout = Math.min(timeout, inbound - Date.now() - 5);
  return timeout;
}

let localRegistrations: readonly RpcRegistration[] | null = null;

/** Single-process mode: calls run in memory through the same client and server interceptors. */
export function useLocalRegistrations(registrations: readonly RpcRegistration[]): void {
  localRegistrations = registrations;
  transports.clear();
  clients.clear();
}

const transports = new Map<string, { generation: number; transport: Transport }>();

function transportFor(caller: Signer, target: ServiceName): Transport {
  const interceptors = [clientInterceptor(caller, target)];
  const key = `${caller}->${target}`;
  if (runtime.mode === "all") {
    const registrations = localRegistrations;
    if (!registrations) throw new Error("Single-process RPC used before useLocalRegistrations().");
    const cached = transports.get(key);
    if (cached) return cached.transport;
    const transport = createRouterTransport((router) => {
      for (const registration of registrations) if (registration.owner === target) router.service(registration.service, registration.impl);
    }, { transport: { interceptors }, router: { interceptors: serverInterceptors(registrations) } });
    transports.set(key, { generation: 0, transport });
    return transport;
  }
  const tls = tlsMaterial();
  const cached = transports.get(key);
  if (cached && cached.generation === (tls?.generation ?? 0)) return cached.transport;
  const transport = createGrpcTransport({
    baseUrl: grpcUrl(target),
    interceptors,
    ...(tls ? { nodeOptions: clientTlsOptions(tls) } : {}),
    pingIntervalMs: 30_000,
    idleConnectionTimeoutMs: 300_000,
  });
  transports.set(key, { generation: tls?.generation ?? 0, transport });
  return transport;
}

const clients = new Map<string, unknown>();

/**
 * A typed client for another service's gRPC API. `caller` is the service whose code makes the call;
 * this process must hold that signer's key, and the target's policy must allow that caller. Every
 * call gets a deadline (see deadlineFor) unless the caller passes its own timeoutMs.
 */
export function rpc<S extends DescService>(caller: Signer, target: ServiceName, service: S): Client<S> {
  if (!signersFor().includes(caller)) throw new Error(`This process cannot call as ${caller}.`);
  const key = `${caller}->${target}:${service.typeName}:${tlsMaterial()?.generation ?? 0}`;
  let client = clients.get(key) as Client<S> | undefined;
  if (!client) {
    const base = createClient(service, transportFor(caller, target)) as unknown as Record<string, (input: unknown, options?: CallOptions) => unknown>;
    const wrapped: Record<string, unknown> = {};
    for (const method of service.methods) {
      wrapped[method.localName] = (input: unknown, options: CallOptions = {}) => {
        const timeoutMs = options.timeoutMs ?? timeoutFor(target, method);
        if (timeoutMs <= 0) {
          const error = new ConnectError("The calling request has no time left.", Code.DeadlineExceeded);
          if (method.methodKind === "unary") return Promise.reject(error);
          throw error;
        }
        return base[method.localName]!(input, { ...options, timeoutMs });
      };
    }
    clients.set(key, (client = wrapped as unknown as Client<S>));
  }
  return client;
}

/** Whether an error means the other service could not answer (as opposed to answering "no"). */
export function isUnavailable(error: unknown): boolean {
  return INFRASTRUCTURE_FAILURES.has(ConnectError.from(error).code);
}
