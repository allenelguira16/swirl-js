import type { Child, Component } from "@swirl-js/render";

export declare function renderToString<Props>(
  component: Component<Props>,
  props?: Props
): Promise<string>;

export declare function renderToString(
  value: Child | (() => Child)
): Promise<string>;
