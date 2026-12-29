import { createServer, type Server } from "node:http";
import { createServer as createTlsServer } from "node:https";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { contentLoaded, loadContent } from "./lib/content-loader";
import { internalTlsEnabled, isLoopbackAddress, serverTlsOptions, tlsCheckMs, tlsMaterial } from "./lib/internal-tls";
import { logger } from "./lib/logger";
import { useLocalRegistrations } from "./lib/rpc/client";
import { readinessReport, setReadinessCheck, startRpcServer } from "./lib/rpc/server";
import { owns, runtime, selfName } from "./lib/runtime";
import { withSchedulerLease } from "./lib/scheduler-lease";
import { loadServiceIdentity } from "./lib/service-identity";
import { RPC_REGISTRATIONS } from "./rpc";
import { DEFAULT_GRPC_PORTS, DEFAULT_PORTS, type ServiceName } from "./services/registry";

loadServiceIdentity();

const stops: (() => void | Promise<void>)[] = [];
const scheduled = (name: string, start: () => () => void) => { stops.push(withSchedulerLease(name, start)); };
// Internal listeners (a service's REST, every gRPC server) bind SERVICE_BIND: loopback on one host, the private
// address across hosts. Off loopback they must use mutual TLS: plaintext internal traffic never leaves the host.
const internalHost = process.env["SERVICE_BIND"] ?? "127.0.0.1";
if (runtime.mode !== "all" && runtime.mode !== "worker" && !isLoopbackAddress(internalHost) && !internalTlsEnabled()) {
  throw new Error(`SERVICE_BIND=${internalHost} is not a loopback address: set INTERNAL_TLS=on (docs/mtls.md) before listening on it.`);
}

// gRPC first: Courses must be able to answer its own catalogue request below.
if (runtime.mode === "all") {
  useLocalRegistrations(RPC_REGISTRATIONS);
} else if (runtime.mode !== "worker") {
  const owner: ServiceName = runtime.mode === "gateway" ? "identity" : runtime.service;
  const port = Number(process.env["GRPC_PORT"] ?? process.env[`SERVICE_GRPC_PORT_${owner.toUpperCase()}`] ?? DEFAULT_GRPC_PORTS[owner]);
  const rpcServer = startRpcServer(owner, RPC_REGISTRATIONS.filter((registration) => registration.owner === owner), { port, host: internalHost });
  stops.push(rpcServer.close);
}

setReadinessCheck(async () => {
  let database = false;
  try { await db.execute(sql`select 1`); database = true; } catch { /* reported below */ }
  return { database, content: contentLoaded() };
});

// Routes read the catalogue and question banks when they load, so fill the content store first.
logger.info({ process: selfName(), documents: await loadContent() }, "Content loaded");

async function startJobhuntSchedulers() {
  // off: an operator pause (or a test) without changing which process owns the schedule.
  if (process.env.JOBHUNT_SCHEDULER === "off") { logger.info("JobHunt schedulers are switched off"); return; }
  const { initializeJobhuntSources, startJobhuntIndexer } = await import("./lib/jobhunt-indexer");
  const { startNoticeReader } = await import("./lib/jobhunt-notice-reader");
  scheduled("jobhunt-indexer", () => {
    let stop = () => {};
    let stopped = false;
    void initializeJobhuntSources()
      .then(() => { if (!stopped) stop = startJobhuntIndexer(); })
      .catch((error) => logger.error({ error: error instanceof Error ? error.message : String(error) }, "JobHunt source setup failed"));
    return () => { stopped = true; stop(); };
  });
  scheduled("jobhunt-notice-reader", startNoticeReader);
  const [{ runJobhuntReminderSweep }, { startReminderSweep }] = await Promise.all([import("./lib/jobhunt-reminders"), import("./lib/reminder-sweep")]);
  scheduled("jobhunt-reminders", () => startReminderSweep("jobhunt-reminders", runJobhuntReminderSweep));
}

async function startOwnedSchedulers() {
  if (owns("identity")) {
    const [{ pruneRateLimits }, { pruneExpiredSignIns }] = await Promise.all([import("./lib/shared-limits"), import("./lib/identity/sessions")]);
    scheduled("platform-maintenance", () => {
      const interval = setInterval(() => {
        void pruneRateLimits().catch(() => {});
        void pruneExpiredSignIns().catch((error) => logger.warn({ err: error instanceof Error ? error.message : String(error) }, "Could not prune expired sign-ins"));
      }, 60 * 60_000);
      return () => clearInterval(interval);
    });
  }
  if (owns("communication")) {
    const { startNotificationScheduler } = await import("./lib/notification-scheduler");
    scheduled("notification-sweep", startNotificationScheduler);
  }
  // Each owner sweeps its own records for reminders and asks Communication to deliver them (notification.requested).
  const { startReminderSweep } = await import("./lib/reminder-sweep");
  if (owns("identity")) {
    const { runAssessmentReminderSweep } = await import("./lib/identity/assessment-reminders");
    scheduled("assessment-reminders", () => startReminderSweep("assessment-reminders", runAssessmentReminderSweep));
  }
  if (owns("learning")) {
    const { runLearningReminderSweep } = await import("./lib/learning-reminders");
    scheduled("learning-reminders", () => startReminderSweep("learning-reminders", runLearningReminderSweep));
  }
  if (owns("projects")) {
    const { runProjectReminderSweep } = await import("./lib/projects-reminders");
    scheduled("project-reminders", () => startReminderSweep("project-reminders", runProjectReminderSweep));
  }
  // Account erasure: Identity reports requests a service has not answered in time; owners of stored files remove queued ones.
  if (owns("identity")) {
    const { reportOverdueErasures } = await import("./lib/identity/erasure");
    scheduled("erasure-overdue", () => startReminderSweep("erasure-overdue", reportOverdueErasures));
  }
  const { startStorageDeletions } = await import("./lib/storage-deletions");
  for (const service of ["learning", "projects", "communication"] as const) {
    if (owns(service)) scheduled(`storage-deletions:${service}`, () => startStorageDeletions(service));
  }
  if (runtime.mode !== "worker") {
    const { startMessaging } = await import("./lib/kafka/start");
    stops.push(...await startMessaging(scheduled));
  }
  if (owns("profile")) {
    const { startSignalsWorker } = await import("./lib/profile");
    scheduled("profile-signals", startSignalsWorker);
  }
  // JobHunt's schedules run in the monolith or in the dedicated worker, never in the JobHunt API.
  if (runtime.mode === "all" || runtime.mode === "worker") await startJobhuntSchedulers();
}

function shutdownOn(close: () => void) {
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    logger.info({ process: selfName() }, "Shutting down");
    close();
    void Promise.allSettled(stops.map((end) => end())).then(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

if (runtime.mode === "worker") {
  await startOwnedSchedulers();
  logger.info({ process: selfName() }, "Worker started");
  const heartbeat = setInterval(() => {
    void readinessReport().then((report) => logger.info({ process: selfName(), ...report }, "Worker heartbeat"));
  }, 5 * 60_000);
  shutdownOn(() => clearInterval(heartbeat));
} else {
  const { createApp } = await import("./app");
  // SERVICE_PORT_<NAME> is the same setting discovery uses (src/lib/discovery.ts), so one env file sets every port.
  const fallbackPort = runtime.mode === "service" ? Number(process.env[`SERVICE_PORT_${runtime.service.toUpperCase()}`] ?? DEFAULT_PORTS[runtime.service]) : 3000;
  const port = Number(process.env["API_PORT"] ?? process.env["PORT"] ?? fallbackPort);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`Invalid PORT value: "${process.env["API_PORT"] ?? process.env["PORT"]}"`);
  // A service listens privately; only the gateway (or the single process) faces Nginx.
  const host = runtime.mode === "service" ? internalHost : process.env["HOST"];

  const app = createApp();
  const { closeLimitsRedis, limitsRedis } = await import("./lib/redis");
  limitsRedis(); // connect now, before the first limited request
  stops.push(closeLimitsRedis);
  // The gateway forwards to services over mutual TLS when INTERNAL_TLS=on.
  const tls = runtime.mode === "service" ? tlsMaterial() : null;
  const server: Server = tls ? createTlsServer(serverTlsOptions(tls), app) as unknown as Server : createServer(app);
  if (tls) {
    let generation = tls.generation;
    const reload = setInterval(() => {
      const next = tlsMaterial();
      if (next && next.generation !== generation) {
        (server as unknown as import("node:tls").Server).setSecureContext(serverTlsOptions(next));
        generation = next.generation;
        logger.info({ process: selfName() }, "Reloaded internal TLS certificate");
      }
    }, tlsCheckMs());
    reload.unref();
  }
  if (owns("communication")) {
    const { startChatRealtime } = await import("./lib/chat-realtime");
    stops.push(startChatRealtime(server));
  } else if (runtime.mode === "gateway") {
    const { proxyWebSockets } = await import("./lib/gateway-proxy");
    proxyWebSockets(server);
  }
  server.listen(port, host, () => {
    logger.info({ process: selfName(), port, tls: Boolean(tls) }, "Server listening");
    void startOwnedSchedulers();
  });
  shutdownOn(() => server.close());
}
