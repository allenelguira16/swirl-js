import {
  $renderEffect,
  createOwner,
  disposeOwner,
  getOwner,
  onDestroy,
  runWithOwner
} from "@swirl-js/reactivity";
import {
  getTemplateMarkup,
  getVNodeInfo,
  insert,
  isDynamic,
  isTemplateNode,
  isVNode,
  withVNodeMode,
  bindProps
} from "@swirl-js/render";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";

function mismatch(message) {
  throw new Error("Swirl hydration mismatch: " + message);
}

function claimText(value, cursor, limit) {
  const text = String(value);
  if (!cursor || cursor === limit || cursor.nodeType !== 3) mismatch("expected text node " + JSON.stringify(text) + ".");
  if (cursor.data !== text) mismatch("expected " + JSON.stringify(text) + " but found " + JSON.stringify(cursor.data) + ".");
  return cursor.nextSibling;
}

function claimStaticNode(expected, actual, limit) {
  if (!actual || actual === limit) mismatch("static template node is missing.");
  if (expected.nodeType !== actual.nodeType) mismatch("static template node type differs.");
  if (expected.nodeType === 3 || expected.nodeType === 8) {
    if (expected.data !== actual.data) mismatch("static text or comment differs.");
    return actual.nextSibling;
  }
  if (expected.nodeType !== 1) mismatch("unsupported static template node.");
  if (expected.localName !== actual.localName || expected.namespaceURI !== actual.namespaceURI) {
    mismatch("static element " + expected.localName + " does not match " + actual.localName + ".");
  }
  let expectedChild = expected.firstChild;
  let actualChild = actual.firstChild;
  while (expectedChild) {
    actualChild = claimStaticNode(expectedChild, actualChild, null);
    expectedChild = expectedChild.nextSibling;
  }
  if (actualChild) mismatch("static element has unexpected child nodes.");
  return actual.nextSibling;
}

function claimTemplate(parent, node, cursor, limit) {
  const templateElement = parent.ownerDocument.createElement("template");
  templateElement.innerHTML = getTemplateMarkup(node);
  let expected = templateElement.content.firstChild;
  let next = cursor;
  while (expected) {
    next = claimStaticNode(expected, next, limit);
    expected = expected.nextSibling;
  }
  return next;
}

function claimArray(parent, values, cursor, limit, owner) {
  let next = cursor;
  for (let index = 0; index < values.length;) {
    const value = values[index];
    if (value === null || value === undefined || typeof value === "boolean") {
      index += 1;
      continue;
    }
    if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
      let text = String(value);
      index += 1;
      while (index < values.length) {
        const adjacent = values[index];
        if (typeof adjacent !== "string" && typeof adjacent !== "number" && typeof adjacent !== "bigint") break;
        text += String(adjacent);
        index += 1;
      }
      next = claimText(text, next, limit);
      continue;
    }
    next = claimValue(parent, value, next, limit, owner);
    index += 1;
  }
  return next;
}

function findDynamicEnd(start, limit) {
  let depth = 0;
  for (let node = start; node && node !== limit; node = node.nextSibling) {
    if (node.nodeType !== 8) continue;
    if (node.data === "swirl:s") depth += 1;
    else if (node.data === "swirl:e" && --depth === 0) return node;
  }
  mismatch("dynamic end marker is missing.");
}

function removeBetween(start, end) {
  for (let node = start.nextSibling; node && node !== end;) {
    const next = node.nextSibling;
    node.parentNode?.removeChild(node);
    node = next;
  }
}

function claimDynamic(parent, marker, start, limit, parentOwner) {
  if (!start || start === limit || start.nodeType !== 8 || start.data !== "swirl:s") {
    mismatch("dynamic start marker is missing.");
  }
  const end = findDynamicEnd(start, limit);
  const regionOwner = createOwner(marker.owner && !marker.owner.disposed ? marker.owner : parentOwner);
  let currentBranchOwner: any;
  let first = true;

  const render = () => {
    const branchOwner = createOwner(regionOwner);
    try {
      const nextValue = first
        ? withVNodeMode(() => runWithOwner(branchOwner, marker.getter))
        : runWithOwner(branchOwner, marker.getter);

      if (first) {
        const next = claimValue(parent, nextValue, start.nextSibling, end, branchOwner);
        if (next !== end) mismatch("dynamic region has unclaimed server nodes.");
        first = false;
      } else {
        removeBetween(start, end);
        if (currentBranchOwner) disposeOwner(currentBranchOwner);
        runWithOwner(branchOwner, () => insert(parent, nextValue, end));
      }
      currentBranchOwner = branchOwner;
    } catch (error) {
      disposeOwner(branchOwner);
      throw error;
    }
  };

  runWithOwner(regionOwner, () => {
    onDestroy(() => {
      if (currentBranchOwner) disposeOwner(currentBranchOwner);
      start.parentNode?.removeChild(start);
      end.parentNode?.removeChild(end);
    });
    $renderEffect(render);
  });
  return end.nextSibling;
}

function claimVNode(value, cursor, limit, parentOwner) {
  const { type, props, namespace } = getVNodeInfo(value);
  if (!cursor || cursor === limit || cursor.nodeType !== 1) mismatch("expected <" + type + ">.");
  if (cursor.localName !== type) mismatch("expected <" + type + "> but found <" + cursor.localName + ">.");
  const namespaceURI = namespace === "svg" ? SVG_NS : HTML_NS;
  if (cursor.namespaceURI !== namespaceURI) mismatch("namespace differs for <" + type + ">.");

  const owner = createOwner(parentOwner ?? getOwner());
  runWithOwner(owner, () => bindProps(cursor, props, namespace));
  const rawHTML = Object.prototype.hasOwnProperty.call(props, "html") ||
    Object.prototype.hasOwnProperty.call(props, "dangerouslySetInnerHTML");

  if (!rawHTML && Object.prototype.hasOwnProperty.call(props, "children")) {
    const children = withVNodeMode(() => runWithOwner(owner, () => props.children));
    const next = Array.isArray(children)
      ? claimArray(cursor, children, cursor.firstChild, null, owner)
      : claimValue(cursor, children, cursor.firstChild, null, owner);
    if (next) mismatch("<" + type + "> has unexpected children.");
  }
  return cursor.nextSibling;
}

function claimValue(parent, value, cursor, limit, owner) {
  if (value === null || value === undefined || typeof value === "boolean") return cursor;
  if (isDynamic(value)) return claimDynamic(parent, value, cursor, limit, owner);
  if (Array.isArray(value)) return claimArray(parent, value, cursor, limit, owner);
  if (isTemplateNode(value)) return claimTemplate(parent, value, cursor, limit);
  if (isVNode(value)) return claimVNode(value, cursor, limit, owner);
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return claimText(value, cursor, limit);
  }
  mismatch("unsupported child value " + Object.prototype.toString.call(value) + ".");
}

/** Mounts a root component and returns an idempotent unmount function. */
export function renderToDOM(component: any, container: Element | DocumentFragment): () => void {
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

/** Claims existing server DOM and attaches reactive bindings without replacing it. */
export function hydrateToDOM(component: any, container: Element | DocumentFragment): () => void {
  if (!container || typeof container.insertBefore !== "function") {
    throw new TypeError("hydrateToDOM() requires a DOM container.");
  }
  const owner = createOwner(null);
  const document = container.ownerDocument || globalThis.document;
  const rootStart = document.createComment("swirl:root:s");
  const rootEnd = document.createComment("swirl:root:e");
  container.insertBefore(rootStart, container.firstChild);
  container.appendChild(rootEnd);

  try {
    const value = runWithOwner(owner, () =>
      withVNodeMode(() => typeof component === "function" ? component() : component)
    );
    const next = Array.isArray(value)
      ? claimArray(container, value, rootStart.nextSibling, rootEnd, owner)
      : claimValue(container, value, rootStart.nextSibling, rootEnd, owner);
    if (next !== rootEnd) mismatch("container has unclaimed nodes.");

    let hydrated = true;
    return () => {
      if (!hydrated) return;
      hydrated = false;
      disposeOwner(owner);
      removeBetween(rootStart, rootEnd);
      rootStart.parentNode?.removeChild(rootStart);
      rootEnd.parentNode?.removeChild(rootEnd);
    };
  } catch (error) {
    disposeOwner(owner);
    // A failed claim must leave the server DOM intact for diagnostics or retry.
    rootStart.parentNode?.removeChild(rootStart);
    rootEnd.parentNode?.removeChild(rootEnd);
    throw error;
  }
}
