import assert from "node:assert/strict";
import test from "node:test";

// Every route the API defines must reach a service that mounts its router; nothing may fall through the split.
const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== "/adhyayaan_test") throw new Error("Set TEST_DATABASE_URL to the local adhyayaan_test database.");
process.env.DATABASE_URL = databaseUrl;

await (await import("../src/single-process")).startSingleProcess();
const [{ ROUTERS }, { SERVICE_ROUTERS, serviceForPath }, { pool }] = await Promise.all([
  import("../src/routes"), import("../src/services/registry"), import("@workspace/db"),
]);

type Layer = { route?: { path: string; methods: Record<string, boolean> } };
const routesOf = (router: { stack: Layer[] }) => router.stack.filter((layer) => layer.route).map((layer) => ({
  path: layer.route!.path, methods: Object.keys(layer.route!.methods).map((method) => method.toUpperCase()),
}));

test("every route has an owning service that mounts its router", async (t) => {
  t.after(() => pool.end());
  const unowned: string[] = [];
  const unmounted: string[] = [];
  const served = new Map<string, Set<string>>();
  let total = 0;
  for (const [name, router] of Object.entries(ROUTERS)) {
    for (const route of routesOf(router as unknown as { stack: Layer[] })) {
      total++;
      const owner = serviceForPath(route.path);
      if (!owner) { unowned.push(`${route.methods.join(",")} ${route.path} (${name})`); continue; }
      if (!SERVICE_ROUTERS[owner].includes(name as never)) unmounted.push(`${route.path}: ${owner} does not mount ${name}`);
      served.set(owner, (served.get(owner) ?? new Set()).add(name));
    }
  }
  assert.ok(total > 190, `found only ${total} routes; did the router shape change?`);
  assert.deepEqual(unowned, [], "routes no service owns");
  assert.deepEqual(unmounted, [], "routes whose owner does not mount their router");
  // And no service mounts a router it serves nothing from (stale configuration).
  for (const [service, names] of Object.entries(SERVICE_ROUTERS)) {
    for (const name of names) {
      if (name === "health") continue;
      assert.ok(served.get(service)?.has(name), `${service} mounts ${name} but owns none of its routes`);
    }
  }
});
