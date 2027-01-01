import { createOwner, disposeOwner, getOwnerContext, runWithOwner } from "@swirl-js/reactivity";
import {
  ERROR_BOUNDARY,
  PENDING_BOUNDARY,
  evaluateDynamic,
  getTemplateMarkup,
  getVNodeInfo,
  isDynamic,
  isTemplateNode,
  isVNode,
  withVNodeMode
} from "@swirl-js/render";

class RetryRender {
  readonly waitFor: Promise<unknown>;
  constructor(waitFor: Promise<unknown>) { this.waitFor = waitFor; }
}

const VOID_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr"
]);
const BOOLEAN_ATTRIBUTES = new Set([
  "allowfullscreen", "async", "autofocus", "autoplay", "checked", "controls",
  "default", "defer", "disabled", "formnovalidate", "hidden", "inert",
  "ismap", "itemscope", "loop", "multiple", "muted", "nomodule", "novalidate",
  "open", "playsinline", "readonly", "required", "reversed", "selected"
]);
const SVG_ATTRIBUTES = new Map([
  ["alignmentBaseline", "alignment-baseline"], ["baselineShift", "baseline-shift"],
  ["clipPath", "clip-path"], ["clipRule", "clip-rule"],
  ["colorInterpolation", "color-interpolation"],
  ["colorInterpolationFilters", "color-interpolation-filters"],
  ["dominantBaseline", "dominant-baseline"], ["fillOpacity", "fill-opacity"],
  ["fillRule", "fill-rule"], ["floodColor", "flood-color"],
  ["floodOpacity", "flood-opacity"], ["fontFamily", "font-family"],
  ["fontSize", "font-size"], ["fontWeight", "font-weight"],
  ["letterSpacing", "letter-spacing"], ["markerEnd", "marker-end"],
  ["markerMid", "marker-mid"], ["markerStart", "marker-start"],
  ["strokeDasharray", "stroke-dasharray"], ["strokeDashoffset", "stroke-dashoffset"],
  ["strokeLinecap", "stroke-linecap"], ["strokeLinejoin", "stroke-linejoin"],
  ["strokeMiterlimit", "stroke-miterlimit"], ["strokeOpacity", "stroke-opacity"],
  ["strokeWidth", "stroke-width"], ["textAnchor", "text-anchor"],
  ["textDecoration", "text-decoration"], ["vectorEffect", "vector-effect"]
]);
const UNITLESS_STYLES = new Set([
  "animationIterationCount", "borderImageOutset", "borderImageSlice",
  "borderImageWidth", "boxFlex", "boxFlexGroup", "boxOrdinalGroup",
  "columnCount", "columns", "flex", "flexGrow", "flexPositive", "flexShrink",
  "flexNegative", "flexOrder", "gridArea", "gridColumn", "gridColumnEnd",
  "gridColumnSpan", "gridColumnStart", "gridRow", "gridRowEnd", "gridRowSpan",
  "gridRowStart", "fontWeight", "lineClamp", "lineHeight", "opacity", "order",
  "orphans", "tabSize", "widows", "zIndex", "zoom"
]);

function escapeText(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeAttribute(value) {
  return escapeText(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function toKebabCase(value) {
  return value.startsWith("--") ? value : value.replace(/[A-Z]/g, (match) => "-" + match.toLowerCase());
}
function styleToString(style) {
  if (typeof style === "string") return style;
  if (!style || typeof style !== "object") return "";
  const declarations: string[] = [];
  for (const [key, value] of Object.entries(style)) {
    if (value === null || value === undefined || value === false || value === "") continue;
    const cssName = toKebabCase(key);
    const cssValue = typeof value === "number" && value !== 0 &&
      !UNITLESS_STYLES.has(key) && !key.startsWith("--")
        ? value + "px" : String(value);
    declarations.push(cssName + ":" + cssValue);
  }
  return declarations.join(";");
}
function getBoundary(owner, key) {
  if (!owner || owner.disposed) return undefined;
  return runWithOwner(owner, () => getOwnerContext(key));
}
function routeError(error, owner) {
  if (error && error.promise && typeof error.promise.then === "function") {
    const boundary = getBoundary(owner, PENDING_BOUNDARY);
    if (typeof boundary === "function") boundary(error);
    throw new RetryRender(error.promise);
  }
  const boundary = getBoundary(owner, ERROR_BOUNDARY);
  if (typeof boundary === "function") {
    boundary(error instanceof Error ? error : new Error(String(error)));
    throw new RetryRender(Promise.resolve());
  }
  throw error;
}
async function resolveRaw(input, owner) {
  let value = input;
  let currentOwner = owner;
  while (true) {
    try {
      if (isDynamic(value)) {
        currentOwner = value.owner ?? currentOwner;
        value = withVNodeMode(() => evaluateDynamic(value));
        continue;
      }
      if (value !== null && (typeof value === "object" || typeof value === "function") &&
          typeof value.then === "function") {
        value = await value;
        continue;
      }
      return value;
    } catch (error) {
      routeError(error, currentOwner);
    }
  }
}
async function readProp(props, key, owner) {
  try {
    return await withVNodeMode(() => resolveRaw(props[key], owner));
  } catch (error) {
    routeError(error, owner);
  }
}
function attributeName(name, namespace) {
  if (name === "className") return "class";
  if (name === "htmlFor") return "for";
  return namespace === "svg" ? SVG_ATTRIBUTES.get(name) || name : name;
}
async function serializeVNode(value, state) {
  const { type, props, namespace, owner } = getVNodeInfo(value);
  let attributes = "";
  let rawHTML;
  let children;

  for (const name of Object.keys(props || {})) {
    if (name === "children" || name === "key" || name === "ref" ||
        name === "html" || name === "style" || name === "dangerouslySetInnerHTML" ||
        name === "suppressHydrationWarning" || /^on[A-Z]/.test(name)) continue;
    const property = await readProp(props, name, owner);
    if (property === null || property === undefined || property === false) continue;
    const outputName = attributeName(name, namespace);
    if (BOOLEAN_ATTRIBUTES.has(outputName.toLowerCase())) {
      if (property === true) attributes += " " + outputName + '=""';
      continue;
    }
    attributes += " " + outputName + '="' + escapeAttribute(property) + '"';
  }

  if (Object.prototype.hasOwnProperty.call(props || {}, "style")) {
    const style = await readProp(props, "style", owner);
    const styleText = styleToString(style);
    if (styleText) attributes += ' style="' + escapeAttribute(styleText) + '"';
  }

  if (Object.prototype.hasOwnProperty.call(props || {}, "html")) {
    rawHTML = await readProp(props, "html", owner);
  } else if (props && props.dangerouslySetInnerHTML) {
    const dangerous = await readProp(props, "dangerouslySetInnerHTML", owner);
    rawHTML = dangerous?.__html;
  } else if (Object.prototype.hasOwnProperty.call(props || {}, "children")) {
    children = await readProp(props, "children", owner);
  }

  if (VOID_ELEMENTS.has(type)) return "<" + type + attributes + ">";
  const body = rawHTML !== undefined
    ? (rawHTML == null ? "" : String(rawHTML))
    : await serializeValue(children, state);
  return "<" + type + attributes + ">" + body + "</" + type + ">";
}
async function serializeValue(input, state) {
  if (isDynamic(input)) {
    const dynamicValue = await resolveRaw(input, state.owner);
    return "<!--swirl:s-->" + await serializeValue(dynamicValue, state) + "<!--swirl:e-->";
  }
  const value = await resolveRaw(input, state.owner);
  if (value === null || value === undefined || typeof value === "boolean") return "";
  if (Array.isArray(value)) {
    const output: string[] = [];
    for (const child of value) output.push(await serializeValue(child, state));
    return output.join("");
  }
  if (isTemplateNode(value)) return getTemplateMarkup(value);
  if (isVNode(value)) return serializeVNode(value, state);
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return escapeText(value);
  }
  throw new TypeError("A Swirl server child must be text, a VNode, a template, an array, or an empty value.");
}

/** Renders compiled JSX to HTML, awaiting pending resources without rerunning the root component. */
export async function renderToString(component, props = {}) {
  if (component === undefined) throw new TypeError("renderToString() expects a component or child value.");
  const owner = createOwner(null, { server: true });
  try {
    const value = runWithOwner(owner, () => withVNodeMode(() => typeof component === "function" ? component(props) : component));
    const state = { owner };
    while (true) {
      try {
        return await serializeValue(value, state);
      } catch (error) {
        if (!(error instanceof RetryRender)) throw error;
        try { await error.waitFor; } catch { /* Retry so the current resource error reaches Catch. */ }
        await Promise.resolve();
        await Promise.resolve();
      }
    }
  } finally {
    disposeOwner(owner);
  }
}
