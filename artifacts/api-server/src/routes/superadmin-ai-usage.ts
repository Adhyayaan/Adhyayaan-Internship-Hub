import { Router, type IRouter, type Request } from "express";
import { GetSuperadminAiUsageResponse, GetSuperadminAiUsageUserResponse } from "@workspace/api-zod";
import { requireSuperadmin } from "../lib/auth";
import { PLATFORM, personReport, REPORT_DAYS, usageReport } from "../lib/ai-usage-store";

// AI's Superadmin page: token usage of every text AI call, by day, area, model and person.
const router: IRouter = Router();
router.use("/superadmin/ai-usage", requireSuperadmin);

const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const daysOf = (req: Request) => {
  const days = Number(req.query.days ?? 30);
  return (REPORT_DAYS as readonly number[]).includes(days) ? days : 30;
};

router.get("/superadmin/ai-usage", async (req, res): Promise<void> => {
  res.json(GetSuperadminAiUsageResponse.parse(await usageReport(daysOf(req))));
});

router.get("/superadmin/ai-usage/person", async (req, res): Promise<void> => {
  const userId = typeof req.query.userId === "string" ? req.query.userId : "";
  if (userId !== PLATFORM && !ACCOUNT_ID.test(userId)) {
    res.status(400).json({ error: "Choose an account from the AI usage list." });
    return;
  }
  res.json(GetSuperadminAiUsageUserResponse.parse(await personReport(userId, daysOf(req))));
});

export default router;
