// Run with: node --experimental-strip-types --import ./test/ts-resolve.mjs --test src/lib/rpc/rpc.test.mjs
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Code, ConnectError } from "@connectrpc/connect";
import { identityV1, learningV1 } from "@workspace/contracts";
import { loadServiceIdentity } from "../service-identity.ts";
import { breakerFor, rpc, setBreakerOptions, useLocalRegistrations } from "./client.ts";
import { defineRpc } from "./define.ts";
import { parseGrpcTimeout } from "./server-interceptors.ts";

loadServiceIdentity({ current: { mode: "all" } });

const codeOf = async (promise) => { try { await promise; return "OK"; } catch (error) { return Code[ConnectError.from(error).code]; } };

let calls;
let behaviour;
function registrations() {
  return [
    defineRpc({
      owner: "identity",
      service: identityV1.IdentityService,
      callers: { getSession: ["communication"], markAssessmentSkipped: ["profile"], markAssessmentCompleted: ["learning"], batchGetLearners: ["learning"], getRole: ["learning"], snapshotLearners: [] },
      impl: {
        async getSession() { calls.getSession++; return behaviour.getSession(); },
        async markAssessmentSkipped() { calls.markAssessmentSkipped++; throw new ConnectError("down", Code.Unavailable); },
        async markAssessmentCompleted() { return {}; },
        async batchGetLearners() { return { learners: [] }; },
        async getRole(_req, ctx) {
          // Calls Learning with whatever time the inbound call has left.
          await new Promise((resolve) => setTimeout(resolve, 30));
          await rpc("identity", "learning", learningV1.AssignmentService).isAssigned({ guideId: "g", learnerId: "l" });
          return { role: "student" };
        },
        async *snapshotLearners() {},
      },
    }),
    defineRpc({
      owner: "learning",
      service: learningV1.AssignmentService,
      callers: { isAssigned: ["identity", "profile"] },
      impl: {
        async isAssigned(_req, ctx) { calls.isAssigned++; behaviour.seenTimeout = ctx.timeoutMs(); return behaviour.isAssigned?.() ?? { assigned: true }; },
      },
    }),
  ];
}

beforeEach(() => {
  calls = { getSession: 0, markAssessmentSkipped: 0, isAssigned: 0 };
  behaviour = { getSession: () => ({}) };
  setBreakerOptions({ windowMs: 10_000, minCalls: 100, failureRatio: 1, consecutive: 3, openMs: 200 });
  useLocalRegistrations(registrations());
});

test("parses gRPC timeouts", () => {
  assert.equal(parseGrpcTimeout("250m"), 250);
  assert.equal(parseGrpcTimeout("2S"), 2000);
  assert.equal(parseGrpcTimeout("1M"), 60_000);
  assert.equal(parseGrpcTimeout("bogus"), null);
  assert.equal(parseGrpcTimeout(null), null);
});

test("a caller not on the method's list is refused", async () => {
  assert.equal(await codeOf(rpc("courses", "identity", identityV1.IdentityService).getSession({ sessionDigest: "a" })), "PermissionDenied");
  assert.equal(calls.getSession, 0);
  assert.equal(await codeOf(rpc("communication", "identity", identityV1.IdentityService).getSession({ sessionDigest: "a" })), "OK");
});

test("read-only calls are retried on UNAVAILABLE, a bounded number of times", async () => {
  let failures = 2;
  behaviour.getSession = () => { if (failures-- > 0) throw new ConnectError("blip", Code.Unavailable); return {}; };
  assert.equal(await codeOf(rpc("communication", "identity", identityV1.IdentityService).getSession({ sessionDigest: "a" })), "OK");
  assert.equal(calls.getSession, 3);

  calls.getSession = 0;
  behaviour.getSession = () => { throw new ConnectError("down", Code.Unavailable); };
  setBreakerOptions({ windowMs: 10_000, minCalls: 100, failureRatio: 1, consecutive: 50, openMs: 200 });
  useLocalRegistrations(registrations());
  assert.equal(await codeOf(rpc("communication", "identity", identityV1.IdentityService).getSession({ sessionDigest: "a" })), "Unavailable");
  assert.equal(calls.getSession, 3, "at most three attempts");
});

test("business errors are not retried and do not trip the breaker", async () => {
  behaviour.getSession = () => { throw new ConnectError("no", Code.NotFound); };
  for (let i = 0; i < 5; i++) assert.equal(await codeOf(rpc("communication", "identity", identityV1.IdentityService).getSession({ sessionDigest: "a" })), "NotFound");
  assert.equal(calls.getSession, 5);
  assert.equal(breakerFor("identity", "GetSession").state, "closed");
});

test("the breaker opens after repeated failures and fails fast", async () => {
  behaviour.getSession = () => { throw new ConnectError("down", Code.Internal); };
  for (let i = 0; i < 3; i++) await codeOf(rpc("communication", "identity", identityV1.IdentityService).getSession({ sessionDigest: "a" }));
  assert.equal(breakerFor("identity", "GetSession").state, "open");
  const before = calls.getSession;
  const started = Date.now();
  assert.equal(await codeOf(rpc("communication", "identity", identityV1.IdentityService).getSession({ sessionDigest: "a" })), "Unavailable");
  assert.equal(calls.getSession, before, "no call reached the service");
  assert.ok(Date.now() - started < 20);
  await new Promise((resolve) => setTimeout(resolve, 220));
  behaviour.getSession = () => ({});
  assert.equal(await codeOf(rpc("communication", "identity", identityV1.IdentityService).getSession({ sessionDigest: "a" })), "OK");
  assert.equal(breakerFor("identity", "GetSession").state, "closed");
});

test("a deadline stops a slow call", async () => {
  process.env.RPC_DEADLINE_MS__LEARNING__ISASSIGNED = "40";
  behaviour.isAssigned = () => new Promise((resolve) => setTimeout(() => resolve({ assigned: true }), 200));
  try {
    const started = Date.now();
    assert.equal(await codeOf(rpc("profile", "learning", learningV1.AssignmentService).isAssigned({ guideId: "g", learnerId: "l" })), "DeadlineExceeded");
    assert.ok(Date.now() - started < 150, "gave up at the deadline");
  } finally {
    delete process.env.RPC_DEADLINE_MS__LEARNING__ISASSIGNED;
  }
});

test("a call made while handling a call gets only the time that is left", async () => {
  process.env.RPC_DEADLINE_MS__IDENTITY__GETROLE = "300";
  try {
    assert.equal(await codeOf(rpc("learning", "identity", identityV1.IdentityService).getRole({ learnerId: "l" })), "OK");
    assert.ok(behaviour.seenTimeout !== undefined && behaviour.seenTimeout <= 270, `nested deadline ${behaviour.seenTimeout}`);
  } finally {
    delete process.env.RPC_DEADLINE_MS__IDENTITY__GETROLE;
  }
});
