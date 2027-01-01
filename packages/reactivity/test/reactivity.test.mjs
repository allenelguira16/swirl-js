import test from "node:test";
import assert from "node:assert/strict";

import {
  $computed, $effect, $state, $store, batch, createOwner, disposeOwner,
  bindOwner, flushSync, getOwner, isPending, onDestroy, resolve, runWithOwner
} from "@swirl-js/reactivity";

const tick = () => new Promise((resolveTick) => queueMicrotask(resolveTick));

test("state and computed values track dependencies", () => {
  const count = $state(2);
  const doubled = $computed(() => count.value * 2);
  assert.equal(doubled.value, 4);
  count.value = 3;
  assert.equal(doubled.value, 6);
});

test("effects rerun once for a batch of writes", async () => {
  const left = $state(1);
  const right = $state(2);
  const seen = [];
  $effect(() => seen.push(left.value + right.value));

  batch(() => {
    left.value = 4;
    right.value = 5;
    left.value = 6;
  });

  await tick();
  assert.deepEqual(seen, [3, 11]);
});

test("computed values suppress downstream effects when results are equal", async () => {
  const count = $state(1);
  const parity = $computed(() => count.value % 2);
  const seen = [];
  $effect(() => seen.push(parity.value));
  count.value = 3;
  await tick();
  assert.deepEqual(seen, [1]);
});

test("dynamic dependencies detach when a branch changes", async () => {
  const chooseLeft = $state(true);
  const left = $state("left");
  const right = $state("right");
  const selected = $computed(() => chooseLeft.value ? left.value : right.value);
  const seen = [];
  $effect(() => seen.push(selected.value));

  chooseLeft.value = false;
  await tick();
  left.value = "ignored";
  await tick();
  right.value = "updated";
  await tick();

  assert.deepEqual(seen, ["left", "right", "updated"]);
});

test("stores track nested properties independently", async () => {
  const person = $store({ name: "Ada", profile: { active: false } });
  const seen = [];
  $effect(() => seen.push(person.name));
  person.profile.active = true;
  await tick();
  person.name = "Grace";
  await tick();
  assert.deepEqual(seen, ["Ada", "Grace"]);
});

test("array stores observe index and length changes", async () => {
  const values = $store([1, 2]);
  const seen = [];
  $effect(() => seen.push(String(values.length) + ":" + String(values[0])));
  values.push(3);
  await tick();
  values[0] = 8;
  await tick();
  assert.deepEqual(seen, ["2:1", "3:1", "3:8"]);
});

test("Map stores track keyed reads and size", async () => {
  const values = $store(new Map([["a", 1]]));
  const keyed = [];
  const sizes = [];
  $effect(() => keyed.push(values.get("a")));
  $effect(() => sizes.push(values.size));
  values.set("a", 2);
  values.set("b", 3);
  await tick();
  assert.deepEqual(keyed, [1, 2]);
  assert.deepEqual(sizes, [1, 2]);
});

test("async state exposes pending and resolve", async () => {
  let finish;
  const pendingValue = new Promise((resolvePromise) => { finish = resolvePromise; });
  const value = $state(pendingValue);
  assert.equal(isPending(value), true);
  finish("ready");
  assert.equal(await resolve(value), "ready");
  assert.equal(value.value, "ready");
  assert.equal(isPending(value), false);
});

test("owner disposal runs nested cleanup exactly once", () => {
  const parent = createOwner(null);
  const child = createOwner(parent);
  let cleanups = 0;

  runWithOwner(child, () => {
    onDestroy(() => { cleanups += 1; });
    assert.equal(getOwner(), child);
  });

  disposeOwner(parent);
  disposeOwner(parent);
  assert.equal(cleanups, 1);
  assert.equal(parent.disposed, true);
  assert.equal(child.disposed, true);
});

test("effect cleanup runs before rerun and on disposal", async () => {
  const owner = createOwner(null);
  const count = $state(0);
  const log = [];

  runWithOwner(owner, () => {
    $effect(() => {
      log.push("run:" + count.value);
      return () => log.push("cleanup:" + count.value);
    });
  });

  count.value = 1;
  await tick();
  disposeOwner(owner);

  assert.deepEqual(log, ["run:0", "cleanup:1", "run:1", "cleanup:1"]);
});

test("flushSync applies queued effects immediately", () => {
  const count = $state(0);
  const seen = [];
  $effect(() => seen.push(count.value));
  count.value = 1;
  flushSync();
  assert.deepEqual(seen, [0, 1]);
});


test("async computed values expose pending state and resolve", async () => {
  const source = $state(4);
  const doubled = $computed(async () => source.value * 2);

  assert.equal(isPending(doubled), true);
  assert.equal(await resolve(doubled), 8);
  assert.equal(doubled.value, 8);
  assert.equal(isPending(doubled), false);
});

test("effects create owned children inside their captured owner", async () => {
  const root = createOwner(null);
  const source = $state(0);
  const seen = [];

  runWithOwner(root, () => {
    $effect(() => {
      source.value;
      const child = createOwner();
      onDestroy(() => seen.push(child.disposed));
    });
  });

  source.value = 1;
  await tick();
  disposeOwner(root);
  assert.deepEqual(seen, [true, true]);
});

test("captureOwner and bindOwner preserve the current owner", () => {
  const owner = createOwner(null);
  let captured;
  let callbackOwner;

  runWithOwner(owner, () => {
    captured = getOwner();
    const bound = bindOwner(() => { callbackOwner = getOwner(); });
    bound();
  });

  assert.equal(captured, owner);
  assert.equal(callbackOwner, owner);
});


test("computed equality option can suppress or force downstream updates", async () => {
  const source = $state(1);
  const alwaysEqual = $computed(() => source.value, { equals: () => true });
  const neverEqual = $computed(() => source.value % 2, { equals: false });
  const equalSeen = [];
  const forcedSeen = [];

  $effect(() => equalSeen.push(alwaysEqual.value));
  $effect(() => forcedSeen.push(neverEqual.value));

  source.value = 3;
  await tick();

  assert.deepEqual(equalSeen, [1]);
  assert.deepEqual(forcedSeen, [1, 1]);
});


test("object stores unwrap writable refs and write through to their source", () => {
  const count = $state(1);
  const store = $store({ count });

  assert.equal(store.count, 1);
  store.count = 2;
  assert.equal(count.value, 2);
  assert.equal(store.count, 2);

  const readOnly = $computed(() => count.value * 2);
  const readOnlyStore = $store({ value: readOnly });
  assert.equal(readOnlyStore.value, 4);
  readOnlyStore.value = 99;
  assert.equal(readOnlyStore.value, 4);

  const list = $store([count]);
  assert.equal(list[0], count);

  const map = $store(new Map([["count", count]]));
  assert.equal(map.get("count"), count);
  assert.equal([...map.values()][0], count);
});


test("$state function getters are abortable reactive resources", async () => {
  const source = $state(2);
  const signals = [];
  const resource = $state((signal) => {
    signals.push(signal);
    return Promise.resolve(source.value * 3);
  });

  assert.equal(isPending(resource), true);
  assert.equal(await resolve(resource), 6);
  assert.equal(resource.value, 6);

  source.value = 4;
  assert.equal(isPending(resource), true);
  assert.equal(signals[0].aborted, true);
  assert.equal(await resolve(resource), 12);
  assert.equal(resource.value, 12);
  assert.equal(signals[1].aborted, false);
});

test("$computed accepts AbortSignal and generator getters", async () => {
  const computed = $computed(function* (signal) {
    assert.equal(signal.aborted, false);
    const first = yield Promise.resolve("Swirl");
    return first + " JS";
  });

  assert.equal(await resolve(computed), "Swirl JS");
  assert.equal(computed.value, "Swirl JS");
});

test("writing to a resource state cancels stale async work", async () => {
  let finish;
  const resource = $state((signal) => new Promise((resolvePromise) => {
    finish = resolvePromise;
    signal.addEventListener("abort", () => resolvePromise("stale"), { once: true });
  }));

  assert.equal(isPending(resource), true);
  resource.value = "manual";
  assert.equal(resource.value, "manual");
  assert.equal(isPending(resource), false);
  finish("late");
  await tick();
  assert.equal(resource.value, "manual");
});

test("$store accepts async object resource getters", async () => {
  const store = $store((signal) => Promise.resolve({ count: signal.aborted ? 0 : 3 }));
  assert.equal(isPending(store), true);
  assert.deepEqual(await resolve(store), { count: 3 });
  assert.equal(store.count, 3);
  store.count = 4;
  assert.equal(store.count, 4);
});


test("pending reads resume when a promise resolves to undefined", async () => {
  const state = $state(Promise.resolve(undefined));
  const computed = $computed(() => state.value);

  assert.equal(isPending(computed), true);
  assert.equal(await resolve(computed), undefined);
  assert.equal(computed.value, undefined);
  assert.equal(isPending(computed), false);
});


test("createOwner accepts Vynn identity options", () => {
  const parent = createOwner(null);
  const child = createOwner(parent, { identity: false });
  assert.equal(child.parent, parent);
  assert.equal(child.identity, false);
  disposeOwner(parent);
});
