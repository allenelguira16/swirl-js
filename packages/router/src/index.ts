import { createContext, onDestroy } from "swirl-js";
import { $store } from "@swirl-js/reactivity";
import { dynamic } from "@swirl-js/render";
import { jsx } from "swirl-js/jsx-runtime";

import { createBrowserHistory, createMemoryHistory } from "./history.js";
import { compileRoutes, findRouteBranch, matchPath, normalizePath, toSegments } from "./path.js";

export { createBrowserHistory, createMemoryHistory, compileRoutes, findRouteBranch, matchPath, normalizePath, toSegments };

export const [RouterProvider, useRouter] = createContext<any>();
export const [RouteContextProvider, useRouteContext] = createContext<any>();

export function parseLocation(input = "/") {
  const url = new URL(input, "http://swirl.local");
  return { pathname: normalizePath(url.pathname), search: url.search, hash: url.hash };
}

function serializeLocation(location) {
  return location.pathname + location.search + location.hash;
}

function parseSearch(search) {
  const params = new URLSearchParams(search);
  const result = Object.create(null);
  for (const key of params.keys()) {
    if (Object.prototype.hasOwnProperty.call(result, key)) continue;
    const values = params.getAll(key);
    result[key] = values.length > 1 ? values : values[0];
  }
  return result;
}

function getQueryObject(search) {
  return Object.fromEntries(new URLSearchParams(search));
}

function sameBranch(a, b) {
  return a?.branch?.length === b?.branch?.length &&
    a.branch.every((entry, index) => entry.route === b.branch[index].route);
}

export function createRouter(options: any): any {
  if (!options || !Array.isArray(options.routes)) {
    throw new TypeError("createRouter() expects a routes array.");
  }
  const routes = options.routes;
  const compiled = compileRoutes(routes);
  const ownsHistory = !options.history;
  const history = options.history ??
    (typeof window === "undefined"
      ? createMemoryHistory({ initialEntries: [options.url ?? "/"] })
      : createBrowserHistory(options.url));
  const initialLocation = parseLocation(history.location || options.url || "/");
  const initialMatch = findRouteBranch(compiled, initialLocation.pathname);

  const state = $store({
    location: initialLocation,
    navigation: { status: "idle", location: null },
    match: initialMatch,
    params: initialMatch?.params ?? Object.create(null),
    search: parseSearch(initialLocation.search),
    loaderData: Object.create(null),
    error: undefined
  });

  const locationRef = state.location;
  let disposed = false;
  let revision = 0;
  let controller: AbortController | undefined;

  async function resolveTransition(url) {
    if (disposed) return;
    const id = ++revision;
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    const location = parseLocation(url);
    const match = findRouteBranch(compiled, location.pathname);
    const nextBranch = match?.branch ?? [];
    const changed = !sameBranch(state.match, match);
    const nextSearch = parseSearch(location.search);
    const loaderData = Object.create(null);
    const pending = nextBranch.some(({ route }) =>
      Boolean(route.beforeLoad || route.search || route.component?.preload)
    );

    state.navigation = {
      status: pending ? "pending" : "idle",
      location: pending ? location : null
    };
    state.error = undefined;

    try {
      if (match) {
        for (const entry of nextBranch) {
          if (signal.aborted) return;
          const route = entry.route;
          if (typeof route.component?.preload === "function") {
            await route.component.preload();
          }
          if (route.search) {
            const standard = route.search["~standard"];
            if (!standard || standard.version !== 1 || typeof standard.validate !== "function") {
              throw new TypeError("Route search validator must implement Standard Schema v1.");
            }
            const result = await standard.validate(nextSearch);
            if (result?.issues?.length) {
              const error = new Error(result.issues.map((issue) => issue.message).join("; "));
              error.name = "SearchValidationError";
              (error as Error & { issues: any[] }).issues = result.issues;
              throw error;
            }
            if (result?.value && typeof result.value === "object") {
              Object.assign(nextSearch, result.value);
            }
          }
          if (typeof route.beforeLoad === "function") {
            loaderData[entry.fullPath] = await route.beforeLoad({
              context: options.context,
              location,
              params: match.params,
              search: new URLSearchParams(location.search),
              signal
            });
          }
        }
      }
      if (disposed || id !== revision || signal.aborted) return;
      locationRef.pathname = location.pathname;
      locationRef.search = location.search;
      locationRef.hash = location.hash;
      if (
        typeof window !== "undefined" &&
        navigationRegistrations.at(-1)?.router === router
      ) {
        fallbackLocation.pathname = location.pathname;
        fallbackLocation.search = location.search;
        fallbackLocation.hash = location.hash;
      }
      state.match = match;
      state.params = match?.params ?? Object.create(null);
      state.search = nextSearch;
      state.loaderData = loaderData;
      state.navigation = { status: "idle", location: null };
    } catch (error) {
      if (disposed || id !== revision || signal.aborted) return;
      if (error instanceof RedirectSignal) {
        if (error.replace) history.replace(error.to);
        else history.push(error.to);
        return;
      }
      state.error = error;
      state.navigation = { status: "idle", location: null };
    }
  }

  const stop = history.listen((url) => { void resolveTransition(url); });
  const router = {
    routes,
    context: options.context,
    history,
    state,
    notFound: options.notFound,
    navigate(to) { history.push(to); },
    replace(to) { history.replace(to); },
    dispose() {
      if (disposed) return;
      disposed = true;
      revision += 1;
      controller?.abort();
      stop();
      unregisterLocationNavigation(locationRef, router);
      if (ownsHistory) history.dispose?.();
    }
  };
  registerLocationNavigation(locationRef, router);
  // Initial guards and async search validation use the same path as navigation.
  void resolveTransition(serializeLocation(initialLocation));
  return router;
}

function providerWithLazyChild(Provider, value, renderChild) {
  const props = { value };
  Object.defineProperty(props, "children", {
    enumerable: true,
    get() { return dynamic(renderChild); }
  });
  return jsx(Provider, props);
}

function renderMatchedBranch(router, match, index = 0) {
  const entry = match.branch[index];
  if (!entry) {
    return router.notFound ? jsx(router.notFound, {}) : null;
  }
  const children = index + 1 < match.branch.length
    ? () => renderMatchedBranch(router, match, index + 1)
    : () => null;
  const routeContext = {
    path: entry.fullPath,
    params: match.params,
    search: router.state.search,
    location: router.state.location,
    loaderData: router.state.loaderData,
    router
  };
  return providerWithLazyChild(RouteContextProvider, routeContext, () => {
    const componentProps = {
      params: match.params,
      search: router.state.search,
      location: router.state.location,
      loaderData: router.state.loaderData
    };
    Object.defineProperty(componentProps, "children", {
      enumerable: true,
      get() { return dynamic(children); }
    });
    return jsx(entry.route.component, componentProps);
  });
}

function RouterView(props: any) {
  const router = props.router;
  return dynamic(() => {
    const error = router.state.error;
    if (error) throw error;
    const match = router.state.match;
    if (!match) return router.notFound ? jsx(router.notFound, {}) : null;
    return renderMatchedBranch(router, match);
  });
}

export function Router(props: any) {
  const ownsRouter = !("router" in props);
  const router = ownsRouter ? createRouter(props) : props.router;
  if (ownsRouter) onDestroy(() => router.dispose());
  return providerWithLazyChild(RouterProvider, router, () => jsx(RouterView, { router }));
}

export function RouteOutlet() {
  const router = useRouter();
  return jsx(RouterView, { router });
}

export function Outlet(props: any = {}) {
  return props.children ?? null;
}

export function useLocation() {
  return (useRouter as () => any)().state.location;
}

const fallbackLocation = $store(parseLocation(
  typeof window === "undefined" ? "/" : window.location.pathname + window.location.search + window.location.hash
));
const locationNavigations = new WeakMap<object, any>();
const navigationRegistrations: Array<{ location: any; router: any }> = [];

function registerLocationNavigation(location, router) {
  locationNavigations.set(location, router);
  if (typeof window !== "undefined") {
    navigationRegistrations.push({ location, router });
  }
}

function unregisterLocationNavigation(location, router) {
  if (locationNavigations.get(location) === router) {
    locationNavigations.delete(location);
  }
  const index = navigationRegistrations.findIndex((entry) => entry.router === router);
  if (index >= 0) navigationRegistrations.splice(index, 1);
  const active = navigationRegistrations.at(-1)?.router;
  if (active) {
    const location = active.state.location;
    fallbackLocation.pathname = location.pathname;
    fallbackLocation.search = location.search;
    fallbackLocation.hash = location.hash;
  }
}

if (typeof window !== "undefined") {
  const syncFallbackLocation = () => {
    const next = parseLocation(window.location.href);
    fallbackLocation.pathname = next.pathname;
    fallbackLocation.search = next.search;
    fallbackLocation.hash = next.hash;
  };
  window.addEventListener("popstate", syncFallbackLocation);
  window.addEventListener("hashchange", syncFallbackLocation);
}

export const $location = new Proxy(fallbackLocation, {
  get(target, key) {
    try {
      const location = useRouter().state.location;
      return Reflect.get(location, key, location);
    } catch {
      return Reflect.get(target, key, target);
    }
  },
  set() { throw new TypeError("$location is read-only. Use navigate() or replace()."); },
  deleteProperty() { throw new TypeError("$location is read-only."); }
});

export const $params = new Proxy(Object.create(null), {
  get(_target, key) {
    if (typeof key !== "string") return undefined;
    try { return useRouteContext().params[key]; } catch { return undefined; }
  },
  set() { throw new TypeError("$params is read-only."); },
  deleteProperty() { throw new TypeError("$params is read-only."); }
});

export const $search = new Proxy(Object.create(null), {
  get(_target, key) {
    if (typeof key !== "string") return undefined;
    try { return useRouteContext().search[key]; } catch { return undefined; }
  },
  set(_target, key, value) {
    if (typeof key !== "string") return false;
    const router = useRouter();
    const params = new URLSearchParams(router.state.location.search);
    if (value === undefined) params.delete(key);
    else if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
      params.delete(key);
      for (const item of value) params.append(key, item);
    } else throw new TypeError("Search values must be strings, string arrays, or undefined.");
    const query = params.toString();
    router.navigate(router.state.location.pathname + (query ? "?" + query : "") + router.state.location.hash);
    return true;
  },
  deleteProperty(_target, key) {
    if (typeof key !== "string") return false;
    return Reflect.set(this, key, undefined);
  }
});

function getRouterForLocation(location) {
  const direct = location && locationNavigations.get(location);
  if (direct) return direct;
  if (location === $location) return navigationRegistrations.at(-1)?.router;
  return undefined;
}

function updateFallbackURL(to, method) {
  const base = "http://swirl.local" +
    fallbackLocation.pathname + fallbackLocation.search + fallbackLocation.hash;
  const target = new URL(to, base);
  const next = parseLocation(target.href);
  if (typeof window !== "undefined") {
    if (target.origin !== window.location.origin) {
      window.location.assign(target.href);
      return;
    }
    window.history[method === "replace" ? "replaceState" : "pushState"](null, "", serializeLocation(next));
  }
  fallbackLocation.pathname = next.pathname;
  fallbackLocation.search = next.search;
  fallbackLocation.hash = next.hash;
}

function activeLocation(location?: any) {
  if (location) return location;
  try { return (useRouter as () => any)().state.location; } catch { return $location; }
}

export function currentLocation() {
  return activeLocation();
}

export function navigate(to, location) {
  const current = activeLocation(location);
  const router = getRouterForLocation(current);
  if (router) router.navigate(to);
  else updateFallbackURL(to, "push");
}

export function replace(to, location) {
  const current = activeLocation(location);
  const router = getRouterForLocation(current);
  if (router) router.replace(to);
  else updateFallbackURL(to, "replace");
}

const ROUTER_ORIGIN = "http://swirl.local";
const EXTERNAL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

function resolveHref(href, location, routePath) {
  if (EXTERNAL.test(href)) return href;
  if (href.startsWith("/")) {
    const target = new URL(href, ROUTER_ORIGIN);
    return normalizePath(target.pathname) + target.search + target.hash;
  }
  const base = href.startsWith("?") || href.startsWith("#")
    ? location.pathname + location.search + location.hash
    : normalizePath(routePath).replace(/\/$/, "") + "/";
  const target = new URL(href, ROUTER_ORIGIN + base);
  return normalizePath(target.pathname) + target.search + target.hash;
}

export function isActiveRoute(path: string, location: any = $location, exact = true) {
  if (EXTERNAL.test(path)) return false;
  const target = resolveHref(path, location, location.pathname);
  const targetURL = new URL(target, ROUTER_ORIGIN);
  const params = matchPath(targetURL.pathname, location.pathname, exact);
  return params !== null;
}

export function Link(props: any) {
  const router = useRouter();
  let routePath = router.state.match?.fullPath ?? router.state.location.pathname;
  try { routePath = useRouteContext().path; } catch {}
  const location = router.state.location;
  const href = resolveHref(props.href, location, routePath);
  const active = isActiveRoute(href, location, props.exact ?? true);
  const anchorProps = {
    target: props.target,
    download: props.download,
    children: props.children,
    onClick(event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey || props.download !== undefined ||
          (props.target && props.target.toLowerCase() !== "_self")) return;
      if (EXTERNAL.test(href)) return;
      if (typeof window !== "undefined") {
        const target = new URL(href, window.location.href);
        if (target.origin !== window.location.origin) return;
      }
      event.preventDefault();
      router.navigate(href);
    }
  };
  Object.defineProperties(anchorProps, {
    href: {
      enumerable: true,
      get() {
        return resolveHref(props.href, router.state.location, routePath);
      }
    },
    "aria-current": {
      enumerable: true,
      get() {
        return isActiveRoute(props.href, router.state.location, props.exact ?? true) ? "page" : undefined;
      }
    },
    class: {
      enumerable: true,
      get() {
        const activeNow = isActiveRoute(props.href, router.state.location, props.exact ?? true);
        return ((props.class ?? "") + (activeNow && props.activeClass ? " " + props.activeClass : "")).trim();
      }
    }
  });
  return jsx("a", anchorProps);
}

export class RedirectSignal extends Error {
  readonly to: string;
  readonly status: number;
  readonly replace: boolean;
  constructor(to: string, options: any = {}) {
    super("Redirect to " + to);
    this.name = "RedirectSignal";
    this.to = to;
    this.status = options.status ?? 302;
    this.replace = options.replace ?? true;
  }
}
export function redirect(to: string, options: any = {}) {
  throw new RedirectSignal(to, options);
}
export function isRedirect(error) {
  return error instanceof RedirectSignal;
}

export function toFileRouter() {
  throw new Error("toFileRouter() requires the generated file-route manifest. File routing is not included in this engine milestone.");
}
