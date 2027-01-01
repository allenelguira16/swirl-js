import type { Child } from "@swirl-js/render";

export declare function renderToDOM(
  component: (() => Child) | Child,
  container: Element | DocumentFragment
): () => void;

export declare function hydrateToDOM(
  component: (() => Child) | Child,
  container: Element | DocumentFragment
): () => void;
