import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

import { $state, onDestroy } from "@swirl-js/reactivity";
import { hydrateToDOM, renderToDOM } from "@swirl-js/client";
import { Await, Catch, createContext, lazy } from "../../../dist/src/index.js";
import { dynamic, jsx, template } from "../../../dist/src/jsx-runtime.js";

function setupDOM() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  globalThis.document = dom.window.document;
  return dom;
}

test("direct JSX rendering updates only its dynamic child and disposes events", () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  const count = $state(0);
  const app = () => {
    const props = {
      onClick: () => { count.value += 1; }
    };
    Object.defineProperty(props, "children", {
      enumerable: true,
      get() {
        return ["Count: ", dynamic(() => count.value)];
      }
    });
    return jsx("button", props);
  };

  const unmount = renderToDOM(app, container);
  const button = container.querySelector("button");
  assert.ok(button);
  assert.equal(button.textContent, "Count: 0");

  button.dispatchEvent(new dom.window.MouseEvent("click"));
  assert.equal(button.textContent, "Count: 1");

  unmount();
  assert.equal(container.childNodes.length, 0);

  button.dispatchEvent(new dom.window.MouseEvent("click"));
  assert.equal(count.value, 1);
  dom.window.close();
});

test("dynamic regions dispose child owners when a branch is removed", () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  const visible = $state(true);
  let destroyed = 0;

  const app = () => jsx("main", {
    children: [dynamic(() => {
      if (!visible.value) return null;
      onDestroy(() => { destroyed += 1; });
      return jsx("span", { children: "Visible" });
    })]
  });

  const unmount = renderToDOM(app, container);
  assert.equal(container.textContent, "Visible");

  visible.value = false;
  assert.equal(container.textContent, "");
  assert.equal(destroyed, 1);

  unmount();
  assert.equal(destroyed, 1);
  dom.window.close();
});

test("Await renders its fallback for a pending state and resumes after resolution", async () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  let finish;
  const pending = new Promise((resolvePromise) => { finish = resolvePromise; });
  const value = $state(pending);

  const app = () => {
    const props = { fallback: "Loading..." };
    Object.defineProperty(props, "children", {
      enumerable: true,
      get() {
        return jsx("p", {
          children: [dynamic(() => value.value)]
        });
      }
    });
    return jsx(Await, props);
  };

  const unmount = renderToDOM(app, container);
  await Promise.resolve();
  assert.equal(container.textContent, "Loading...");

  finish("Ready");
  await pending;
  await new Promise((resolvePromise) => setImmediate(resolvePromise));
  assert.equal(container.textContent, "Ready");

  unmount();
  dom.window.close();
});


test("context provider remains active for deferred child expressions", () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  const [Provider, useContext] = createContext();

  function Child() {
    return jsx("p", { children: [dynamic(() => useContext())] });
  }

  const app = () => {
    const props = { value: "provider value" };
    Object.defineProperty(props, "children", {
      enumerable: true,
      get() {
        return [jsx(Child, {})];
      }
    });
    return jsx(Provider, props);
  };

  const unmount = renderToDOM(app, container);
  assert.equal(container.textContent, "provider value");
  unmount();
  dom.window.close();
});

test("Catch handles errors thrown by descendant dynamic regions", async () => {
  const dom = setupDOM();
  const container = document.createElement("div");

  function BrokenChild() {
    return dynamic(() => {
      throw new Error("render failed");
    });
  }

  const app = () => {
    const props = {
      fallback: (error) => jsx("strong", { children: error.message })
    };
    Object.defineProperty(props, "children", {
      enumerable: true,
      get() {
        return [jsx(BrokenChild, {})];
      }
    });
    return jsx(Catch, props);
  };

  const unmount = renderToDOM(app, container);
  await Promise.resolve();
  assert.equal(container.textContent, "render failed");
  unmount();
  dom.window.close();
});


test("lazy component instances all update from the shared loader", async () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  let resolveModule;
  const LazyLabel = lazy(() => new Promise((resolvePromise) => {
    resolveModule = resolvePromise;
  }));

  const app = () => jsx("main", {
    children: [
      jsx(LazyLabel, { label: "first" }),
      jsx(LazyLabel, { label: "second" })
    ]
  });

  const unmount = renderToDOM(app, container);
  assert.equal(container.textContent, "");

  await Promise.resolve();
  resolveModule({
    default: ({ label }) => jsx("span", { children: label })
  });
  await new Promise((resolvePromise) => setImmediate(resolvePromise));

  assert.equal(container.textContent, "firstsecond");
  unmount();
  dom.window.close();
});


test("Await keeps resolved content during later pending reads by default", async () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  const resourcePending = $state(false);
  const value = $state("Ready");
  let resolveResource;
  const resourcePromise = new Promise((resolvePromise) => {
    resolveResource = resolvePromise;
  });

  const app = () => {
    const props = { fallback: "Loading..." };
    Object.defineProperty(props, "children", {
      enumerable: true,
      get() {
        return jsx("p", {
          children: [dynamic(() => {
            if (resourcePending.value) throw { promise: resourcePromise };
            return value.value;
          })]
        });
      }
    });
    return jsx(Await, props);
  };

  const unmount = renderToDOM(app, container);
  await new Promise((resolvePromise) => setImmediate(resolvePromise));
  assert.equal(container.textContent, "Ready");

  resourcePending.value = true;
  assert.equal(container.textContent, "Ready");

  value.value = "Updated";
  resourcePending.value = false;
  resolveResource("Updated");
  await new Promise((resolvePromise) => setImmediate(resolvePromise));
  assert.equal(container.textContent, "Updated");

  unmount();
  dom.window.close();
});

test("Await re-shows its fallback for later pending reads with suspense enabled", async () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  const resourcePending = $state(false);
  const value = $state("Ready");
  let resolveResource;
  const resourcePromise = new Promise((resolvePromise) => {
    resolveResource = resolvePromise;
  });

  const app = () => {
    const props = { fallback: "Loading...", suspense: true };
    Object.defineProperty(props, "children", {
      enumerable: true,
      get() {
        return jsx("p", {
          children: [dynamic(() => {
            if (resourcePending.value) throw { promise: resourcePromise };
            return value.value;
          })]
        });
      }
    });
    return jsx(Await, props);
  };

  const unmount = renderToDOM(app, container);
  await new Promise((resolvePromise) => setImmediate(resolvePromise));
  assert.equal(container.textContent, "Ready");

  resourcePending.value = true;
  await new Promise((resolvePromise) => setImmediate(resolvePromise));
  assert.equal(container.textContent, "Loading...");

  value.value = "Updated";
  resourcePending.value = false;
  resolveResource("Updated");
  await new Promise((resolvePromise) => setImmediate(resolvePromise));
  assert.equal(container.textContent, "Updated");

  unmount();
  dom.window.close();
});


test("template factories return independent fragments and preserve edge whitespace", () => {
  const dom = setupDOM();
  const createFragment = template(" first <strong>two</strong> ");

  const first = createFragment(document);
  assert.equal(first.textContent, " first two ");
  first.firstChild.remove();

  const second = createFragment(document);
  assert.equal(second.textContent, " first two ");
  assert.equal(second.querySelector("strong").textContent, "two");

  dom.window.close();
});


test("lazy supports named component exports", async () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  const LazyLabel = lazy(
    () => Promise.resolve({
      Label: ({ value }) => jsx("strong", { children: value })
    }),
    "Label",
    "labels-module"
  );

  const unmount = renderToDOM(() => jsx(LazyLabel, { value: "Named export" }), container);
  await new Promise((resolvePromise) => setImmediate(resolvePromise));

  assert.equal(container.textContent, "Named export");
  unmount();
  dom.window.close();
});


test("lazy exposes an internal preload capability", async () => {
  const dom = setupDOM();
  const Lazy = lazy(() => Promise.resolve({
    default: ({ label }) => jsx("span", { children: label })
  }));

  const preloaded = await Lazy.preload();
  assert.equal(typeof preloaded, "function");
  assert.equal(preloaded({ label: "Warm" }).textContent, "Warm");
  dom.window.close();
});

test("hydrates existing DOM, updates dynamic text, and preserves node identity", () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  container.innerHTML = "<p>Count: <!--swirl:s-->1<!--swirl:e--></p>";
  const existing = container.querySelector("p");
  const count = $state(1);

  const app = () => {
    const props = {};
    Object.defineProperty(props, "children", {
      enumerable: true,
      get() { return ["Count: ", dynamic(() => count.value)]; }
    });
    return jsx("p", props);
  };

  const unmount = hydrateToDOM(app, container);
  assert.equal(container.querySelector("p"), existing);
  assert.equal(existing.textContent, "Count: 1");
  count.value = 2;
  assert.equal(container.querySelector("p"), existing);
  assert.equal(existing.textContent, "Count: 2");
  unmount();
  assert.equal(container.childNodes.length, 0);
  dom.window.close();
});

test("hydration attaches dynamic attributes and event handlers", () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  container.innerHTML = '<button title="first">Click</button>';
  const button = container.querySelector("button");
  const label = $state("first");
  const clicks = $state(0);

  const app = () => {
    const props = { onClick: () => { clicks.value += 1; }, children: "Click" };
    Object.defineProperty(props, "title", {
      enumerable: true,
      get() { return label.value; }
    });
    return jsx("button", props);
  };

  const unmount = hydrateToDOM(app, container);
  label.value = "second";
  assert.equal(button.getAttribute("title"), "second");
  button.dispatchEvent(new dom.window.Event("click"));
  assert.equal(clicks.value, 1);
  unmount();
  dom.window.close();
});

test("hydration reports structural mismatches without replacing existing nodes", () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  container.innerHTML = "<span>wrong</span>";
  const existing = container.firstChild;
  assert.throws(() => hydrateToDOM(() => jsx("p", { children: "right" }), container), /hydration mismatch/);
  assert.equal(container.firstChild, existing);
  dom.window.close();
});

test("hydrates static template factories without replacing the claimed nodes", () => {
  const dom = setupDOM();
  const container = document.createElement("div");
  container.innerHTML = "<h1>Static</h1><p>Markup</p>";
  const original = container.querySelector("h1");
  const createTemplate = template("<h1>Static</h1><p>Markup</p>");
  const unmount = hydrateToDOM(() => createTemplate(), container);
  assert.equal(container.querySelector("h1"), original);
  unmount();
  assert.equal(container.childNodes.length, 0);
  dom.window.close();
});
