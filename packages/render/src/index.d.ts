export type RenderMode = "string" | "stream";

export interface VNode {
  readonly __swirlVNode: unique symbol;
  readonly type: string;
  readonly props: Record<string, unknown>;
  readonly namespace: "html" | "svg";
}

export interface TemplateNode {
  readonly __swirlTemplateNode: unique symbol;
  readonly markup: string;
}

export type Child =
  | Node
  | VNode
  | TemplateNode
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
export declare function isVNodeMode(): boolean;
export declare function withVNodeMode<T>(callback: () => T): T;
export declare function bindProps(element: Element, props?: Record<string, unknown>, namespace?: "html" | "svg"): void;
export declare function createVNode(type: string, props?: Record<string, unknown>, namespace?: "html" | "svg"): VNode;
export declare function isVNode(value: unknown): value is VNode;
export declare function getVNodeInfo(value: VNode): { type: string; props: Record<string, unknown>; namespace: "html" | "svg"; owner: unknown };
export declare function isDynamic(value: unknown): value is DynamicChild;
export declare function evaluateDynamic(value: DynamicChild): Child;
export declare function isTemplateNode(value: unknown): value is TemplateNode;
export declare function getTemplateMarkup(value: TemplateNode): string;
export declare function template(markup: string): (document?: Document) => DocumentFragment | TemplateNode;
export declare function getTarget(root: ParentNode, path: number[]): Node;
export declare function setText(node: CharacterData, value: unknown | DynamicChild): () => void;
export declare function setAttribute(element: Element, name: string, value: unknown | DynamicChild): () => void;
export declare function setProperty<T extends object, K extends keyof T>(element: T, name: K, value: T[K] | DynamicChild): () => void;
export declare function setStyle(element: HTMLElement | SVGElement, style: string | Record<string, string | number | null> | DynamicChild): () => void;
export declare function setEvent(element: Element, name: string, handler: ((event: Event) => void) | DynamicChild, options?: boolean | AddEventListenerOptions): () => void;
export declare function insert(parent: Node, value: Child, before?: Node | null): () => void;
export declare function mountComponent<Props>(parent: Node, component: Component<Props>, props?: Props, before?: Node | null): () => void;
export declare function Fragment(props: { children?: Child }): Child;
