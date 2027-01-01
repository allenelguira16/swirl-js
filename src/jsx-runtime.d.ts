import type { JSX as SwirlJSX } from "./index.js";

export namespace JSX {
  export type Element = SwirlJSX.Element;
  export type ElementChildrenAttribute = SwirlJSX.ElementChildrenAttribute;
  export type ElementAttributesProperty = SwirlJSX.ElementAttributesProperty;
  export type IntrinsicAttributes = SwirlJSX.IntrinsicAttributes;
  export type IntrinsicElements = SwirlJSX.IntrinsicElements;
  export type Attributes = SwirlJSX.Attributes;
}

export declare function jsx(
  type: string | ((props: any) => any),
  props: Record<string, any>,
  namespace?: "html" | "svg"
): JSX.Element;

export declare const jsxs: typeof jsx;
export declare const jsxDEV: typeof jsx;
export declare function Fragment(props: { children?: JSX.Element }): JSX.Element;
export { dynamic } from "@swirl-js/render";
