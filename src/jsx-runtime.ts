import { bindProps, createVNode, dynamic, Fragment, insert, isVNodeMode, template } from "@swirl-js/render";

function createElement(name: string, namespace: string): Element {
  if (namespace === "svg") {
    return document.createElementNS("http://www.w3.org/2000/svg", name);
  }
  return document.createElement(name);
}

/**
 * Compiled component calls retain lazy property accessors. Intrinsic elements
 * are built directly and each dynamic property subscribes independently.
 */
export function jsx(type: any, props: any = {}, namespace = "html"): any {
  if (typeof type === "function") return type(props);

  if (isVNodeMode() || typeof document === "undefined") {
    return createVNode(type, props, namespace);
  }

  const element = createElement(type, namespace);
  if (Object.prototype.hasOwnProperty.call(props, "children")) {
    insert(element, props.children);
  }
  bindProps(element, props, namespace);
  return element;
}

export const jsxs = jsx;
export const jsxDEV = jsx;
export { Fragment };
export { bindProps, dynamic, template };
