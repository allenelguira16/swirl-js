import {
  $state,
  createOwner,
  getOwner,
  getOwnerContext,
  onMount,
  runWithOwner,
  setOwnerContext
} from "@swirl-js/reactivity";
import {
  dynamic,
  insert,
  PENDING_BOUNDARY,
  ERROR_BOUNDARY
} from "@swirl-js/render";

export * from "@swirl-js/reactivity";
export * from "@swirl-js/render";
export { renderToDOM, hydrateToDOM } from "@swirl-js/client";

/** Creates a context Provider and its matching consumer function. */
function getDeferredChildren(props: any): () => any {
  const descriptor = Object.getOwnPropertyDescriptor(props, "children");
  const getter = descriptor?.get;
  return typeof getter === "function" ? () => getter.call(props) : () => props.children;
}

export function createContext<T = any>(): [(props: { value: T; children?: any }) => any, () => T] {
  const key = Symbol("swirl.context");

  function Provider(props: { value: T; children?: any }): any {
    const owner = createOwner(getOwner());
    return runWithOwner(owner, () => {
      setOwnerContext(key, { value: props.value });
      return props.children;
    });
  }

  function useContext(): T {
    const entry = getOwnerContext(key);
    if (entry === undefined) {
      throw new Error("Context was read without a matching Provider.");
    }
    return entry.value as T;
  }

  return [Provider, useContext];
}

/** Routes descendant render errors to a replaceable fallback region. */
export function Catch(props: any): any {
  const readChildren = getDeferredChildren(props);
  const parentBoundary = getOwnerContext(ERROR_BOUNDARY);
  const owner = createOwner(getOwner());
  const error = $state(undefined);

  const capture = (nextError) => {
    queueMicrotask(() => {
      if (owner.disposed) return;
      runWithOwner(owner, () => { error.value = nextError; });
    });
  };

  runWithOwner(owner, () => setOwnerContext(ERROR_BOUNDARY, capture));

  return runWithOwner(owner, () => dynamic(() => {
    const currentError = error.value;
    if (!currentError) return readChildren();

    setOwnerContext(ERROR_BOUNDARY, parentBoundary);

    return typeof props.fallback === "function"
      ? props.fallback(currentError, () => { error.value = undefined; })
      : null;
  }));
}

/** Displays fallback content while descendant reactive reads are pending. */
export function Await(props: any): any {
  const readChildren = getDeferredChildren(props);
  const owner = createOwner(getOwner());
  const pending = $state(false);
  const promises = new Set<Promise<unknown>>();
  let hasResolvedChildren = false;

  const capture = (pendingError) => {
    if (hasResolvedChildren && !props.suspense) return;

    const promise = pendingError?.promise;
    if (!promise || typeof promise.then !== "function" || promises.has(promise)) return;

    promises.add(promise);
    queueMicrotask(() => {
      if (owner.disposed) return;
      runWithOwner(owner, () => { pending.value = promises.size > 0; });
    });

    const settle = () => {
      promises.delete(promise);
      queueMicrotask(() => {
        if (owner.disposed) return;
        runWithOwner(owner, () => { pending.value = promises.size > 0; });
      });
    };
    Promise.resolve(promise).then(settle, settle);
  };

  runWithOwner(owner, () => setOwnerContext(PENDING_BOUNDARY, capture));

  return runWithOwner(owner, () => dynamic(() => {
    if (pending.value) return props.fallback ?? null;

    const children = readChildren();
    if (!hasResolvedChildren) {
      // Descendant regions mount synchronously after this getter returns.
      // Wait one microtask so their pending reads can register first.
      queueMicrotask(() => {
        if (!owner.disposed && promises.size === 0) hasResolvedChildren = true;
      });
    }
    return children;
  }));
}

/** Lazily loads a component and replaces the placeholder when it resolves. */
export function lazy(loader: () => Promise<any>, namedExport = "default", moduleId?: string): any {
  if (typeof loader !== "function") throw new TypeError("lazy() expects a loader function.");
  if (typeof namedExport !== "string" || namedExport.length === 0) {
    throw new TypeError("lazy() expects a non-empty component export name.");
  }

  let component;
  let failure;
  let request;
  const loaded = $state(false);
  const moduleLabel = moduleId ? " in " + JSON.stringify(moduleId) : "";

  const LazyComponent = function LazyComponent(props) {
    return dynamic(() => {
      if (loaded.value) {
        if (failure) throw failure;
        return component(props);
      }

      startLoading();
      return null;
    });
  };

  function startLoading() {
    if (!request) {
      request = Promise.resolve()
        .then(loader)
        .then((module) => {
          component = module?.[namedExport];
          if (typeof component !== "function") {
            throw new TypeError(
              "A lazy module" + moduleLabel + " must export a component named " +
              JSON.stringify(namedExport) + "."
            );
          }
        })
        .catch((error) => {
          failure = error;
        })
        .finally(() => {
          loaded.value = true;
        });
    }
    return request;
  }

  Object.defineProperty(LazyComponent, "preload", {
    configurable: false,
    enumerable: false,
    value() {
      return startLoading().then(() => {
        if (failure) throw failure;
        return component;
      });
    }
  });

  return LazyComponent;
}

/** Renders children into another DOM element after the component mounts. */
export function Portal(props: any): any {
  if (!props.mount) return null;
  onMount(() => insert(
    props.mount,
    props.children
  ));
  return null;
}

