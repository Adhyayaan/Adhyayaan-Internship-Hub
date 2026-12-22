import { context, propagation, trace, type Context, type Tracer } from "@opentelemetry/api";

/**
 * Distributed tracing helpers (docs/migration-progress.md, "Tracing"). The SDK itself starts in
 * src/tracing-preload.ts, loaded with `node --import` before the app so instrumentation can hook
 * http, express, pg and ioredis. These helpers carry W3C trace context across the hops the
 * instrumentation does not see: gRPC metadata, Kafka headers and the outbox.
 */
export const tracer = (): Tracer => trace.getTracer("adhyayaan");

type Carrier = Headers | Record<string, string | string[] | undefined>;

const setter = {
  set(carrier: Carrier, key: string, value: string) {
    if (carrier instanceof Headers) carrier.set(key, value);
    else carrier[key] = value;
  },
};
const getter = {
  get(carrier: Carrier, key: string) {
    const value = carrier instanceof Headers ? carrier.get(key) ?? undefined : carrier[key];
    return Array.isArray(value) ? value[0] : value;
  },
  keys(carrier: Carrier) {
    return carrier instanceof Headers ? [...carrier.keys()] : Object.keys(carrier);
  },
};

/** Writes the active trace context (traceparent, tracestate) into outgoing headers. */
export function injectTrace(carrier: Carrier, from: Context = context.active()): void {
  propagation.inject(from, carrier, setter);
}

/** The context described by incoming headers, as the parent for this side's spans. */
export function extractTrace(carrier: Carrier): Context {
  return propagation.extract(context.active(), carrier, getter);
}

/** The active traceparent, stored with outbox events so consumers continue the producer's trace. */
export function currentTraceparent(): string {
  const carrier: Record<string, string> = {};
  injectTrace(carrier);
  return carrier.traceparent ?? "";
}

/** Trace and span ids of the active span, for log lines. */
export function traceIds(): { trace_id?: string; span_id?: string } {
  const span = trace.getActiveSpan()?.spanContext();
  return span && span.traceId !== "00000000000000000000000000000000" ? { trace_id: span.traceId, span_id: span.spanId } : {};
}
