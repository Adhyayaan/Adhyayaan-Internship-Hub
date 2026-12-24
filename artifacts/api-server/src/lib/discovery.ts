import { DEFAULT_GRPC_PORTS, DEFAULT_PORTS, type ServiceName } from "../services/registry";
import { internalTlsEnabled } from "./internal-tls";

/**
 * Where a service listens, by DNS name (docs/migration-progress.md, "Networking").
 *
 * With SERVICE_DOMAIN set (production: "adhyayaan.internal"), a service is
 * <service>.<SERVICE_DOMAIN>, resolved by /etc/hosts on a single host or by private DNS across
 * hosts. Without it (development, tests), everything is on 127.0.0.1. SERVICE_URL_<NAME> and
 * SERVICE_GRPC_URL_<NAME> override a single service. The scheme is https when INTERNAL_TLS=on.
 */
function base(service: ServiceName, port: number, env: NodeJS.ProcessEnv): string {
  const scheme = internalTlsEnabled(env) ? "https" : "http";
  const domain = env.SERVICE_DOMAIN?.trim();
  return `${scheme}://${domain ? `${service}.${domain}` : "127.0.0.1"}:${port}`;
}

/** The service's REST listener, which the gateway forwards /api requests to. */
export function httpUrl(service: ServiceName, env: NodeJS.ProcessEnv = process.env): string {
  return env[`SERVICE_URL_${service.toUpperCase()}`] ?? base(service, Number(env[`SERVICE_PORT_${service.toUpperCase()}`] ?? DEFAULT_PORTS[service]), env);
}

/** The service's gRPC listener. */
export function grpcUrl(service: ServiceName, env: NodeJS.ProcessEnv = process.env): string {
  return env[`SERVICE_GRPC_URL_${service.toUpperCase()}`] ?? base(service, Number(env[`SERVICE_GRPC_PORT_${service.toUpperCase()}`] ?? DEFAULT_GRPC_PORTS[service]), env);
}
