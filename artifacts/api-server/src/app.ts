import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { buildRouter } from "./routes";
import { buildInternalRouter } from "./routes/internal";
import { logger } from "./lib/logger";
import { loadAssertedLearner } from "./lib/auth";
import { loadLearner } from "./lib/identity/sessions";
import { apiRequestAllowed } from "./lib/api-access";
import { proxyRequest } from "./lib/gateway-proxy";
import { LimitsUnavailable } from "./lib/shared-limits";
import { runtime as currentRuntime, type Runtime } from "./lib/runtime";
import { SERVICE_ROUTERS, serviceForPath, type ServiceName } from "./services/registry";

const isBinaryUpload = (req: Request) =>
  req.method === "PUT"
  && (/^\/api\/(?:projects\/assignments|mentorship\/threads|support-groups)\/[0-9a-f-]{36}\/upload-content\/?$/i.test(req.path)
    || /^\/api\/superadmin\/reels\/[0-9a-f-]{36}\/video\/?$/i.test(req.path));
const isGuideBookSave = (req: Request) =>
  req.method === "PATCH" && /^\/api\/guide\/study-books\/[0-9]{2}\/draft\/?$/i.test(req.path);

function jsonBodies() {
  const jsonParser = express.json({ limit: "100kb" });
  return (req: Request, res: Response, next: NextFunction) => isBinaryUpload(req) || isGuideBookSave(req) ? next() : jsonParser(req, res, next);
}

/** Browser-facing rules: only the Adhyayaan website may call, and only same-origin JSON mutations. */
function edgePolicies(app: Express) {
  app.use("/api", (req, res, next) => {
    const allowed = apiRequestAllowed({
      path: req.originalUrl.split("?")[0],
      fetchSite: req.get("sec-fetch-site"),
      origin: req.get("origin"),
      referer: req.get("referer"),
      host: req.get("host"),
      forwardedHost: req.get("x-forwarded-host")?.split(",")[0]?.trim(),
      nativeApp: req.get("x-client") === "mobile",
    });
    if (allowed) { next(); return; }
    res.setHeader("Cache-Control", "no-store");
    res.status(403).json({ error: "This API is only available from the Adhyayaan website." });
  });
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cache-Control", "no-store");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.get("origin");
      const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
      if (origin) {
        try {
          const host = new URL(origin).host;
          if (host !== req.get("host") && host !== forwardedHost) {
            res.status(403).json({ error: "Cross-origin requests are not allowed." }); return;
          }
        } catch { res.status(403).json({ error: "Invalid request origin." }); return; }
      }
      if (!isBinaryUpload(req) && req.method !== "DELETE" && !req.is("application/json") && Number(req.get("content-length") ?? 0) > 0) {
        res.status(415).json({ error: "Send application/json." }); return;
      }
    }
    next();
  });
}

/** Mounts the routers a service serves, answering only the paths that service owns. */
function serviceApi(service: ServiceName) {
  const mounted = new Set(SERVICE_ROUTERS[service]);
  const router = buildRouter((name) => mounted.has(name));
  return [
    (req: Request, res: Response, next: NextFunction) => {
      if (req.path === "/healthz" || serviceForPath(req.path) === service) { next(); return; }
      res.status(404).json({ error: "Not found." });
    },
    router,
  ];
}

/**
 * One factory for every process shape:
 * - all: the whole API, exactly as before the split.
 * - gateway: browser policies, sessions and Identity; every other path is proxied to its service.
 * - service: one service's routes, trusting only the gateway's signed assertion.
 */
export function createApp(runtime: Runtime = currentRuntime): Express {
  if (runtime.mode === "worker") throw new Error("A worker has no HTTP API.");
  const app: Express = express();
  // Behind the gateway the client address is two proxies away (Nginx, then the gateway).
  app.set("trust proxy", runtime.mode === "service" ? 2 : 1);
  app.disable("x-powered-by");

  app.use(
    pinoHttp({
      logger,
      serializers: {
        req(req) {
          return {
            id: req.id,
            method: req.method,
            url: req.url?.split("?")[0],
          };
        },
        res(res) {
          return {
            statusCode: res.statusCode,
          };
        },
      },
    }),
  );

  app.use("/internal", buildInternalRouter());

  if (runtime.mode === "service") {
    app.use(jsonBodies());
    const asserted = loadAssertedLearner(runtime.service);
    // Liveness stays open so systemd and the deploy script can probe a service directly.
    app.use((req, res, next) => req.path === "/api/healthz" ? next() : asserted(req, res, next));
    app.use("/api", ...serviceApi(runtime.service));
  } else {
    edgePolicies(app);
    app.use(cookieParser());
    app.use(loadLearner);
    if (runtime.mode === "gateway") {
      app.use("/api", (req, res, next) => {
        const owner = serviceForPath(req.path);
        if (owner === "identity") { next(); return; }
        if (!owner) { res.status(404).json({ error: "Not found." }); return; }
        proxyRequest(owner, req, res);
      });
      app.use(jsonBodies());
      app.use("/api", ...serviceApi("identity"));
    } else {
      app.use(jsonBodies());
      app.use("/api", buildRouter());
    }
  }

  app.use((err: Error & { status?: number }, req: Request, res: Response, _next: NextFunction) => {
    req.log.error({ err }, "Request failed");
    if (err instanceof LimitsUnavailable) { res.status(503).set("Retry-After", "60").json({ error: err.message }); return; }
    res.status(err.status && err.status >= 400 && err.status < 500 ? err.status : 500)
      .json({ error: err.status === 400 ? "The request was not valid JSON." : "Something went wrong. Please retry." });
  });

  return app;
}

/** The whole API in one process: what tests and the default SERVICE=all start. */
const app: Express = createApp({ mode: "all" });
export default app;
