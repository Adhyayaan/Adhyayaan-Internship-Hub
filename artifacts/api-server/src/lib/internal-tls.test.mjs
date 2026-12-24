import assert from "node:assert/strict";
import test from "node:test";
import { internalTlsEnabled, isLoopbackAddress, tlsCheckMs } from "./internal-tls.ts";

test("only loopback addresses may serve internal traffic without mutual TLS", () => {
  for (const host of ["127.0.0.1", "127.8.0.2", "::1", "localhost"]) assert.equal(isLoopbackAddress(host), true, host);
  for (const host of ["0.0.0.0", "10.0.0.5", "::", "192.168.1.4", "127.0.0.1.example.com", "app.adhyayaan.internal"]) assert.equal(isLoopbackAddress(host), false, host);
});

test("INTERNAL_TLS is on or off, nothing else", () => {
  assert.equal(internalTlsEnabled({}), false);
  assert.equal(internalTlsEnabled({ INTERNAL_TLS: " ON " }), true);
  assert.throws(() => internalTlsEnabled({ INTERNAL_TLS: "yes" }), /must be "on" or "off"/);
});

test("the certificate check interval defaults to a minute and refuses nonsense", () => {
  assert.equal(tlsCheckMs({}), 60_000);
  assert.equal(tlsCheckMs({ INTERNAL_TLS_CHECK_SECONDS: "5" }), 5_000);
  assert.throws(() => tlsCheckMs({ INTERNAL_TLS_CHECK_SECONDS: "0" }));
  assert.throws(() => tlsCheckMs({ INTERNAL_TLS_CHECK_SECONDS: "soon" }));
});
