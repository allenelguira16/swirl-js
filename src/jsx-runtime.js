import { Fragment, dynamic, insert, setAttribute, setEvent, setProperty, setStyle, template } from "@swirl-js/render";

function isProperty(element, name) {
  return name in element &&
    !name.startsWith("aria-") &&
    !name.startsWith("data-") &&
    name !== "list" &&
    name !== "form";
}

function normalizeEventName(prop) {
  const capture = prop.endsWith("Capture");
  const name = prop.slice(2, capture ? -7 : undefined);
  const normalized = name.charAt(0).toLowerCase() + name.slice(1);
  return { name: normalized, capture };
}

function createElement(name, namespace) {
  if (namespace === "svg") {
    return document.createElementNS("http://www.w3.org/2000/svg", name);
  }
  return document.createElement(name);
}

/**
 * Compiled component calls retain lazy property accessors. Intrinsic elements
 * are built directly and each dynamic property subscribes independently.
 */
export function jsx(type, props = {}, namespace = "html") {
  if (typeof type === "function") return type(props);

  if (typeof document === "undefined") {
    throw new Error("The Swirl client JSX runtime cannot run during server rendering.");
  }

  const element = createElement(type, namespace);

  for (const name of Object.keys(props)) {
    const descriptor = Object.getOwnPropertyDescriptor(props, name);
    const isGetter = typeof descriptor?.get === "function";
    const value = isGetter ? dynamic(() => props[name]) : props[name];

    if (name === "children") {
      insert(element, props[name]);
      continue;
    }

    if (name === "key") continue;

    if (name === "ref") {
      const reference = props[name];
      if (typeof reference === "function") reference(element);
      else if (reference && typeof reference === "object") reference.current = element;
      continue;
    }

    if (name === "html") {
      setProperty(element, "innerHTML", value);
      continue;
    }

    if (name === "style") {
      setStyle(element, value);
      continue;
    }

    if (/^on[A-Z]/.test(name)) {
      const event = normalizeEventName(name);
      setEvent(element, event.name, value, event.capture);
      continue;
    }

    if (name === "className") {
      setAttribute(element, "class", value);
      continue;
    }

    if (isProperty(element, name)) {
      setProperty(element, name, value);
    } else {
      setAttribute(element, name, value);
    }
  }

  return element;
}

export const jsxs = jsx;
export const jsxDEV = jsx;
export { Fragment };
export { dynamic, template };
