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
import { jsx, Fragment } from "./jsx-runtime.js";

export * from "@swirl-js/reactivity";
export * from "@swirl-js/render";
export { renderToDOM, hydrateToDOM } from "@swirl-js/client";

/** Creates a context Provider and its matching consumer function. */
function getDeferredChildren(props) {
  const descriptor = Object.getOwnPropertyDescriptor(props, "children");
  return descriptor && typeof descriptor.get === "function"
    ? () => descriptor.get.call(props)
    : () => props.children;
}

export function createContext() {
  const key = Symbol("swirl.context");

  function Provider(props) {
    const owner = createOwner(getOwner());
    return runWithOwner(owner, () => {
      setOwnerContext(key, { value: props.value });
      return props.children;
    });
  }

  function useContext() {
    const entry = getOwnerContext(key);
    if (entry === undefined) {
      throw new Error("Context was read without a matching Provider.");
    }
    return entry.value;
  }

  return [Provider, useContext];
}

/** Routes descendant render errors to a replaceable fallback region. */
export function Catch(props) {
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
export function Await(props) {
  const readChildren = getDeferredChildren(props);
  const owner = createOwner(getOwner());
  const pending = $state(false);
  const promises = new Set();

  const capture = (pendingError) => {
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

  return runWithOwner(owner, () => dynamic(() =>
    pending.value ? (props.fallback ?? null) : readChildren()
  ));
}

/** Lazily loads a component and replaces the placeholder when it resolves. */
export function lazy(loader) {
  if (typeof loader !== "function") throw new TypeError("lazy() expects a loader function.");
  let component;
  let failure;
  let request;

  return function LazyComponent(props) {
    const loaded = $state(false);

    return dynamic(() => {
      if (loaded.value) {
        if (failure) throw failure;
        return component(props);
      }

      if (!request) {
        request = Promise.resolve().then(loader).then(
          (module) => {
            component = module.default;
            if (typeof component !== "function") {
              throw new TypeError("A lazy module must have a default component export.");
            }
            loaded.value = true;
          },
          (error) => {
            failure = error;
            loaded.value = true;
          }
        );
      }

      return null;
    });
  };
}

/** Renders children into another DOM element after the component mounts. */
export function Portal(props) {
  if (!props.mount) return null;
  onMount(() => insert(
    props.mount,
    props.children
  ));
  return null;
}

export type { JSX } from "./jsx-runtime.js";
