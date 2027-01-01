import type { JSX } from "swirl-js";

export type Location = { pathname: string; search: string; hash: string };
export type RouteParams = Readonly<Record<string, string | undefined>>;
export type StandardSchemaIssue = { readonly message: string; readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] };
export type StandardSchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: readonly StandardSchemaIssue[]; readonly value?: undefined };
export type StandardSchemaV1<Input = unknown, Output = Input> = {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>;
    readonly types?: { readonly input: Input; readonly output: Output };
  };
};
export type BeforeLoadContext<TContext = undefined> = {
  context: TContext;
  location: Location;
  params: RouteParams;
  search: URLSearchParams;
  signal: AbortSignal;
};
export type Route<TContext = undefined> = {
  path: string;
  component: (props: { children?: JSX.Element; [key: string]: unknown }) => JSX.Element;
  beforeLoad?: (context: BeforeLoadContext<TContext>) => unknown;
  search?: StandardSchemaV1;
  children?: Route<TContext>[];
};
export type RouterNavigationStatus = "idle" | "pending";
export type RouterNavigationState = { status: RouterNavigationStatus; location: Location | null };
export type RouterState<TContext = undefined> = {
  location: Location;
  navigation: RouterNavigationState;
  match: { route: Route<TContext>; fullPath: string; branch: Array<{ route: Route<TContext>; fullPath: string }>; params: RouteParams } | null;
  params: RouteParams;
  search: Record<string, unknown>;
  loaderData: Record<string, unknown>;
  error: unknown;
};
export type RouterOptions<TContext = undefined> = {
  routes: Route<TContext>[];
  url?: string;
  context?: TContext;
  history?: RouterHistory;
  notFound?: (props: { children?: JSX.Element }) => JSX.Element;
  scrollRestoration?: boolean;
};
export type HistoryListener = (location: string) => void;
export type RouterHistory = {
  readonly location: string;
  push(to: string): void;
  replace(to: string): void;
  listen(listener: HistoryListener): () => void;
  dispose?(): void;
};
export type MemoryHistoryOptions = { initialEntries?: string[]; initialIndex?: number };
export type MemoryHistory = RouterHistory & {
  readonly entries: readonly string[];
  readonly index: number;
  go(delta: number): void;
  back(): void;
  forward(): void;
};
export interface RouterInstance<TContext = undefined> {
  readonly routes: Route<TContext>[];
  readonly context: TContext;
  readonly history: RouterHistory;
  readonly state: RouterState<TContext>;
  readonly notFound?: RouterOptions<TContext>["notFound"];
  navigate(to: string): void;
  replace(to: string): void;
  dispose(): void;
}
export declare function createMemoryHistory(options?: MemoryHistoryOptions): MemoryHistory;
export declare function createBrowserHistory(initialUrl?: string): RouterHistory;
export declare function createRouter<TContext = undefined>(options: RouterOptions<TContext>): RouterInstance<TContext>;
export declare function Router<TContext = undefined>(props: ({ router: RouterInstance<TContext> } | RouterOptions<TContext>)): JSX.Element;
export declare function RouteOutlet(): JSX.Element;
export declare function Outlet(props?: { children?: JSX.Element }): JSX.Element;
export declare function useRouter<TContext = unknown>(): RouterInstance<TContext>;
export declare function useLocation(): Location;
export declare function currentLocation(): Location;
export declare const $location: Readonly<Location>;
export declare const $params: RouteParams;
export declare const $search: Record<string, string | string[] | undefined>;
export declare function navigate(to: string, location?: Location): void;
export declare function replace(to: string, location?: Location): void;
export declare function isActiveRoute(path: string, location?: Location, exact?: boolean): boolean;
export declare function Link(props: {
  href: string;
  activeClass?: string;
  class?: string;
  exact?: boolean;
  target?: string;
  download?: boolean | string;
  children?: JSX.Element;
}): JSX.Element;
export declare class RedirectSignal extends Error {
  readonly to: string;
  readonly status: 301 | 302 | 303 | 307 | 308;
  readonly replace: boolean;
}
export declare function redirect(to: string, options?: { status?: 301 | 302 | 303 | 307 | 308; replace?: boolean }): never;
export declare function isRedirect(error: unknown): error is RedirectSignal;
export declare function toFileRouter(): never;
export declare function normalizePath(path: string): string;
export declare function toSegments(path: string): string[];
export declare function joinPaths(parent: string, child: string): string;
export declare function matchPath(pattern: string, pathname: string, exact?: boolean): RouteParams | null;
