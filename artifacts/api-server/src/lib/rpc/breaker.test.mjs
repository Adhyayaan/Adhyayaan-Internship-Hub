import { test } from "node:test";
import assert from "node:assert/strict";
import { CircuitBreaker } from "./breaker.ts";

const options = { windowMs: 1000, minCalls: 4, failureRatio: 0.5, consecutive: 3, openMs: 500 };

test("opens after consecutive failures and fails fast while open", () => {
  const breaker = new CircuitBreaker(options);
  for (let i = 0; i < 3; i++) { assert.equal(breaker.allow(i), true); breaker.record(false, i); }
  assert.equal(breaker.state, "open");
  assert.equal(breaker.allow(100), false);
});

test("opens on the failure ratio once the window has enough calls", () => {
  const breaker = new CircuitBreaker(options);
  breaker.record(true, 0); breaker.record(false, 1); breaker.record(true, 2);
  assert.equal(breaker.state, "closed");
  breaker.record(false, 3);
  assert.equal(breaker.state, "open");
});

test("old outcomes fall out of the window", () => {
  const breaker = new CircuitBreaker(options);
  breaker.record(false, 0); breaker.record(false, 1); breaker.record(true, 2);
  breaker.record(true, 1500); breaker.record(false, 1501);
  assert.equal(breaker.state, "closed");
});

test("half-open lets exactly one probe through; its result decides", () => {
  const breaker = new CircuitBreaker(options);
  for (let i = 0; i < 3; i++) breaker.record(false, i);
  assert.equal(breaker.allow(600), true);
  assert.equal(breaker.state, "half-open");
  assert.equal(breaker.allow(601), false, "second caller waits for the probe");
  breaker.record(false, 602);
  assert.equal(breaker.state, "open");
  assert.equal(breaker.allow(700), false);
  assert.equal(breaker.allow(1200), true);
  breaker.record(true, 1201);
  assert.equal(breaker.state, "closed");
  assert.equal(breaker.allow(1202), true);
});
