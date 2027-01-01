export type RenderMode = "string" | "stream";

export type Child =
  | Node
  | string
  | number
  | bigint
  | boolean
  | null
  | undefined
  | Child[]
  | DynamicChild;

export interface DynamicChild {
  readonly __swirlDynamic: unique symbol;
}

export type Component<Props = Record<string, unknown>> = (props: Props) => Child;

export declare const PENDING_BOUNDARY: unique symbol;
export declare const ERROR_BOUNDARY: unique symbol;
export declare function dynamic(getter: () => Child): DynamicChild;
export declare function template(markup: string): (document?: Document) => DocumentFragment;
export declare function getTarget(root: ParentNode, path: number[]): Node;
export declare function setText(node: CharacterData, value: unknown | DynamicChild): () => void;
export declare function setAttribute(element: Element, name: string, value: unknown | DynamicChild): () => void;
export declare function setProperty<T extends object, K extends keyof T>(element: T, name: K, value: T[K] | DynamicChild): () => void;
export declare function setStyle(element: HTMLElement | SVGElement, style: string | Record<string, string | number | null> | DynamicChild): () => void;
export declare function setEvent(element: Element, name: string, handler: ((event: Event) => void) | DynamicChild, options?: boolean | AddEventListenerOptions): () => void;
export declare function insert(parent: Node, value: Child, before?: Node | null): () => void;
export declare function mountComponent<Props>(parent: Node, component: Component<Props>, props?: Props, before?: Node | null): () => void;
export declare function Fragment(props: { children?: Child }): Child;
