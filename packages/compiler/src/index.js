import { parseSync, visitorKeys } from "oxc-parser";

function inferLanguage(filename) {
  if (filename.endsWith(".tsx")) return "tsx";
  if (filename.endsWith(".ts")) return "ts";
  if (filename.endsWith(".jsx")) return "jsx";
  return "js";
}

function isNode(value) {
  return !!value && typeof value === "object" &&
    typeof value.type === "string" &&
    typeof value.start === "number" &&
    typeof value.end === "number";
}

function childrenOf(node) {
  const keys = visitorKeys[node.type];
  if (keys) return keys.flatMap((key) => {
    const value = node[key];
    if (Array.isArray(value)) return value.filter(isNode);
    return isNode(value) ? [value] : [];
  });

  const result = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "loc" || key === "range" || key === "comments" || key === "tokens") continue;
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) result.push(item);
    } else if (isNode(value)) {
      result.push(value);
    }
  }
  return result;
}

function collectJSXRoots(node, output = []) {
  if (!isNode(node)) return output;
  if (node.type === "JSXElement" || node.type === "JSXFragment") {
    output.push(node);
    return output;
  }
  for (const child of childrenOf(node)) collectJSXRoots(child, output);
  return output;
}

function applyEdits(source, start, end, edits) {
  const ordered = [...edits].sort((left, right) => right.start - left.start);
  let result = source.slice(start, end);
  for (const edit of ordered) {
    const localStart = edit.start - start;
    const localEnd = edit.end - start;
    result = result.slice(0, localStart) + edit.content + result.slice(localEnd);
  }
  return result;
}

function normalizeJSXText(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const normalized = [];

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index].replace(/\t/g, " ");
    if (index > 0) line = line.replace(/^\s+/, "");
    if (index < lines.length - 1) line = line.replace(/\s+$/, "");
    if (line.length > 0) normalized.push(line);
  }

  return normalized.join(" ");
}

function identifierName(node) {
  if (!node) return "";
  if (node.type === "JSXIdentifier") return node.name;
  if (node.type === "JSXMemberExpression") {
    return identifierName(node.object) + "." + identifierName(node.property);
  }
  if (node.type === "JSXNamespacedName") {
    return identifierName(node.namespace) + ":" + identifierName(node.name);
  }
  return "";
}

function expressionName(node) {
  if (node?.type === "JSXIdentifier") return node.name;
  if (node?.type === "JSXMemberExpression") {
    return expressionName(node.object) + "." + expressionName(node.property);
  }
  return "";
}

function propertyName(name) {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
}

function isIntrinsicName(name) {
  return /^[a-z]/.test(name) || name.includes("-") || name.includes(":");
}

function createCompiler(source, filename, options) {
  const jsxAlias = freshIdentifier(source, "_jsx");
  const fragmentAlias = freshIdentifier(source, "_Fragment");
  const dynamicAlias = freshIdentifier(source, "_dynamic");

  function expression(node, namespace) {
    const roots = collectJSXRoots(node);
    const edits = roots.map((root) => ({
      start: root.start,
      end: root.end,
      content: compileJSX(root, namespace)
    }));
    return applyEdits(source, node.start, node.end, edits);
  }

  function childrenExpression(children, namespace) {
    const output = [];

    for (const child of children || []) {
      if (child.type === "JSXText") {
        const raw = typeof child.value === "string"
          ? child.value
          : source.slice(child.start, child.end);
        const value = normalizeJSXText(raw);
        if (value.length > 0) output.push(JSON.stringify(value));
      } else if (child.type === "JSXExpressionContainer") {
        const expr = child.expression;
        if (!expr || expr.type === "JSXEmptyExpression") continue;
        output.push(dynamicAlias + "(() => (" + expression(expr, namespace) + "))");
      } else if (child.type === "JSXSpreadChild") {
        output.push(dynamicAlias + "(() => (" + expression(child.expression, namespace) + "))");
      } else if (child.type === "JSXElement" || child.type === "JSXFragment") {
        output.push(compileJSX(child, namespace));
      } else {
        throw new Error(filename + ": Unsupported JSX child node " + child.type + ".");
      }
    }

    if (output.length === 0) return "[]";
    return output.length === 1 ? "[" + output[0] + "]" : "[" + output.join(", ") + "]";
  }

  function lazyChildrenProperty(children, namespace) {
    return "get children() { " +
      "const value = " + childrenExpression(children, namespace) + "; " +
      "Object.defineProperty(this, \"children\", { value, enumerable: true, configurable: true }); " +
      "return value; }";
  }

  function attributeValue(attribute, namespace) {
    if (attribute.value === null) return "true";

    const value = attribute.value;
    if (value.type === "Literal") return JSON.stringify(value.value);

    if (value.type === "JSXExpressionContainer") {
      if (!value.expression || value.expression.type === "JSXEmptyExpression") return "undefined";
      return expression(value.expression, namespace);
    }

    if (value.type === "JSXElement" || value.type === "JSXFragment") {
      return compileJSX(value, namespace);
    }

    return source.slice(value.start, value.end);
  }

  function compileJSX(node, inheritedNamespace = "html") {
    if (node.type === "JSXFragment") {
      const childProps = lazyChildrenProperty(node.children, inheritedNamespace);
      return jsxAlias + "(" + fragmentAlias + ", { " + childProps + " })";
    }

    const opening = node.openingElement;
    const rawName = identifierName(opening.name);
    const intrinsic = opening.name.type !== "JSXMemberExpression" &&
      (opening.name.type === "JSXNamespacedName" || isIntrinsicName(rawName));
    const tag = intrinsic ? JSON.stringify(rawName) : expressionName(opening.name);
    if (!tag) throw new Error(filename + ": Unsupported JSX element name.");

    // foreignObject itself belongs to the SVG inheritedNamespace, but its descendants
    // switch back to HTML. Namespace of a node and its children are distinct.
    const elementNamespace = rawName === "svg" ? "svg" : inheritedNamespace;
    const childNamespace = rawName === "foreignObject" && elementNamespace === "svg"
      ? "html"
      : elementNamespace;

    const properties = [];
    for (const attribute of opening.attributes || []) {
      if (attribute.type === "JSXSpreadAttribute") {
        properties.push("..." + expression(attribute.argument, inheritedNamespace));
        continue;
      }

      const name = identifierName(attribute.name);
      if (!name) throw new Error(filename + ": Unsupported JSX attribute name.");

      if (name === "children") {
        throw new Error(filename + ": The children prop cannot be combined with nested JSX children.");
      }

      const key = propertyName(name);
      if (attribute.value?.type === "JSXExpressionContainer") {
        const expressionNode = attribute.value.expression;
        if (expressionNode?.type === "JSXEmptyExpression") continue;
        properties.push(
          "get " + key + "() { return (" + expression(expressionNode, inheritedNamespace) + "); }"
        );
      } else {
        properties.push(key + ": " + attributeValue(attribute, inheritedNamespace));
      }
    }

    if (node.children?.length) {
      properties.push(lazyChildrenProperty(node.children, childNamespace));
    }

    const namespaceArgument = intrinsic && elementNamespace === "svg" ? ", \"svg\"" : "";
    return jsxAlias + "(" + tag + ", { " + properties.join(", ") + " }" + namespaceArgument + ")";
  }

  return {
    compileJSX,
    jsxAlias,
    fragmentAlias,
    dynamicAlias
  };
}

function freshIdentifier(source, base) {
  let name = base;
  let index = 0;
  while (new RegExp("\\b" + name.replace(/[$]/g, "\\$") + "\\b").test(source)) {
    index += 1;
    name = base + index;
  }
  return name;
}

function findDirectiveEnd(source, program) {
  let end = 0;
  for (const statement of program.body || []) {
    if (statement.type !== "ExpressionStatement" ||
      statement.expression?.type !== "Literal" ||
      typeof statement.expression.value !== "string") break;
    end = statement.end;
  }
  if (end > 0 && source[end] !== "\n") return end;
  return end;
}

/**
 * Parse and compile TSX/JSX into direct JSX runtime calls.
 *
 * Components receive lazy children. Intrinsic nodes are instantiated once,
 * while child expressions and dynamic props are represented as tracked
 * runtime bindings. The current compiler milestone supports standard
 * intrinsic tags, component calls, fragments, text, expression children,
 * boolean attributes, spreads, and SVG namespaces.
 */
export function compile(source, filename = "module.tsx", options = {}) {
  if (typeof source !== "string") throw new TypeError("compile() expects source text.");

  const parsed = parseSync(filename, source, {
    lang: options.lang || inferLanguage(filename),
    sourceType: options.sourceType || "module",
    astType: "ts",
    preserveParens: false,
    range: true,
    showSemanticErrors: false
  });

  const fatal = (parsed.errors || []).filter((error) => error.severity === "Error");
  if (fatal.length > 0) {
    const message = fatal.map((error) => {
      const label = error.labels?.[0];
      if (!label) return error.message;
      const prefix = source.slice(0, label.start);
      const line = prefix.split("\n").length;
      const column = label.start - prefix.lastIndexOf("\n");
      return line + ":" + column + ": " + error.message;
    }).join("\n");
    throw new Error("Swirl could not parse " + filename + ":\n" + message);
  }

  const roots = collectJSXRoots(parsed.program);
  if (roots.length === 0) {
    return {
      code: source,
      map: null,
      ir: { templates: 0, bindings: 0, components: 0, regions: 0 },
      changed: false
    };
  }

  const state = createCompiler(source, filename, options);
  const edits = roots.map((node) => ({
    start: node.start,
    end: node.end,
    content: state.compileJSX(node)
  }));

  let code = applyEdits(source, 0, source.length, edits);
  const directiveEnd = findDirectiveEnd(source, parsed.program);
  const importSource = "import { jsx as " + state.jsxAlias +
    ", Fragment as " + state.fragmentAlias +
    ", dynamic as " + state.dynamicAlias +
    " } from \"swirl-js/jsx-runtime\";\n";

  code = code.slice(0, directiveEnd) + (directiveEnd > 0 ? "\n" : "") +
    importSource + code.slice(directiveEnd);

  return {
    code,
    map: null,
    ir: {
      templates: 0,
      bindings: countOccurrences(code, state.dynamicAlias + "("),
      components: 0,
      regions: 0
    },
    changed: true
  };
}

function countOccurrences(source, search) {
  let count = 0;
  let position = 0;
  while ((position = source.indexOf(search, position)) !== -1) {
    count += 1;
    position += search.length;
  }
  return count;
}

export function transformSwirlOxc(source, filename = "module.tsx", options = {}) {
  return compile(source, filename, options).code;
}

export function analyze(source, filename = "module.tsx", options = {}) {
  const parsed = parseSync(filename, source, {
    lang: options.lang || inferLanguage(filename),
    sourceType: options.sourceType || "module",
    astType: "ts",
    preserveParens: false,
    range: true,
    showSemanticErrors: false
  });

  const roots = collectJSXRoots(parsed.program);
  return {
    filename,
    hasJSX: roots.length > 0,
    jsxNodes: roots.length,
    parseErrors: (parsed.errors || []).map((error) => ({
      severity: error.severity,
      message: error.message,
      labels: error.labels || []
    }))
  };
}
