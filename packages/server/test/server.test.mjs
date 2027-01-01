import test from "node:test";
import assert from "node:assert/strict";

import { renderToString } from "@swirl-js/server";
import { JSDOM } from "jsdom";
import { jsx } from "../../../dist/src/jsx-runtime.js";
import { dynamic, template } from "@swirl-js/render";
import { $state, onMount } from "@swirl-js/reactivity";

test("renders intrinsic elements with escaped text and attributes", async () => {
  const html = await renderToString(() => jsx("main", {
    className: "shell",
    title: 'A "quoted" title',
    children: ["Hello & ", jsx("strong", { children: "Swirl" })]
  }));
  assert.equal(html, '<main class="shell" title="A &quot;quoted&quot; title">Hello &amp; <strong>Swirl</strong></main>');
});

test("serializes dynamic child expressions", async () => {
  const count = $state(7);
  const html = await renderToString(() => jsx("p", {
    children: [dynamic(() => count.value)]
  }));
  assert.equal(html, "<p><!--swirl:s-->7<!--swirl:e--></p>");
});

test("awaits pending resource reads and retries dynamic output", async () => {
  let finish;
  const value = $state(new Promise((resolvePromise) => { finish = resolvePromise; }));
  const result = renderToString(() => jsx("p", {
    children: [dynamic(() => value.value)]
  }));
  finish("resolved");
  assert.equal(await result, "<p><!--swirl:s-->resolved<!--swirl:e--></p>");
});

test("omits event listeners and serializes boolean attributes", async () => {
  const html = await renderToString(() => jsx("button", {
    disabled: true,
    onClick: () => {},
    children: "Save"
  }));
  assert.equal(html, '<button disabled="">Save</button>');
});

test("server owners do not execute onMount callbacks", async () => {
  let mounted = false;
  const html = await renderToString(() => {
    onMount(() => { mounted = true; });
    return jsx("p", { children: "SSR" });
  });
  assert.equal(html, "<p>SSR</p>");
  assert.equal(mounted, false);
});


test("serializes cached static template factories without a DOM", async () => {
  const createTemplate = template(" <strong>static</strong> ");
  const html = await renderToString(() => createTemplate());
  assert.equal(html, " <strong>static</strong> ");
});

test("serializes SVG attributes with their HTML spelling", async () => {
  const html = await renderToString(() => jsx("svg", {
    strokeWidth: 2,
    children: jsx("path", { d: "M0 0" })
  }, "svg"));
  assert.equal(html, '<svg stroke-width="2"><path d="M0 0"></path></svg>');
});

test("wraps dynamic output with hydration markers", async () => {
  const value = $state("initial");
  const html = await renderToString(() => jsx("p", {
    children: [dynamic(() => value.value)]
  }));
  assert.equal(html, "<p><!--swirl:s-->initial<!--swirl:e--></p>");
});

test("server rendering remains in VNode mode when a document exists", async () => {
  const previous = globalThis.document;
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  globalThis.document = dom.window.document;
  try {
    const createTemplate = template("<strong>static</strong>");
    const html = await renderToString(() => jsx("main", {
      children: [createTemplate(), dynamic(() => "dynamic")]
    }));
    assert.equal(html, "<main><strong>static</strong><!--swirl:s-->dynamic<!--swirl:e--></main>");
  } finally {
    dom.window.close();
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});
