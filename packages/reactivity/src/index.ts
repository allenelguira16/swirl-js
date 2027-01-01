const STATE_META = new WeakMap<object, any>();
const COMPUTED_META = new WeakMap<object, any>();
const STORE_RESOURCE_REFS = new WeakMap<object, any>();
const PROXY_TO_RAW = new WeakMap<object, any>();
const RAW_TO_PROXY = new WeakMap<object, any>();
const targetSources = new WeakMap<object, Map<any, any>>();
const ITERATE = Symbol("swirl.iterate");

let activeObserver: any = null;
let activeOwner: any = null;
let batchDepth = 0;
let flushing = false;
let flushScheduled = false;

const queuedEffects = new Set<any>();

function createSource() {
  return { observers: new Set<any>() };
}

function getPropertySource(target, key) {
  let sources = targetSources.get(target);
  if (!sources) targetSources.set(target, (sources = new Map()));
  let source = sources.get(key);
  if (!source) sources.set(key, (source = createSource()));
  return source;
}

function track(source) {
  if (!activeObserver || !activeObserver.active) return;
  source.observers.add(activeObserver);
  activeObserver.sources.add(source);
}

function detachSources(observer) {
  for (const source of observer.sources) source.observers.delete(observer);
  observer.sources.clear();
}

function scheduleFlush() {
  if (flushScheduled || flushing || batchDepth > 0) return;
  flushScheduled = true;
  queueMicrotask(flushEffects);
}

function queueEffect(observer) {
  if (!observer.active) return;
  queuedEffects.add(observer);
  if (observer.sync) {
    if (batchDepth === 0) flushEffects();
  } else {
    scheduleFlush();
  }
}

function runWithObserver(computation, callback) {
  const previousObserver = activeObserver;
  const previousOwner = activeOwner;
  activeObserver = computation;
  activeOwner = computation.owner ?? null;
  try {
    return callback();
  } finally {
    activeObserver = previousObserver;
    activeOwner = previousOwner;
  }
}

function isGenerator(value) {
  return value !== null &&
    typeof value === "object" &&
    typeof value.next === "function" &&
    typeof value.return === "function";
}

function createAbortError() {
  const error = new Error("The resource operation was aborted.");
  error.name = "AbortError";
  return error;
}

function continueGenerator(computation, generator, first, signal) {
  return new Promise((resolvePromise, rejectPromise) => {
    let finished = false;

    const finish = (callback, value) => {
      if (finished) return;
      finished = true;
      signal.removeEventListener("abort", abort);
      callback(value);
    };

    const abort = () => {
      if (finished) return;
      try {
        const closing = runWithObserver(computation, () => generator.return(undefined));
        Promise.resolve(closing?.value).catch(() => {});
      } catch {
        // Cancellation must not replace the newer resource generation.
      }
      finish(rejectPromise, createAbortError());
    };

    const advance = (step) => {
      if (finished) return;
      if (signal.aborted) {
        abort();
        return;
      }
      if (step.done) {
        finish(resolvePromise, step.value);
        return;
      }

      Promise.resolve(step.value).then(
        (value) => {
          if (signal.aborted) return abort();
          try {
            advance(runWithObserver(computation, () => generator.next(value)));
          } catch (error) {
            finish(rejectPromise, error);
          }
        },
        (error) => {
          if (signal.aborted) return abort();
          try {
            advance(runWithObserver(computation, () => generator.throw(error)));
          } catch (cause) {
            finish(rejectPromise, cause);
          }
        }
      );
    };

    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    else advance(first);
  });
}

function computedValueChanged(computation, previous, next) {
  if (computation.equals === false) return true;
  if (typeof computation.equals === "function") {
    return !computation.equals(previous, next);
  }
  return !Object.is(previous, next);
}

function evaluateComputed(computed) {
  detachSources(computed);
  computed.controller?.abort();

  const controller = new AbortController();
  computed.controller = controller;
  const generation = ++computed.generation;
  const previousObserver = activeObserver;
  const previousOwner = activeOwner;
  computed.running = true;
  activeObserver = computed;
  activeOwner = computed.owner ?? null;

  try {
    let next = computed.compute(controller.signal);
    if (isGenerator(next)) {
      const first = next.next();
      next = first.done
        ? first.value
        : continueGenerator(computed, next, first, controller.signal);
    }

    computed.error = undefined;
    if (thenable(next)) {
      computed.pending = true;
      const promise = Promise.resolve(next);
      computed.promise = promise.then(
        (value) => {
          if (!computed.active || computed.generation !== generation || controller.signal.aborted) return value;
          computed.value = value;
          computed.error = undefined;
          computed.pending = false;
          computed.promise = undefined;
          // A suspended render must retry even when the resolved value compares equal.
          notify(computed.source);
          notify(computed.pendingSource);
          return value;
        },
        (error) => {
          if (!computed.active || computed.generation !== generation || controller.signal.aborted) return undefined;
          computed.error = error;
          computed.pending = false;
          computed.promise = undefined;
          notify(computed.source);
          notify(computed.pendingSource);
          throw error;
        }
      );
      computed.promise.catch(() => {});
    } else {
      computed.value = next;
      computed.error = undefined;
      computed.pending = false;
      computed.promise = undefined;
    }
  } catch (error) {
    if (error instanceof PendingReadError) {
      computed.error = undefined;
      computed.pending = true;
      computed.promise = error.promise;
    } else {
      computed.error = error;
      computed.pending = false;
      computed.promise = undefined;
    }
  } finally {
    activeObserver = previousObserver;
    activeOwner = previousOwner;
    computed.running = false;
    computed.dirty = false;
    computed.initialized = true;
  }
}

function notify(source) {
  for (const observer of [...source.observers]) {
    if (!observer.active) continue;

    if (observer.kind === "computed" || observer.kind === "resource") {
      if (observer.dirty || observer.running) continue;
      const previousValue = observer.value;
      const previousError = observer.error;
      const previousPromise = observer.promise;
      const wasPending = observer.pending;
      observer.dirty = true;
      evaluateComputed(observer);

      const valueChanged = computedValueChanged(observer, previousValue, observer.value);
      if (
        wasPending !== observer.pending ||
        previousPromise !== observer.promise ||
        valueChanged ||
        previousError !== observer.error
      ) {
        notify(observer.source);
      }
      if (wasPending !== observer.pending) notify(observer.pendingSource);
    } else {
      queueEffect(observer);
    }
  }
}

function runWithDisposedOwner(owner, callback) {
  const previousOwner = activeOwner;
  const previousObserver = activeObserver;
  activeOwner = owner ?? null;
  activeObserver = null;
  try {
    return callback();
  } finally {
    activeOwner = previousOwner;
    activeObserver = previousObserver;
  }
}

function stopObserver(observer) {
  if (!observer.active) return;
  observer.active = false;
  queuedEffects.delete(observer);
  detachSources(observer);

  if (observer.cleanup) {
    const cleanup = observer.cleanup;
    observer.cleanup = undefined;
    runWithDisposedOwner(observer.scope ?? observer.owner, cleanup);
  }

  if (observer.scope) {
    const scope = observer.scope;
    observer.scope = undefined;
    disposeOwner(scope);
  }

  if (observer.owner) observer.owner.cleanups.delete(observer.dispose);
}

function runEffect(observer) {
  if (!observer.active || observer.running) return;

  detachSources(observer);

  if (observer.cleanup) {
    const cleanup = observer.cleanup;
    observer.cleanup = undefined;
    runWithDisposedOwner(observer.scope ?? observer.owner, cleanup);
  }

  if (observer.scope) {
    const previousScope = observer.scope;
    observer.scope = undefined;
    disposeOwner(previousScope);
  }
  const previousObserver = activeObserver;
  const previousOwner = activeOwner;
  const scope = createOwner(observer.owner ?? null);
  observer.scope = scope;
  observer.running = true;
  activeObserver = observer;
  activeOwner = scope;

  try {
    const cleanup = observer.compute();
    if (typeof cleanup === "function") observer.cleanup = cleanup;
  } catch (error) {
    stopObserver(observer);
    throw error;
  } finally {
    activeObserver = previousObserver;
    activeOwner = previousOwner;
    observer.running = false;
  }
}

function flushEffects() {
  if (flushing || batchDepth > 0) return;
  flushScheduled = false;
  flushing = true;
  let firstError;

  try {
    while (queuedEffects.size > 0) {
      const current = [...queuedEffects];
      queuedEffects.clear();

      for (const observer of current) {
        try {
          runEffect(observer);
        } catch (error) {
          firstError ??= error;
        }
      }
    }
  } finally {
    flushing = false;
    if (queuedEffects.size > 0) scheduleFlush();
  }

  if (firstError) queueMicrotask(() => { throw firstError; });
}

function createEffect(compute, sync) {
  if (typeof compute !== "function") throw new TypeError("An effect requires a function.");

  const observer: any = {
    kind: "effect",
    compute,
    sync,
    sources: new Set(),
    owner: activeOwner,
    scope: undefined,
    cleanup: undefined,
    running: false,
    active: true,
    dispose: undefined
  };

  observer.dispose = () => stopObserver(observer);
  if (observer.owner) observer.owner.cleanups.add(observer.dispose);
  runEffect(observer);
  return observer.dispose;
}

export function $effect(compute) {
  return createEffect(compute, false);
}

export function $renderEffect(compute) {
  return createEffect(compute, true);
}

function createReactiveResource(compute, options: any = {}, writable = false) {
  if (typeof compute !== "function") {
    throw new TypeError("A reactive resource requires a getter function.");
  }

  const observer: any = {
    kind: writable ? "resource" : "computed",
    compute,
    sources: new Set(),
    source: createSource(),
    pendingSource: createSource(),
    value: undefined,
    error: undefined,
    pending: false,
    promise: undefined,
    controller: undefined,
    generation: 0,
    dirty: true,
    initialized: false,
    running: false,
    active: true,
    owner: activeOwner,
    equals: options.equals
  };

  const dispose = () => {
    if (!observer.active) return;
    observer.active = false;
    observer.generation += 1;
    observer.controller?.abort();
    observer.controller = undefined;
    detachSources(observer);
    observer.source.observers.clear();
    observer.pendingSource.observers.clear();
    observer.owner?.cleanups.delete(dispose);
  };
  if (observer.owner) observer.owner.cleanups.add(dispose);

  const result = {};
  const valueDescriptor: PropertyDescriptor = {
    enumerable: true,
    configurable: false,
    get() {
      track(observer.source);
      if (observer.dirty) evaluateComputed(observer);
      if (observer.pending && observer.promise) throw new PendingReadError(observer.promise);
      if (observer.error !== undefined) throw observer.error;
      return observer.value;
    }
  };

  if (writable) {
    valueDescriptor.set = (nextValue) => {
      observer.generation += 1;
      observer.controller?.abort();
      observer.controller = undefined;
      const wasPending = observer.pending;
      const hadError = observer.error !== undefined;
      const changed = !observer.initialized ||
        computedValueChanged(observer, observer.value, nextValue);
      observer.value = nextValue;
      observer.error = undefined;
      observer.pending = false;
      observer.promise = undefined;
      observer.dirty = false;
      observer.initialized = true;
      if (changed || wasPending || hadError) notify(observer.source);
      notify(observer.pendingSource);
    };
  }

  Object.defineProperties(result, {
    value: valueDescriptor,
    pending: {
      enumerable: false,
      get() {
        track(observer.pendingSource);
        if (observer.dirty) evaluateComputed(observer);
        return observer.pending;
      }
    }
  });

  const metadata = {
    get pending() { return observer.pending; },
    get promise() { return observer.promise; },
    read() {
      if (observer.error !== undefined) throw observer.error;
      return observer.value;
    }
  };
  if (writable) STATE_META.set(result, metadata);
  else COMPUTED_META.set(result, observer);

  // Keep resource initialization eager, matching Vynn's creation semantics.
  evaluateComputed(observer);
  return result;
}

export function $computed(compute, options: any = {}): any {
  return createReactiveResource(compute, options, false);
}

function thenable(value) {
  return value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof value.then === "function";
}

export class NotReadyError extends Error {
  readonly promise: Promise<unknown>;
  constructor(promise: Promise<unknown>) {
    super("A reactive value is not ready.");
    this.name = "NotReadyError";
    this.promise = promise;
  }
}

export class PendingReadError extends NotReadyError {
  constructor(promise: Promise<unknown>) {
    super(promise);
    this.name = "PendingReadError";
  }
}

function createStateSource(initialValue) {
  const valueSource = createSource();
  const pendingSource = createSource();
  let value;
  let pending = false;
  let error;
  let promise;
  let generation = 0;

  const commit = (nextValue) => {
    if (Object.is(value, nextValue) && !pending && error === undefined) return;
    value = nextValue;
    pending = false;
    error = undefined;
    promise = undefined;
    generation += 1;
    notify(valueSource);
    notify(pendingSource);
  };

  const begin = (thenableValue) => {
    const currentGeneration = ++generation;
    pending = true;
    error = undefined;
    promise = Promise.resolve(thenableValue).then(
      (nextValue) => {
        if (generation !== currentGeneration) return value;
        const changed = !Object.is(value, nextValue);
        value = nextValue;
        pending = false;
        error = undefined;
        promise = undefined;
        // Promise settlement must wake suspended readers even when the
        // resolved value is equal to the previous value (including undefined).
        notify(valueSource);
        notify(pendingSource);
        return value;
      },
      (reason) => {
        if (generation !== currentGeneration) throw reason;
        pending = false;
        error = reason;
        promise = undefined;
        notify(valueSource);
        notify(pendingSource);
        throw reason;
      }
    );
    promise.catch(() => {});
  };

  const state = {};
  Object.defineProperty(state, "value", {
    enumerable: true,
    get() {
      track(valueSource);
      if (error !== undefined) throw error;
      if (pending && promise) throw new PendingReadError(promise);
      return value;
    },
    set(nextValue) {
      commit(nextValue);
    }
  });

  Object.defineProperty(state, "pending", {
    enumerable: false,
    get() {
      track(pendingSource);
      return pending;
    }
  });

  STATE_META.set(state, {
    get pending() { return pending; },
    get promise() { return promise; },
    read() {
      if (error !== undefined) throw error;
      return value;
    }
  });

  if (thenable(initialValue)) begin(initialValue);
  else value = initialValue;

  return state;
}

/** Creates a writable ref or an abortable reactive resource. */
export function $state(initialValue): any {
  if (typeof initialValue === "function") {
    return createReactiveResource(initialValue, {}, true);
  }
  return createStateSource(initialValue);
}

export function isPending(value) {
  const resource = value && STORE_RESOURCE_REFS.get(value);
  const ref = resource || value;
  const state = ref && STATE_META.get(ref);
  if (state) {
    void ref.pending;
    return state.pending;
  }
  const computed = ref && COMPUTED_META.get(ref);
  if (computed) {
    void ref.pending;
    return computed.pending;
  }
  return false;
}

export async function resolve(value) {
  const resource = value && STORE_RESOURCE_REFS.get(value);
  if (resource) return resolve(resource);

  const state = value && STATE_META.get(value);
  if (state) {
    while (true) {
      const current = state.promise;
      if (!current) return state.read();
      try { await current; } catch (error) {
        if (state.promise === current) throw error;
      }
      if (state.promise === current) return state.read();
    }
  }

  const computed = value && COMPUTED_META.get(value);
  if (computed) {
    while (true) {
      if (computed.dirty) evaluateComputed(computed);
      const current = computed.promise;
      if (!current) {
        if (computed.error !== undefined) throw computed.error;
        return computed.value;
      }
      try { await current; } catch (error) {
        if (computed.promise === current) throw error;
      }
      if (computed.promise === current) {
        if (computed.error !== undefined) throw computed.error;
        return computed.value;
      }
    }
  }

  if (thenable(value)) return await value;
  if (typeof value === "function") return await value();
  return value;
}

function isReactiveContainer(value) {
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value) || value instanceof Map || value instanceof Set) return true;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function toRaw(value) {
  return (value && PROXY_TO_RAW.get(value)) || value;
}

function isArrayIndex(key) {
  if (typeof key !== "string" || key === "") return false;
  const index = Number(key);
  return Number.isInteger(index) && index >= 0 && String(index) === key;
}

function isStoreRef(value) {
  return value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    (STATE_META.has(value) || COMPUTED_META.has(value));
}

function wrapStore(value) {
  if (isStoreRef(value) || !isReactiveContainer(value)) return value;
  const raw = toRaw(value);
  const existing = RAW_TO_PROXY.get(raw);
  if (existing) return existing;

  const proxy = new Proxy(raw, {
    get(target, key, receiver) {
      if (target instanceof Map) return getMapValue(target, key, receiver);
      if (target instanceof Set) return getSetValue(target, key, receiver);
      track(getPropertySource(target, key));
      const value = Reflect.get(target, key, receiver);
      if (!Array.isArray(target) && isStoreRef(value)) {
        return wrapStore(value.value);
      }
      return wrapStore(value);
    },

    set(target, key, nextValue) {
      const rawValue = toRaw(nextValue);
      const hadKey = Object.prototype.hasOwnProperty.call(target, key);
      const previousValue = Reflect.get(target, key, target);
      const previousLength = Array.isArray(target) ? target.length : 0;

      if (!Array.isArray(target) && isStoreRef(previousValue) && !isStoreRef(rawValue)) {
        if (STATE_META.has(previousValue)) previousValue.value = rawValue;
        return true;
      }

      if (hadKey && Object.is(previousValue, rawValue)) return true;
      const success = Reflect.set(target, key, rawValue, target);
      if (!success) return false;

      notify(getPropertySource(target, key));
      if (!hadKey) notify(getPropertySource(target, ITERATE));

      if (Array.isArray(target)) {
        if (key === "length" && target.length < previousLength) {
          for (let index = target.length; index < previousLength; index += 1) {
            notify(getPropertySource(target, String(index)));
          }
          notify(getPropertySource(target, ITERATE));
        } else if (key !== "length" && isArrayIndex(key) && Number(key) >= previousLength) {
          notify(getPropertySource(target, "length"));
        }
      }
      return true;
    },

    deleteProperty(target, key) {
      const hadKey = Object.prototype.hasOwnProperty.call(target, key);
      const success = Reflect.deleteProperty(target, key);
      if (success && hadKey) {
        notify(getPropertySource(target, key));
        notify(getPropertySource(target, ITERATE));
      }
      return success;
    },

    ownKeys(target) {
      track(getPropertySource(target, ITERATE));
      return Reflect.ownKeys(target);
    },

    has(target, key) {
      track(getPropertySource(target, key));
      return Reflect.has(target, key);
    }
  });

  RAW_TO_PROXY.set(raw, proxy);
  PROXY_TO_RAW.set(proxy, raw);
  return proxy;
}

function getMapValue(target, key, receiver) {
  if (key === "size") {
    track(getPropertySource(target, ITERATE));
    return target.size;
  }
  if (key === "get") return (entryKey) => {
    const rawKey = toRaw(entryKey);
    track(getPropertySource(target, rawKey));
    return wrapStore(target.get(rawKey));
  };
  if (key === "has") return (entryKey) => {
    const rawKey = toRaw(entryKey);
    track(getPropertySource(target, rawKey));
    return target.has(rawKey);
  };
  if (key === "set") return (entryKey, nextValue) => {
    const rawKey = toRaw(entryKey);
    const rawValue = toRaw(nextValue);
    const existed = target.has(rawKey);
    if (existed && Object.is(target.get(rawKey), rawValue)) return receiver;
    target.set(rawKey, rawValue);
    notify(getPropertySource(target, rawKey));
    if (!existed) notify(getPropertySource(target, ITERATE));
    return receiver;
  };
  if (key === "delete") return (entryKey) => {
    const rawKey = toRaw(entryKey);
    const existed = target.delete(rawKey);
    if (existed) {
      notify(getPropertySource(target, rawKey));
      notify(getPropertySource(target, ITERATE));
    }
    return existed;
  };
  if (key === "clear") return () => {
    if (target.size === 0) return;
    const keys = [...target.keys()];
    target.clear();
    for (const entryKey of keys) notify(getPropertySource(target, entryKey));
    notify(getPropertySource(target, ITERATE));
  };
  if (key === "forEach") return (callback, thisArg) => {
    track(getPropertySource(target, ITERATE));
    target.forEach((value, entryKey) => callback.call(thisArg, wrapStore(value), wrapStore(entryKey), receiver));
  };
  if (key === Symbol.iterator || key === "entries") return function* entries() {
    track(getPropertySource(target, ITERATE));
    for (const [entryKey, value] of target.entries()) yield [wrapStore(entryKey), wrapStore(value)];
  };
  if (key === "keys") return function* keys() {
    track(getPropertySource(target, ITERATE));
    for (const entryKey of target.keys()) yield wrapStore(entryKey);
  };
  if (key === "values") return function* values() {
    track(getPropertySource(target, ITERATE));
    for (const value of target.values()) yield wrapStore(value);
  };

  const value = Reflect.get(target, key, target);
  return typeof value === "function" ? value.bind(target) : value;
}

function getSetValue(target, key, receiver) {
  if (key === "size") {
    track(getPropertySource(target, ITERATE));
    return target.size;
  }
  if (key === "has") return (entry) => {
    const rawEntry = toRaw(entry);
    track(getPropertySource(target, rawEntry));
    return target.has(rawEntry);
  };
  if (key === "add") return (entry) => {
    const rawEntry = toRaw(entry);
    if (!target.has(rawEntry)) {
      target.add(rawEntry);
      notify(getPropertySource(target, rawEntry));
      notify(getPropertySource(target, ITERATE));
    }
    return receiver;
  };
  if (key === "delete") return (entry) => {
    const rawEntry = toRaw(entry);
    const existed = target.delete(rawEntry);
    if (existed) {
      notify(getPropertySource(target, rawEntry));
      notify(getPropertySource(target, ITERATE));
    }
    return existed;
  };
  if (key === "clear") return () => {
    if (target.size === 0) return;
    const entries = [...target.values()];
    target.clear();
    for (const entry of entries) notify(getPropertySource(target, entry));
    notify(getPropertySource(target, ITERATE));
  };
  if (key === "forEach") return (callback, thisArg) => {
    track(getPropertySource(target, ITERATE));
    target.forEach((value) => callback.call(thisArg, wrapStore(value), wrapStore(value), receiver));
  };
  if (key === Symbol.iterator || key === "values" || key === "keys") return function* values() {
    track(getPropertySource(target, ITERATE));
    for (const value of target.values()) yield wrapStore(value);
  };
  if (key === "entries") return function* entries() {
    track(getPropertySource(target, ITERATE));
    for (const value of target.values()) yield [wrapStore(value), wrapStore(value)];
  };

  const value = Reflect.get(target, key, target);
  return typeof value === "function" ? value.bind(target) : value;
}

function createResourceStore(resource) {
  const readStore = () => wrapStore(resource.value);
  const proxy = new Proxy(Object.create(null), {
    get(_target, key) {
      const store = readStore();
      return Reflect.get(store, key, store);
    },
    set(_target, key, value) {
      const store = readStore();
      return Reflect.set(store, key, value, store);
    },
    deleteProperty(_target, key) {
      const store = readStore();
      return Reflect.deleteProperty(store, key);
    },
    has(_target, key) {
      return key in readStore();
    },
    ownKeys() {
      return Reflect.ownKeys(readStore());
    },
    getOwnPropertyDescriptor(_target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(readStore(), key);
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    },
    getPrototypeOf() {
      return Reflect.getPrototypeOf(readStore());
    }
  });
  STORE_RESOURCE_REFS.set(proxy, resource);
  return proxy;
}

/** Returns a deeply reactive proxy for plain objects, arrays, Maps, and Sets. */
export function $store(initialValue): any {
  if (typeof initialValue === "function") {
    return createResourceStore($state(initialValue));
  }
  if (!isReactiveContainer(initialValue)) {
    throw new TypeError("$store() expects an object or an initializer function.");
  }
  return wrapStore(initialValue);
}

export function batch(callback) {
  batchDepth += 1;
  try {
    return callback();
  } finally {
    batchDepth -= 1;
    if (batchDepth === 0 && queuedEffects.size > 0) scheduleFlush();
  }
}

export const transaction = batch;

export function untrack(callback) {
  const previousObserver = activeObserver;
  activeObserver = null;
  try {
    return callback();
  } finally {
    activeObserver = previousObserver;
  }
}

export function flushSync() {
  flushEffects();
}

export function createOwner(parent: any = activeOwner, options: any = {}): any {
  const owner = {
    kind: "owner",
    parent: parent ?? null,
    children: new Set(),
    cleanups: new Set(),
    context: new Map(),
    identity: options.identity !== false,
    server: options.server === true,
    disposed: false
  };
  if (parent && !parent.disposed) parent.children.add(owner);
  return owner;
}

export function getOwner(): any {
  return activeOwner;
}

export function captureOwner(): any {
  return activeOwner;
}

export function bindOwner(callback) {
  if (typeof callback !== "function") throw new TypeError("bindOwner() expects a function.");
  const owner = activeOwner;
  return (...args) => runWithOwner(owner, () => callback(...args));
}

export function runWithOwner(owner: any, callback: () => any): any {
  if (owner?.disposed) throw new Error("Cannot enter a disposed owner.");
  const previousOwner = activeOwner;
  activeOwner = owner ?? null;
  try {
    return callback();
  } finally {
    activeOwner = previousOwner;
  }
}

export function disposeOwner(owner: any): void {
  if (!owner || owner.disposed) return;
  owner.disposed = true;
  let firstError;

  for (const child of [...owner.children].reverse()) {
    try {
      disposeOwner(child);
    } catch (error) {
      firstError ??= error;
    }
  }

  for (const cleanup of [...owner.cleanups].reverse()) {
    try {
      runWithDisposedOwner(owner, cleanup);
    } catch (error) {
      firstError ??= error;
    }
  }

  owner.children.clear();
  owner.cleanups.clear();
  owner.context.clear();
  owner.parent?.children.delete(owner);
  if (firstError) throw firstError;
}

export function createRoot(callback) {
  const owner = createOwner(null);
  const dispose = () => disposeOwner(owner);
  try {
    return runWithOwner(owner, () => callback(dispose));
  } catch (error) {
    dispose();
    throw error;
  }
}

export function onDestroy(cleanup) {
  if (typeof cleanup !== "function") throw new TypeError("onDestroy() expects a function.");
  const owner = activeOwner;
  if (!owner) throw new Error("onDestroy() must be called inside an owner scope.");
  owner.cleanups.add(cleanup);
  return () => owner.cleanups.delete(cleanup);
}

export function onMount(callback) {
  if (typeof callback !== "function") throw new TypeError("onMount() expects a function.");
  const owner = activeOwner;
  if (!owner) throw new Error("onMount() must be called inside an owner scope.");

  for (let current = owner; current; current = current.parent) {
    if (current.server) return () => {};
  }

  let canceled = false;
  let cleanup: (() => void) | undefined;

  const cancel = () => {
    canceled = true;
    if (cleanup) {
      const current = cleanup;
      cleanup = undefined;
      current();
    }
  };

  owner.cleanups.add(cancel);
  queueMicrotask(() => {
    if (canceled || owner.disposed) return;
    runWithOwner(owner, () => {
      const result = callback();
      if (typeof result === "function") cleanup = result;
    });
  });

  return cancel;
}

export function setOwnerContext(key, value) {
  if (!activeOwner) throw new Error("Context providers must be created inside an owner scope.");
  activeOwner.context.set(key, value);
}

export function getOwnerContext(key) {
  let owner = activeOwner;
  while (owner) {
    if (owner.context.has(key)) return owner.context.get(key);
    owner = owner.parent;
  }
  return undefined;
}
