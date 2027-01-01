export function normalizePath(path) {
  if (!path || path === "/") return "/";
  const normalized = String(path).replace(/\/+/g, "/").replace(/\/$/, "");
  return normalized || "/";
}

export function toSegments(path) {
  return normalizePath(path).split("/").filter(Boolean);
}

export function joinPaths(parent, child) {
  const base = normalizePath(parent);
  if (!child || child === "/") return base;
  return normalizePath((base === "/" ? "" : base) + "/" + String(child).replace(/^\/+/, ""));
}

function decodeSegment(segment) {
  try { return decodeURIComponent(segment); } catch { return segment; }
}

export function matchPath(pattern, pathname, exact = true) {
  const route = toSegments(pattern);
  const actual = toSegments(pathname);
  const wildcard = route.at(-1) === "*" || route.at(-1) === "*?";
  const requiredWildcard = route.at(-1) === "*";
  const fixedLength = route.length - (wildcard ? 1 : 0);

  if (actual.length < fixedLength) return null;
  if (requiredWildcard && actual.length === fixedLength) return null;
  if (exact && !wildcard && actual.length !== fixedLength) return null;

  const params = Object.create(null);
  for (let index = 0; index < fixedLength; index++) {
    const expected = route[index];
    const found = actual[index];
    if (expected.startsWith(":")) {
      params[expected.slice(1)] = decodeSegment(found);
    } else if (decodeSegment(expected) !== decodeSegment(found)) {
      return null;
    }
  }

  if (wildcard) params["*"] = actual.slice(fixedLength).map(decodeSegment).join("/");
  return params;
}

function rankSegment(segment) {
  if (segment === "*" || segment === "*?") return 0;
  return segment.startsWith(":") ? 1 : 2;
}

function compareSpecificity(left, right) {
  const a = toSegments(left.path);
  const b = toSegments(right.path);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const leftRank = a[i] === undefined ? -1 : rankSegment(a[i]);
    const rightRank = b[i] === undefined ? -1 : rankSegment(b[i]);
    const difference = rightRank - leftRank;
    if (difference) return difference;
  }
  return b.length - a.length;
}

export function compileRoutes(routes) {
  const candidates: any[] = [];
  const visit = (nodes: any[], parentPath: string, ancestors: any[]) => {
    for (const route of nodes ?? []) {
      const pathless = route.path === undefined || route.path === "";
      const fullPath = pathless ? parentPath || "/" : joinPaths(parentPath || "/", route.path);
      const branch = [...ancestors, { route, fullPath }];
      candidates.push({ route, fullPath, path: fullPath, branch });
      visit(route.children, fullPath, branch);
    }
  };
  visit(routes, "/", []);
  candidates.sort(compareSpecificity);
  return candidates;
}

export function findRouteBranch(compiled, pathname) {
  for (const candidate of compiled) {
    const params = matchPath(candidate.fullPath, pathname, true);
    if (params) return { ...candidate, params };
  }
  return null;
}
