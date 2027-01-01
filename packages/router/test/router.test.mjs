import test from "node:test";
import assert from "node:assert/strict";

import {
  createMemoryHistory,
  compileRoutes,
  createRouter,
  findRouteBranch,
  matchPath,
  navigate,
  normalizePath,
  parseLocation
} from "../src/index.js";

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
