import {
  $renderEffect,
  createOwner,
  disposeOwner,
  getOwner,
  getOwnerContext,
  runWithOwner,
  onDestroy
} from "@swirl-js/reactivity";

const DYNAMIC = Symbol("swirl.dynamic");
const VNODE = Symbol("swirl.vnode");
const TEMPLATE_NODE = Symbol("swirl.template-node");
let vnodeModeDepth = 0;
type DynamicMarker = { [DYNAMIC]: true; getter: () => any; owner: any };
type RenderHandle = { firstNode?: Node; dispose: () => void };

export function isVNodeMode() {
  return vnodeModeDepth > 0;
}

export function withVNodeMode<T>(callback: () => T): T {
  vnodeModeDepth += 1;
  try {
    return callback();
  } finally {
    vnodeModeDepth -= 1;
  }
}
export const PENDING_BOUNDARY = Symbol("swirl.pending-boundary");
export const ERROR_BOUNDARY = Symbol("swirl.error-boundary");

function getDocument(parent) {
  return parent?.ownerDocument || globalThis.document;
}

function isNode(value) {
  return value !== null && typeof value === "object" && typeof value.nodeType === "number";
}

export function isDynamic(value) {
  return value !== null && typeof value === "object" && value[DYNAMIC] === true;
}

export function evaluateDynamic(value) {
  if (!isDynamic(value)) throw new TypeError("Expected a Swirl dynamic marker.");
  const owner = value.owner;
  return owner && !owner.disposed ? runWithOwner(owner, value.getter) : value.getter();
}

export function createVNode(type: string, props: any = {}, namespace = "html"): any {
  return Object.freeze({ [VNODE]: true, type, props, namespace, owner: getOwner() });
}

export function isVNode(value) {
  return value !== null && typeof value === "object" && value[VNODE] === true;
}

export function getVNodeInfo(value: any): any {
  if (!isVNode(value)) throw new TypeError("Expected a Swirl VNode.");
  return { type: value.type, props: value.props, namespace: value.namespace, owner: value.owner };
}

export function isTemplateNode(value) {
  return value !== null && typeof value === "object" && value[TEMPLATE_NODE] === true;
}

export function getTemplateMarkup(value: any): string {
  if (!isTemplateNode(value)) throw new TypeError("Expected a Swirl template node.");
  return value.markup;
}

/** Marks a child expression as reactive without confusing it with a function value. */
function isDOMProperty(element, name) {
  return name in element && !name.startsWith("aria-") && !name.startsWith("data-") && name !== "list" && name !== "form";
}
function normalizeEventName(prop) {
  const capture = prop.endsWith("Capture");
  const name = prop.slice(2, capture ? -7 : undefined);
  return { name: name.charAt(0).toLowerCase() + name.slice(1), capture };
}
export function bindProps(element: Element, props: any = {}, namespace = "html"): void {
  for (const name of Object.keys(props)) {
    if (name === "children" || name === "key") continue;
    const descriptor = Object.getOwnPropertyDescriptor(props, name);
    const value = typeof descriptor?.get === "function" ? dynamic(() => props[name]) : props[name];
    if (name === "ref") {
      const reference = props[name];
      if (typeof reference === "function") reference(element);
      else if (reference && typeof reference === "object") reference.current = element;
    } else if (name === "html") setProperty(element, "innerHTML", value);
    else if (name === "style") setStyle(element, value);
    else if (/^on[A-Z]/.test(name)) {
      const event = normalizeEventName(name);
      setEvent(element, event.name, value, event.capture);
    } else if (name === "className") setAttribute(element, "class", value);
    else if (isDOMProperty(element, name)) setProperty(element, name, value);
    else setAttribute(element, name, value);
  }
}

export function dynamic(getter: () => any): DynamicMarker {
  if (typeof getter !== "function") throw new TypeError("dynamic() expects a getter.");
  return Object.freeze({ [DYNAMIC]: true, getter, owner: getOwner() });
}

function mountChild(parent, value, before) {
  const document = getDocument(parent);
  if (!document) throw new Error("Swirl rendering requires a DOM document.");

  if (value === null || value === undefined || typeof value === "boolean") {
    return { firstNode: undefined, dispose() {} };
  }

  if (Array.isArray(value)) {
    const disposers: Array<() => void> = [];
    let firstNode = before ?? undefined;

    try {
      for (let index = value.length - 1; index >= 0; index -= 1) {
        const handle = mountChild(parent, value[index], firstNode ?? before ?? null);
        if (handle.firstNode) firstNode = handle.firstNode;
        disposers.push(handle.dispose);
      }
    } catch (error) {
      for (let index = disposers.length - 1; index >= 0; index -= 1) disposers[index]();
      throw error;
    }

    return {
      firstNode: firstNode === before ? undefined : firstNode,
      dispose() {
        for (let index = disposers.length - 1; index >= 0; index -= 1) disposers[index]();
      }
    };
  }

  if (isDynamic(value)) {
    const start = document.createComment("swirl");
    const end = document.createComment("/swirl");
    parent.insertBefore(start, before);
    parent.insertBefore(end, before);

    let disposeCurrent: () => void = () => {};
    let disposed = false;
    const regionOwner = createOwner(value.owner && !value.owner.disposed ? value.owner : getOwner());

    const render = () => {
      const branchOwner = createOwner(regionOwner);
      try {
        const nextValue = runWithOwner(branchOwner, value.getter);
        const handle = runWithOwner(branchOwner, () => mountChild(parent, nextValue, end));
        let active = true;
        const disposeNext = () => {
          if (!active) return;
          active = false;
          handle.dispose();
          disposeOwner(branchOwner);
        };

        // Retain the previous branch until the replacement mounts successfully.
        disposeCurrent();
        disposeCurrent = disposeNext;
        // The effect callback must not return a disposer: effects interpret
        // returned functions as cleanup to run before the next evaluation.
        // The region owner already owns the branch lifetime explicitly.
        return undefined;
      } catch (error) {
        const pendingBoundary = runWithOwner(
          branchOwner,
          () => getOwnerContext(PENDING_BOUNDARY)
        );
        const errorBoundary = runWithOwner(
          branchOwner,
          () => getOwnerContext(ERROR_BOUNDARY)
        );

        disposeOwner(branchOwner);

        if (error && typeof error.promise?.then === "function" && pendingBoundary) {
          pendingBoundary(error);
          return undefined;
        }
        if (errorBoundary) {
          errorBoundary(error instanceof Error ? error : new Error(String(error)));
          return undefined;
        }
        throw error;
      }
    };

    const removeAnchors = () => {
      start.parentNode?.removeChild(start);
      end.parentNode?.removeChild(end);
    };

    const disposeRegion = () => {
      if (disposed) return;
      disposed = true;
      disposeOwner(regionOwner);
    };

    try {
      runWithOwner(regionOwner, () => {
        onDestroy(() => {
          disposeCurrent();
          removeAnchors();
        });
        $renderEffect(render);
      });
    } catch (error) {
      disposeRegion();
      removeAnchors();
      throw error;
    }

    return {
      firstNode: start,
      dispose: disposeRegion
    };
  }

  if (isNode(value)) {
    let nodes;
    if (value.nodeType === 11) {
      nodes = Array.from(value.childNodes);
      for (const node of nodes) parent.insertBefore(node, before);
    } else {
      nodes = [value];
      parent.insertBefore(value, before);
    }

    return {
      firstNode: nodes[0],
      dispose() {
        for (const node of nodes) {
          if (node.parentNode === parent) parent.removeChild(node);
        }
      }
    };
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    const node = document.createTextNode(String(value));
    parent.insertBefore(node, before);
    return {
      firstNode: node,
      dispose() {
        if (node.parentNode === parent) parent.removeChild(node);
      }
    };
  }

  throw new TypeError("A Swirl child must be a node, text, number, array, dynamic expression, or empty value.");
}

/** Creates a per-document cached HTML template factory. */
export function template(markup) {
  const templates = new WeakMap();
  const serverNode = Object.freeze({ [TEMPLATE_NODE]: true, markup });

  return (document = globalThis.document) => {
    if (!document || isVNodeMode()) return serverNode;
    let cached = templates.get(document);
    if (!cached) {
      const element = document.createElement("template");
      element.innerHTML = markup;
      cached = element;
      templates.set(document, cached);
    }
    return cached.content.cloneNode(true);
  };
}

/** Resolve a compiled child-node path once during template instantiation. */
export function getTarget(root, path) {
  let node = root;
  for (const index of path) {
    node = node?.childNodes?.[index];
    if (!node) throw new Error("Compiled Swirl template target does not exist.");
  }
  return node;
}

function setDynamic(value, apply) {
  if (isDynamic(value)) return $renderEffect(() => apply(value.getter()));
  apply(value);
  return () => {};
}

export function setText(node, value) {
  return setDynamic(value, (next) => {
    const text = next == null || typeof next === "boolean" ? "" : String(next);
    if (node.data !== text) node.data = text;
  });
}

export function setAttribute(element, name, value) {
  return setDynamic(value, (next) => {
    if (next === null || next === undefined || next === false) {
      element.removeAttribute(name);
    } else if (next === true) {
      element.setAttribute(name, "");
    } else {
      const text = String(next);
      if (element.getAttribute(name) !== text) element.setAttribute(name, text);
    }
  });
}

export function setProperty(element, name, value) {
  return setDynamic(value, (next) => {
    if (!Object.is(element[name], next)) element[name] = next;
  });
}

export function setStyle(element, style) {
  return setDynamic(style, (next) => {
    if (typeof next === "string") {
      if (element.style.cssText !== next) element.style.cssText = next;
      element.__swirlStyleKeys = undefined;
      return;
    }

    const previousKeys = element.__swirlStyleKeys || [];
    const nextKeys = next ? Object.keys(next) : [];
    for (const key of previousKeys) {
      if (!Object.prototype.hasOwnProperty.call(next || {}, key)) {
        if (key.startsWith("--")) element.style.removeProperty(key);
        else element.style[key] = "";
      }
    }

    for (const key of nextKeys) {
      const value = next[key];
      if (key.startsWith("--")) element.style.setProperty(key, value == null ? "" : String(value));
      else element.style[key] = value == null ? "" : value;
    }
    element.__swirlStyleKeys = nextKeys;
  });
}

/** Installs one stable listener; a dynamic marker updates only its callback cell. */
export function setEvent(element: Element, name: string, handler: any, options?: boolean | AddEventListenerOptions): () => void {
  let current;
  const read = isDynamic(handler) ? handler.getter : () => handler;
  const listener = (event) => current?.(event);
  const stop = $renderEffect(() => {
    const next = read();
    current = typeof next === "function" ? next : undefined;
  });

  element.addEventListener(name, listener, options);
  const cleanup = () => {
    stop();
    element.removeEventListener(name, listener, options);
  };
  if (getOwner()) onDestroy(cleanup);
  return cleanup;
}

/** Mounts static or dynamic content at a stable insertion point. */
export function insert(parent: Node, value: any, before: Node | null = null): () => void {
  const handle = mountChild(parent, value, before);
  let disposed = false;

  return () => {
    if (disposed) return;
    disposed = true;
    handle.dispose();
  };
}

/** Mounts a function component inside an isolated lifetime scope. */
export function mountComponent(parent: Node, component: (props: any) => any, props: any = {}, before: Node | null = null): () => void {
  const owner = createOwner(getOwner());
  let remove = () => {};

  try {
    runWithOwner(owner, () => {
      const result = component(props);
      remove = insert(parent, result, before);
    });
  } catch (error) {
    disposeOwner(owner);
    throw error;
  }

  let mounted = true;
  return () => {
    if (!mounted) return;
    mounted = false;
    try {
      remove();
    } finally {
      disposeOwner(owner);
    }
  };
}

export function Fragment(props: { children?: any }): any {
  return props.children;
}
