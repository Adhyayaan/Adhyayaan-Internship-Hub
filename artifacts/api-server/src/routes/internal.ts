import { Router, type IRouter } from "express";
import { readinessReport } from "../lib/rpc/server";
import { selfName } from "../lib/runtime";

/**
 * Private endpoints that are not gRPC. Nginx never routes /internal. Service-to-service calls are
 * gRPC (src/rpc); this is only readiness, for systemd, the deploy scripts and services-mode.sh.
 */
export function buildInternalRouter(): IRouter {
  const router: IRouter = Router();
  router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  router.get("/ready", async (_req, res): Promise<void> => {
    const report = await readinessReport();
    res.status(report.ready ? 200 : 503).json({ ...report, process: selfName() });
  });
  return router;
}
