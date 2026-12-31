import { Router, type IRouter } from "express";
import { db, gameResults } from "@workspace/db";
import { desc, eq, sql } from "drizzle-orm";
import { GetGameProgressResponse, SaveGameResultBody } from "@workspace/api-zod";
import { requireStudent } from "../lib/auth";

const router: IRouter = Router();
router.post("/games/results", requireStudent, async (req, res): Promise<void> => {
  const parsed = SaveGameResultBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "This game result is not valid." }); return; }
  await db.insert(gameResults).values({ ...parsed.data, userId: req.learner!.id }).onConflictDoNothing();
  res.status(204).end();
});
router.get("/games/progress", requireStudent, async (req, res): Promise<void> => {
  const mine = eq(gameResults.userId, req.learner!.id);
  const [levels, recent] = await Promise.all([
    db.select({
      game: gameResults.game, difficulty: gameResults.difficulty, mode: gameResults.mode,
      played: sql<number>`count(*)::int`,
      won: sql<number>`(count(*) filter (where ${gameResults.outcome} = 'win'))::int`,
      bestScore: sql<number | null>`max(${gameResults.score})`,
      bestSeconds: sql<number | null>`min(${gameResults.durationSeconds}) filter (where ${gameResults.outcome} = 'win')`,
    }).from(gameResults).where(mine).groupBy(gameResults.game, gameResults.difficulty, gameResults.mode),
    db.select().from(gameResults).where(mine).orderBy(desc(gameResults.createdAt)).limit(10),
  ]);
  res.json(GetGameProgressResponse.parse({ levels, recent: recent.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })) }));
});

export default router;
