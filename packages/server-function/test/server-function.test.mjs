import test from "node:test";
import assert from "node:assert/strict";
import { createServerFunction, invokeServerFunction } from "@swirl-js/server-function/client";
import { decodeServerFunctionValue, encodeServerFunctionValue, ServerFunctionError } from "@swirl-js/server-function/protocol";
import { createServerFunctionHandler, createServerFunctionRegistry } from "@swirl-js/server-function/server";

test("round-trips structured data without losing special values", () => {
  const input = { date: new Date("2026-12-31T23:59:59.000Z"), big: 9007199254740993n,
    absent: undefined, map: new Map([["x", new Set([1, 2])]]) };
  const output = decodeServerFunctionValue(encodeServerFunctionValue(input));
  assert.equal(output.date.toISOString(), input.date.toISOString());
  assert.equal(output.big, input.big);
  assert.equal(output.absent, undefined);
  assert.deepEqual([...output.map.get("x")], [1, 2]);
});

test("rejects cyclic values, functions, and accessors", () => {
  const cyclic = {}; cyclic.self = cyclic;
  assert.throws(() => encodeServerFunctionValue(cyclic), /circular/);
  assert.throws(() => encodeServerFunctionValue(() => {}), /functions/);
  const accessor = Object.defineProperty({}, "value", { enumerable: true, get() { return 1; } });
  assert.throws(() => encodeServerFunctionValue(accessor), /Accessor/);
});

test("client references invoke registered handlers through Fetch", async () => {
  const registry = createServerFunctionRegistry({
    "math.multiply": ({ a, b }, { request }) => ({ result: a * b, requestId: request.headers.get("x-request-id") })
  });
  const endpoint = createServerFunctionHandler(registry, { context: ({ id }) => ({ id }) });
  const fetch = (url, init) => endpoint(new Request(new URL(url, "http://swirl.test"), init));
  const multiply = createServerFunction("math.multiply", { fetch, headers: { "x-request-id": "r-1" } });
  assert.deepEqual(await multiply({ a: 6, b: 7 }), { result: 42, requestId: "r-1" });
  assert.equal(multiply.id, "math.multiply");
});

test("enforces POST, registered ids, origin allowlists, and request sizes", async () => {
  const registry = createServerFunctionRegistry({ echo: value => value });
  const endpoint = createServerFunctionHandler(registry, { allowedOrigins: ["https://app.test"], maxBodyBytes: 8 });
  const method = await endpoint(new Request("http://api.test/_swirl/functions/echo"));
  assert.equal(method.status, 405);
  const denied = await endpoint(new Request("http://api.test/_swirl/functions/echo", {
    method: "POST", headers: { origin: "https://evil.test" }, body: "{}"
  }));
  assert.equal(denied.status, 403);
  const large = await endpoint(new Request("http://api.test/_swirl/functions/echo", {
    method: "POST", body: JSON.stringify({ version: 1, input: "large" })
  }));
  assert.equal(large.status, 413);
});

test("returns typed server errors and does not leak unknown exceptions", async () => {
  const registry = createServerFunctionRegistry({
    missing: () => { throw new ServerFunctionError("Not found.", { status: 404, code: "NOT_FOUND" }); },
    secret: () => { throw new Error("internal secret"); }
  });
  const endpoint = createServerFunctionHandler(registry);
  const call = id => endpoint(new Request("http://api.test/_swirl/functions/" + id, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ version: 1, input: encodeServerFunctionValue(null) })
  }));
  const typed = await call("missing");
  assert.equal(typed.status, 404);
  const typedBody = JSON.parse(await typed.text());
  assert.equal(decodeServerFunctionValue(typedBody.error).code, "NOT_FOUND");
  const hidden = await call("secret");
  const hiddenBody = JSON.parse(await hidden.text());
  assert.notEqual(decodeServerFunctionValue(hiddenBody.error).message, "internal secret");
});

test("safely round-trips an own __proto__ key", () => {
  const value = {};
  Object.defineProperty(value, "__proto__", {
    value: "ordinary data", enumerable: true, writable: true, configurable: true
  });
  const decoded = decodeServerFunctionValue(encodeServerFunctionValue(value));
  assert.equal(Object.getPrototypeOf(decoded), Object.prototype);
  assert.equal(Object.hasOwn(decoded, "__proto__"), true);
  assert.equal(decoded.__proto__, "ordinary data");
});

test("rejects untagged compound JSON input", () => {
  assert.throws(() => decodeServerFunctionValue({ arbitrary: "object" }), /Invalid server-function value encoding/);
  assert.throws(() => decodeServerFunctionValue(["not-a-tag"]), /Invalid server-function value encoding/);
});
