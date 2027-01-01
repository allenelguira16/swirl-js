import { createOwner, disposeOwner, runWithOwner } from "@swirl-js/reactivity";
import { insert } from "@swirl-js/render";

/** Mounts a root component and returns an idempotent unmount function. */
export function renderToDOM(component, container) {
  if (!container || typeof container.insertBefore !== "function") {
    throw new TypeError("renderToDOM() requires a DOM container.");
  }

  const owner = createOwner(null);
  let remove = () => {};

  try {
    runWithOwner(owner, () => {
      const value = typeof component === "function" ? component() : component;
      remove = insert(container, value);
    });
  } catch (error) {
    disposeOwner(owner);
    throw error;
  }

  let mounted = true;
  return () => {
    if (!mounted) return;
    mounted = false;
    remove();
    disposeOwner(owner);
  };
}

/** Hydration is intentionally not emulated by inserting a second DOM tree. */
export function hydrateToDOM() {
  throw new Error(
    "Swirl hydration is not implemented in this engine milestone. Use renderToDOM() for client rendering."
  );
}
