import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { asc, eq } from "drizzle-orm";
import { db, jobhuntSources } from "@workspace/db";
import {
  CreateSuperadminJobhuntSourceBody,
  CreateSuperadminJobhuntSourceResponse,
  ListSuperadminJobhuntSourcesResponse,
  RefreshSuperadminJobhuntSourceParams,
  RefreshSuperadminJobhuntSourceResponse,
  UpdateSuperadminJobhuntSourceBody,
  UpdateSuperadminJobhuntSourceParams,
  UpdateSuperadminJobhuntSourceResponse,
} from "@workspace/api-zod";
import { isOfficialPortalUrl } from "../lib/jobhunt-source-parser";
import { refreshJobhuntSource } from "../lib/jobhunt-indexer";
import { readerProgress } from "../lib/jobhunt-notice-reader";
import { requireSuperadmin } from "../lib/auth";
import { requestNotification } from "../lib/notify";

const router: IRouter = Router();
router.use("/superadmin/jobhunt/sources", requireSuperadmin);

router.get("/superadmin/jobhunt/sources", async (_req, res): Promise<void> => {
  const sources = await db.select().from(jobhuntSources)
    .orderBy(jobhuntSources.governmentLevel, jobhuntSources.state, jobhuntSources.name);
  const grouped = new Map<string, typeof sources>();
  for (const source of sources) {
    const key = source.state ?? "Central";
    grouped.set(key, [...(grouped.get(key) ?? []), source]);
  }
  const coverage = [...grouped.entries()].map(([state, items]) => ({
    state,
    sourceCount: items.length,
    enabledCount: items.filter((source) => source.enabled).length,
    indexedCount: items.reduce((total, source) => total + source.lastIndexedCount, 0),
    latestSuccessAt: items.reduce<Date | null>((latest, source) =>
      source.lastSuccessAt && (!latest || source.lastSuccessAt > latest) ? source.lastSuccessAt : latest, null),
  })).sort((a, b) => a.state.localeCompare(b.state, "en-IN"));
  res.json(ListSuperadminJobhuntSourcesResponse.parse({ sources, coverage, reader: await readerProgress() }));
});

router.post("/superadmin/jobhunt/sources", async (req, res): Promise<void> => {
  const parsed = CreateSuperadminJobhuntSourceBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Check the portal name, official URL, state and refresh interval." }); return; }
  const data = parsed.data;
  const officialUrl = isOfficialPortalUrl(data.sourceUrl);
  if (!officialUrl) {
    res.status(400).json({ error: "Only HTTPS pages hosted on an Indian .gov.in or .nic.in portal can be indexed." });
    return;
  }
  if (data.governmentLevel === "Central" && data.state) {
    res.status(400).json({ error: "Central sources cannot be assigned to a single state." });
    return;
  }
  if (data.governmentLevel !== "Central" && !data.state) {
    res.status(400).json({ error: "Choose the state or Union Territory for this source." });
    return;
  }

  const [source] = await db.insert(jobhuntSources).values({
    id: randomUUID(),
    name: data.name.trim(),
    authority: data.authority.trim(),
    governmentLevel: data.governmentLevel,
    state: data.state?.trim() || null,
    sourceUrl: officialUrl.href,
    sourceType: data.sourceType,
    pollIntervalMinutes: data.pollIntervalMinutes,
    nextFetchAt: new Date(),
    createdBy: req.learner!.id,
  }).onConflictDoNothing().returning();
  if (!source) { res.status(409).json({ error: "This official portal is already registered." }); return; }
  res.status(201).json(CreateSuperadminJobhuntSourceResponse.parse(source));
});

router.patch("/superadmin/jobhunt/sources/:id", async (req, res): Promise<void> => {
  const params = UpdateSuperadminJobhuntSourceParams.safeParse(req.params);
  const parsed = UpdateSuperadminJobhuntSourceBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Check the source and availability setting." }); return; }
  const [source] = await db.update(jobhuntSources).set({
    enabled: parsed.data.enabled,
    nextFetchAt: parsed.data.enabled ? new Date() : undefined,
    updatedAt: new Date(),
  }).where(eq(jobhuntSources.id, params.data.id)).returning();
  if (!source) { res.status(404).json({ error: "Official source not found." }); return; }
  res.json(UpdateSuperadminJobhuntSourceResponse.parse(source));
});

router.post("/superadmin/jobhunt/sources/:id/refresh", async (req, res): Promise<void> => {
  const params = RefreshSuperadminJobhuntSourceParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Check the source identifier." }); return; }
  const [source] = await db.select({ id: jobhuntSources.id, name: jobhuntSources.name }).from(jobhuntSources)
    .where(eq(jobhuntSources.id, params.data.id)).orderBy(asc(jobhuntSources.id)).limit(1);
  if (!source) { res.status(404).json({ error: "Official source not found." }); return; }
  const result = await refreshJobhuntSource(source.id);
  const eventKey = `jobhunt-refresh:${source.id}:${new Date().toISOString().slice(0, 16)}`;
  void Promise.all([
    requestNotification("jobhunt", {
      recipientId: req.learner!.id,
      actorId: req.learner!.id,
      type: result.error ? "jobhunt_refresh_failed" : "jobhunt_refresh_complete",
      title: result.error ? "JobHunt refresh needs attention" : "JobHunt source refreshed",
      body: result.error
        ? `${source.name}: ${result.error.slice(0, 240)}`
        : `${source.name} · ${result.indexedCount} notices indexed.`,
      href: "/superadmin/jobhunt/sources",
      dedupeKey: eventKey,
    }),
    result.indexedCount > 0 ? requestNotification("jobhunt", {
      recipientId: req.learner!.id,
      actorId: req.learner!.id,
      type: "jobhunt_review_needed",
      title: "JobHunt notices are ready for review",
      body: `${result.indexedCount} notices from ${source.name} are waiting in the catalogue.`,
      href: "/superadmin/jobhunt",
      dedupeKey: `jobhunt-review:${source.id}:${new Date().toISOString().slice(0, 16)}`,
    }) : Promise.resolve(null),
  ]);
  res.json(RefreshSuperadminJobhuntSourceResponse.parse(result));
});

export default router;
