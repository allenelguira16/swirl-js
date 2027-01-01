import test from "node:test";
import assert from "node:assert/strict";

import { compile } from "@swirl-js/compiler";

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
    "const icon = <svg><path d={pathData} /></svg>;",
    "icon.tsx"
  );

  assert.match(result.code, /jsx\(\"svg\"/);
  assert.match(result.code, /jsx\(\"path\".*\"svg\"\)/);
});

test("compiles fragments", () => {
  const result = compile("const view = <><span>{label}</span><span>B</span></>;", "view.tsx");
  assert.match(result.code, /Fragment as _Fragment/);
  assert.match(result.code, /_jsx\(_Fragment/);
});

test("preserves directive prologues", () => {
  const result = compile("\"use client\";\nconst view = <main />;", "view.tsx");
  assert.ok(result.code.indexOf("\"use client\"") < result.code.indexOf("from \"swirl-js/jsx-runtime\""));
});


test("hoists fully static JSX into reusable template factories", () => {
  const result = compile(
    'const view = <main className="shell"><h1>Hello & welcome</h1><button disabled>Go</button></main>;',
    "static.tsx"
  );

  assert.equal(result.ir.templates, 1);
  assert.match(result.code, /template as _template/);
  assert.match(result.code, /const _template0 = _template\(/);
  assert.ok(result.code.includes("_template0()"));
  assert.ok(result.code.includes('class=\\"shell'));
  assert.ok(result.code.includes("Hello &amp; welcome"));
});

test("keeps dynamic descendants out of static templates", () => {
  const result = compile(
    "const view = <main><h1>Count: {count.value}</h1></main>;",
    "dynamic.tsx"
  );

  assert.equal(result.ir.templates, 0);
  assert.match(result.code, /_dynamic\(\(\) => \(count\.value\)\)/);
});

test("static SVG trees serialize and foreignObject descendants use HTML", () => {
  const result = compile(
    'const icon = <svg viewBox="0 0 10 10"><foreignObject><div className="label">Text</div></foreignObject><path strokeWidth="2" d="M0 0" /></svg>;',
    "icon.tsx"
  );

  assert.equal(result.ir.templates, 1);
  assert.ok(result.code.includes("<svg viewBox="));
  assert.ok(result.code.includes('<foreignObject><div class=\\"label\\">Text</div></foreignObject>'));
  assert.ok(result.code.includes('stroke-width=\\"2'));
});
