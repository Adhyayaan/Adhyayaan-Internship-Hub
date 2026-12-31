import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test"
  || !["127.0.0.1", "localhost"].includes(new URL(databaseUrl).hostname)) {
  throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
}
process.env.DATABASE_URL = databaseUrl;
process.env.NODE_ENV = "production";
process.env.PUBLIC_APP_ORIGIN = "https://example.test";
process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = "http://127.0.0.1:1";
process.env.AI_INTEGRATIONS_OPENAI_API_KEY = "test-config";

await (await import("../src/single-process")).startSingleProcess();
const { createSession } = await import("../src/lib/identity/sessions");
const [{ default: app }, { db, pool, learners, gameResults }, { inArray }] = await Promise.all([
  import("../src/app"), import("@workspace/db"), import("drizzle-orm"),
]);

test("game results: saved once, private to the student, with the best for each level", { timeout: 60_000 }, async (t) => {
  const server = createServer(app);
  const accounts: string[] = [];
  t.after(async () => {
    try {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await db.delete(gameResults).where(inArray(gameResults.userId, accounts));
      await db.delete(learners).where(inArray(learners.id, accounts));
    } finally {
      await pool.end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");

  async function account(role: "student" | "superadmin") {
    const id = randomUUID();
    await db.insert(learners).values({ id, email: `${id}@example.test`, role, passwordHash: "x", name: role, college: "Test College", discipline: "General" });
    accounts.push(id);
    let cookie = "";
    await createSession({ cookies: {}, get: () => undefined } as never, { cookie: (name: string, value: string) => { cookie = `${name}=${value}`; } } as never, id);
    return cookie;
  }
  const [student, other, admin] = [await account("student"), await account("student"), await account("superadmin")];
  const call = (path: string, cookie: string, body?: unknown) => fetch(`http://127.0.0.1:${address.port}/api${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Sec-Fetch-Site": "same-origin", Cookie: cookie, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sudoku = (outcome: string, durationSeconds: number) => ({
    id: randomUUID(), game: "sudoku", difficulty: "easy", mode: null, outcome, score: null, accuracy: null, durationSeconds,
  });
  const save = async (body: unknown, status = 204, cookie = student) => assert.equal((await call("/games/results", cookie, body)).status, status);

  const won = sudoku("win", 300);
  await save(won);
  await save(won); // a retry
  await save(sudoku("win", 240));
  await save(sudoku("loss", 30));
  await save({ ...sudoku("win", 1), id: randomUUID(), game: "math-sprint", difficulty: "hard", mode: "sprint", outcome: null, score: 23, accuracy: 90 });
  await save({ ...sudoku("win", 1), difficulty: "impossible" }, 400);
  await save({ ...sudoku("win", 1), durationSeconds: -1 }, 400);
  await save(sudoku("win", 1), 403, admin);
  await save(sudoku("win", 1), 401, "");

  const progress = await (await call("/games/progress", student)).json() as { levels: { game: string }[]; recent: unknown[] };
  const level = (game: string) => progress.levels.find((l) => l.game === game);
  assert.equal(progress.levels.length, 2);
  // The 30-second loss is not a best time.
  assert.deepEqual(level("sudoku"), { game: "sudoku", difficulty: "easy", mode: null, played: 3, won: 2, bestScore: null, bestSeconds: 240 });
  assert.deepEqual(level("math-sprint"), { game: "math-sprint", difficulty: "hard", mode: "sprint", played: 1, won: 0, bestScore: 23, bestSeconds: null });
  assert.equal(progress.recent.length, 4);
  assert.deepEqual(await (await call("/games/progress", other)).json(), { levels: [], recent: [] });
});
