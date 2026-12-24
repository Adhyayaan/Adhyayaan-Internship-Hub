import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import { sharedStore } from "../lib/shared-limits";
import { AskAdhyaAgentBody, AskAdhyaAgentResponse } from "@workspace/api-zod";
import { db } from "@workspace/db";
import { emitEvent } from "../lib/events";
import { requireStudent } from "../lib/auth";
import { oneAtATime } from "../lib/ai-guard";
import { runAdhyaAgent } from "../lib/adhya-agent";

/** Adhya as a website agent: helps the student open pages, follow steps and prepare actions to confirm. */
const router: IRouter = Router();

const agentLimit = rateLimit({ store: sharedStore("adhya-agent"),
  windowMs: 60_000, limit: 20, keyGenerator: (req) => req.learner!.id, standardHeaders: "draft-7", legacyHeaders: false,
  message: { error: "Please wait a minute before asking Adhya again." },
});

router.post("/adhya/agent", requireStudent, agentLimit, oneAtATime, async (req, res): Promise<void> => {
  const parsed = AskAdhyaAgentBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Ask Adhya something in a sentence or two." }); return; }
  try {
    const reply = await runAdhyaAgent({
      userId: req.learner!.id,
      name: req.learner!.name ?? "",
      ...parsed.data,
      message: parsed.data.message.trim(),
    });
    await emitEvent(db, { type: "ai.question_asked", learnerId: req.learner!.id, payload: { tool: "adhya", source: "adhya" } });
    res.set("Cache-Control", "private, no-store").json(AskAdhyaAgentResponse.parse(reply));
  } catch (error) {
    req.log.error({ err: error }, "Adhya agent failed");
    res.status(502).json({ error: "Adhya could not answer just now. Please try again in a moment." });
  }
});

export default router;
