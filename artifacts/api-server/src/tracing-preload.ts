/**
 * Starts OpenTelemetry before the app loads: `node --import ./dist/tracing-preload.mjs ./dist/index.mjs`.
 *
 * Exports spans over OTLP/HTTP (protobuf) to Grafana Tempo when OTEL_EXPORTER_OTLP_ENDPOINT is set
 * (production: http://tempo.adhyayaan.internal:4318). Without an endpoint, trace context is still
 * created and propagated, so trace ids appear in logs and across services.
 *   OTEL_TRACES_SAMPLER_ARG   fraction of new traces kept (default 1); child spans follow the parent
 *   OTEL_SERVICE_NAME         overrides "adhyayaan-<process>"
 */
import { register } from "node:module";
import { context, propagation, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { CompositePropagator, W3CBaggagePropagator, W3CTraceContextPropagator } from "@opentelemetry/core";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { registerInstrumentations } from "@opentelemetry/instrumentation";
import { ExpressInstrumentation } from "@opentelemetry/instrumentation-express";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { PgInstrumentation } from "@opentelemetry/instrumentation-pg";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchSpanProcessor, ParentBasedSampler, TraceIdRatioBasedSampler, TracerProvider, type SpanProcessor } from "@opentelemetry/sdk-trace";
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from "@opentelemetry/semantic-conventions";

// ESM hooks, so instrumentation also sees modules loaded with `import`.
register("@opentelemetry/instrumentation/hook.mjs", import.meta.url);

const processName = (process.env.SERVICE ?? "").trim() || "all";
const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.replace(/\/$/, "");
const ratio = Number(process.env.OTEL_TRACES_SAMPLER_ARG ?? 1);

const spanProcessors: SpanProcessor[] = endpoint
  ? [new BatchSpanProcessor({ exporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }), maxQueueSize: 4096, scheduledDelayMillis: 2000 })]
  : [];

const provider = new TracerProvider({
  resource: resourceFromAttributes({
    [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME ?? `adhyayaan-${processName}`,
    [ATTR_SERVICE_VERSION]: process.env.ADHYAYAAN_RELEASE ?? "dev",
  }),
  sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(Number.isFinite(ratio) ? ratio : 1) }),
  spanProcessors,
});

context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
propagation.setGlobalPropagator(new CompositePropagator({ propagators: [new W3CTraceContextPropagator(), new W3CBaggagePropagator()] }));
trace.setGlobalTracerProvider(provider);

registerInstrumentations({
  tracerProvider: provider,
  instrumentations: [
    new HttpInstrumentation({
      // Liveness probes would drown real traffic.
      ignoreIncomingRequestHook: (req) => req.url === "/api/healthz" || req.url === "/internal/ready",
    }),
    new ExpressInstrumentation(),
    new PgInstrumentation({ enhancedDatabaseReporting: false }),
    new IORedisInstrumentation(),
  ],
});

let flushed = false;
async function flush() {
  if (flushed) return;
  flushed = true;
  await provider.shutdown().catch(() => undefined);
}
process.once("beforeExit", flush);
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => { void flush(); });
