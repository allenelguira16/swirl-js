export * from "@swirl-js/reactivity";
export * from "@swirl-js/render";
export * from "@swirl-js/client";

export * from "./types/common-attributes.js";
export * from "./types/dom-attributes.js";
export * from "./types/event-handler.js";
export * from "./types/intrinsic-elements.js";
export * from "./types/jsx.js";
export * from "./types/props.js";
export * from "./types/svg-attributes.js";

import type { JSX } from "./types/jsx.js";

export declare function createContext<T>(): readonly [
  (props: { value: T; children: JSX.Element }) => JSX.Element,
  () => T
];

export declare function Catch(props: {
  fallback?: (error: Error, reset: () => void) => JSX.Element;
  children: JSX.Element;
}): JSX.Element;

export declare function Await(props: {
  fallback?: JSX.Element;
  suspense?: boolean;
  children: JSX.Element;
}): JSX.Element;

export declare function lazy<
  Module extends Record<string, unknown>,
  Name extends keyof Module
>(
  loader: () => Promise<Module>,
  namedExport: Name,
  moduleId?: string
): Module[Name] extends (props: infer Props) => JSX.Element
  ? (props: Props) => JSX.Element
  : never;

export declare function lazy<Props>(
  loader: () => Promise<{ default: (props: Props) => JSX.Element }>,
  namedExport?: undefined,
  moduleId?: string
): (props: Props) => JSX.Element;

export declare function Portal<E extends Element>(
  props: import("./types/props.js").PropsWithChildren<{ mount: E }>
): JSX.Element;
