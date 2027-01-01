import test from "node:test";
import assert from "node:assert/strict";

import { compile } from "../src/index.js";

test("leaves modules without JSX unchanged", () => {
  const source = "export const answer: number = 42;";
  const result = compile(source, "answer.ts");
  assert.equal(result.changed, false);
  assert.equal(result.code, source);
});

test("compiles static markup and lazy expression children", () => {
  const result = compile(
    "export function App() { const count = $state(0); return <button>Count: {count.value}</button>; }",
    "app.tsx"
  );

  assert.match(result.code, /jsx as _jsx/);
  assert.match(result.code, /_dynamic\(\(\) => \(count\.value\)\)/);
  assert.match(result.code, /get children\(\)/);
});

test("compiles component props as accessors and defers nested children", () => {
  const result = compile(
    "const view = <Panel value={state.value}><Child /></Panel>;",
    "view.tsx"
  );

  assert.match(result.code, /get value\(\) \{ return \(state\.value\); \}/);
  assert.match(result.code, /get children\(\)/);
});

test("compiles SVG elements with an SVG namespace marker", () => {
  const result = compile(
    "const icon = <svg><path d=\"M0 0\" /></svg>;",
    "icon.tsx"
  );

  assert.match(result.code, /jsx\(\"svg\"/);
  assert.match(result.code, /jsx\(\"path\".*\"svg\"\)/);
});

test("compiles fragments", () => {
  const result = compile("const view = <><span>A</span><span>B</span></>;", "view.tsx");
  assert.match(result.code, /Fragment as _Fragment/);
  assert.match(result.code, /_jsx\(_Fragment/);
});

test("preserves directive prologues", () => {
  const result = compile("\"use client\";\nconst view = <main />;", "view.tsx");
  assert.ok(result.code.indexOf("\"use client\"") < result.code.indexOf("from \"swirl-js/jsx-runtime\""));
});
