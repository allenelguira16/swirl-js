import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderToDOM } from "@swirl-js/client";
import { jsx } from "swirl-js/jsx-runtime";

import {
  createMemoryHistory,
  compileRoutes,
  createRouter,
  findRouteBranch,
  Link,
  Router,
  matchPath,
  navigate,
  normalizePath,
  parseLocation
} from "../dist/index.js";

test("normalizes pathnames and matches decoded params and wildcards", () => {
  assert.equal(normalizePath("//users///"), "/users");
  assert.deepEqual({ ...matchPath("/users/:id", "/users/a%20b") }, { id: "a b" });
  assert.deepEqual({ ...matchPath("/files/*", "/files/a/b") }, { "*": "a/b" });
  assert.equal(matchPath("/files/*", "/files"), null);
  assert.deepEqual({ ...matchPath("/files/*?", "/files") }, { "*": "" });
});

test("route matching prefers static paths over dynamic parameters", () => {
  const routes = [
    { path: "/users/:id", component() {} },
    { path: "/users/new", component() {} }
  ];
  const compiled = findRouteBranch(compileRoutes(routes), "/users/new");
  assert.equal(compiled.route.path, "/users/new");
});

test("memory history supports relative navigation, replacement, and back", () => {
  const history = createMemoryHistory({ initialEntries: ["/users"] });
  const seen = [];
  const stop = history.listen((location) => seen.push(location));
  history.push("42?tab=info");
  assert.equal(history.location, "/42?tab=info");
  history.replace("/users/42");
  assert.equal(history.location, "/users/42");
  history.back();
  assert.equal(history.location, "/users");
  assert.deepEqual(seen, ["/42?tab=info", "/users/42", "/users"]);
  stop();
  history.dispose();
});

test("router instances keep navigation state isolated and run route guards", async () => {
  const history = createMemoryHistory({ initialEntries: ["/users/1"] });
  const calls = [];
  const router = createRouter({
    history,
    routes: [
      { path: "/users/:id", component() {}, beforeLoad({ params }) { calls.push(params.id); } }
    ]
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(router.state.params.id, "1");
  router.navigate("/users/2");
  assert.equal(router.state.navigation.status, "pending");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(router.state.params.id, "2");
  assert.deepEqual(calls, ["1", "2"]);
  router.dispose();
  history.dispose();
});

test("parses location without sharing mutable request state", () => {
  assert.deepEqual(parseLocation("/a?x=1#part"), {
    pathname: "/a",
    search: "?x=1",
    hash: "#part"
  });
});


test("router location stays stable and can navigate outside route components", async () => {
  const history = createMemoryHistory({ initialEntries: ["/users/1"] });
  const router = createRouter({
    history,
    routes: [{ path: "/users/:id", component() {} }]
  });
  await new Promise((resolve) => setImmediate(resolve));
  const location = router.state.location;

  navigate("/users/3", location);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(router.state.location, location);
  assert.equal(location.pathname, "/users/3");
  assert.equal(router.state.params.id, "3");
  router.dispose();
  history.dispose();
});


test("Link intercepts same-origin navigation and renders the next nested route", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;
  globalThis.Element = dom.window.Element;
  globalThis.HTMLElement = dom.window.HTMLElement;

  const history = createMemoryHistory({ initialEntries: ["/"] });
  const router = createRouter({
    history,
    routes: [
      {
        path: "/",
        component: () => jsx("main", {
          children: jsx(Link, { href: "/about", activeClass: "active", children: "About" })
        })
      },
      { path: "/about", component: () => jsx("h1", { children: "About page" }) }
    ]
  });
  const container = document.createElement("div");
  const unmount = renderToDOM(() => jsx(Router, { router }), container);

  try {
    const link = container.querySelector("a");
    assert.ok(link);
    assert.equal(link.getAttribute("href"), "/about");
    assert.equal(link.textContent, "About");

    link.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(history.location, "/about");
    assert.equal(router.state.location.pathname, "/about");
    assert.equal(container.querySelector("h1")?.textContent, "About page");
  } finally {
    unmount();
    router.dispose();
    history.dispose();
    dom.window.close();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});
