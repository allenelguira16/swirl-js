export * from "@swirl-js/reactivity";
export * from "@swirl-js/render";
export * from "@swirl-js/client";

export type PropsWithChildren<T = object> = T & {
  children?: JSX.Element;
};

export type PropsWithRef<T = object> = T & {
  ref: (element: HTMLElement) => void;
};

export type FC<Props = object> = (props: Props) => JSX.Element;

export namespace JSX {
  export type Element =
    | Node
    | string
    | number
    | bigint
    | boolean
    | null
    | undefined
    | Element[]
    | object;

  export interface ElementChildrenAttribute {
    children: object;
  }

  export interface ElementAttributesProperty {
    props: object;
  }

  export interface Attributes {
    key?: string | number;
  }

  export interface IntrinsicAttributes {
    key?: string | number;
  }

  export interface IntrinsicElements {
    [tag: string]: Record<string, unknown> & { children?: Element };
  }
}

export declare function createContext<T>(): readonly [
  (props: { value: T; children?: JSX.Element }) => JSX.Element,
  () => T
];

export declare function Catch(props: {
  fallback?: (error: Error, reset: () => void) => JSX.Element;
  children?: JSX.Element;
}): JSX.Element;

export declare function Await(props: {
  fallback?: JSX.Element;
  suspense?: boolean;
  children?: JSX.Element;
}): JSX.Element;

export declare function lazy<Props>(
  loader: () => Promise<{ default: (props: Props) => JSX.Element }>
): (props: Props) => JSX.Element;

export declare function Portal<E extends Element>(props: {
  mount: E;
  children?: JSX.Element;
}): null;
