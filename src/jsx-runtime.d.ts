import type { JSX as SwirlJSX } from "./types/jsx.js";

export { JSX } from "./types/jsx.js";

export declare function jsx(
  type: string | ((props: any) => any),
  props: Record<string, any>,
  namespace?: "html" | "svg"
): SwirlJSX.Element;

export declare const jsxs: typeof jsx;
export declare const jsxDEV: typeof jsx;
export declare function Fragment(props: { children?: SwirlJSX.Element }): SwirlJSX.Element;
export { bindProps, dynamic, template } from "@swirl-js/render";
