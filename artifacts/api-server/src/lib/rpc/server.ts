import http2 from "node:http2";
import { connectNodeAdapter } from "@connectrpc/connect-node";
import { healthV1 } from "@workspace/contracts";
import type { ServiceName } from "../../services/registry";
import { serverTlsOptions, tlsCheckMs, tlsMaterial } from "../internal-tls";
import { logger } from "../logger";
import type { RpcRegistration } from "./define";
import { serverInterceptors } from "./server-interceptors";

export type ReadinessCheck = () => Promise<Record<string, boolean>>;

let readiness: ReadinessCheck = async () => ({ process: true });

/** What this process must have working before it reports ready (database, projections caught up, ...). */
export function setReadinessCheck(check: ReadinessCheck): void {
  readiness = check;
}

/** Readiness as a map of named checks, and whether all pass. Shared by gRPC health and /internal/ready. */
export async function readinessReport(): Promise<{ ready: boolean; checks: Record<string, boolean> }> {
  let checks: Record<string, boolean>;
  try {
    checks = await readiness();
  } catch {
    checks = { readiness: false };
  }
  return { ready: Object.values(checks).every(Boolean), checks };
}

const { HealthCheckResponse_ServingStatus: Status } = healthV1;

/**
 * Starts this process's gRPC listener (HTTP/2): its services' implementations plus the standard
 * grpc.health.v1 service. With INTERNAL_TLS=on it is TLS 1.3 and requires a client certificate
 * from the internal CA; the certificate is swapped in place when the renewal timer replaces it.
 */
export function startRpcServer(owner: ServiceName, registrations: readonly RpcRegistration[], { port, host }: { port: number; host: string }) {
  const handler = connectNodeAdapter({
    grpc: true,
    grpcWeb: false,
    connect: false,
    interceptors: serverInterceptors(registrations),
    routes: (router) => {
      for (const registration of registrations) router.service(registration.service, registration.impl);
      router.service(healthV1.Health, {
        async check(request) {
          if (request.service && !registrations.some((r) => r.service.typeName === request.service)) return { status: Status.SERVICE_UNKNOWN };
          const { ready } = await readinessReport();
          return { status: ready ? Status.SERVING : Status.NOT_SERVING };
        },
      });
    },
  });

  const tls = tlsMaterial();
  const server = tls ? http2.createSecureServer({ ...serverTlsOptions(tls), allowHTTP1: false }, handler) : http2.createServer(handler);
  let generation = tls?.generation ?? 0;
  const reload = tls ? setInterval(() => {
    const next = tlsMaterial();
    if (next && next.generation !== generation) {
      (server as http2.Http2SecureServer).setSecureContext(serverTlsOptions(next));
      generation = next.generation;
      logger.info({ owner }, "Reloaded internal TLS certificate");
    }
  }, tlsCheckMs()) : null;
  reload?.unref();

  const sessions = new Set<http2.ServerHttp2Session>();
  server.on("session", (session) => { sessions.add(session); session.once("close", () => sessions.delete(session)); });
  server.listen(port, host, () => logger.info({ owner, port, host, tls: Boolean(tls) }, "gRPC listening"));
  server.on("error", (err) => { logger.error({ err, owner, port }, "gRPC server error"); process.exit(1); });

  return {
    server,
    close: () => new Promise<void>((resolve) => {
      if (reload) clearInterval(reload);
      server.close(() => resolve());
      for (const session of sessions) session.close();
      setTimeout(() => { for (const session of sessions) session.destroy(); }, 5_000).unref();
    }),
  };
}
