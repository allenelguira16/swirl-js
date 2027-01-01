import test from "node:test";
import assert from "node:assert/strict";

import { swirl } from "../src/index.js";

test("Vite transforms JSX modules for SSR without switching to the browser renderer", () => {
  const plugin = swirl();
  let failed = false;
  const result = plugin.transform.call({
    error(message) {
      failed = true;
      throw new Error(message);
    }
  }, "export const App = () => <main>server</main>;", "/src/App.tsx", { ssr: true });

  assert.equal(failed, false);
  assert.ok(result);
  assert.match(result.code, /swirl-js\/jsx-runtime/);
  assert.match(result.code, /template as _template/);
  assert.match(result.code, /_template0\(\)/);
});

test("Vite skips non-JSX and dependency modules", () => {
  const plugin = swirl();
  assert.equal(plugin.transform.call({}, "export const value = 1;", "/src/value.ts", { ssr: true }), null);
  assert.equal(plugin.transform.call({}, "export const App = () => <div />;", "/node_modules/app/index.tsx", { ssr: true }), null);
});
