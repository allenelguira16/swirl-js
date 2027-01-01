declare const REACTIVE_REF: unique symbol;

export declare class NotReadyError extends Error {
  readonly promise: Promise<unknown>;
}

export declare class PendingReadError extends NotReadyError {
  readonly promise: Promise<unknown>;
}

type ReactiveRef<T> = { readonly [REACTIVE_REF]: T };

export interface State<T> extends ReactiveRef<T> {
  value: T;
  readonly pending: boolean;
}

export interface Computed<T> extends ReactiveRef<T> {
  readonly value: T;
  readonly pending: boolean;
}

export interface ComputedOptions<T> {
  equals?: false | ((previous: T, next: T) => boolean);
}

type StoreArrayValue<T> = T extends ReactiveRef<unknown> ? T : StoreValue<T>;
type StoreCollectionValue<T> = T extends ReactiveRef<unknown> ? T : StoreValue<T>;

export type StoreValue<T> =
  T extends ReactiveRef<infer Value>
    ? Value
    : T extends Function | Date | Error | RegExp | PromiseLike<unknown>
      ? T
      : T extends Map<infer Key, infer Value>
        ? Map<Key, StoreCollectionValue<Value>>
        : T extends ReadonlyMap<infer Key, infer Value>
          ? ReadonlyMap<Key, StoreCollectionValue<Value>>
          : T extends Set<infer Value>
            ? Set<StoreCollectionValue<Value>>
            : T extends ReadonlySet<infer Value>
              ? ReadonlySet<StoreCollectionValue<Value>>
              : T extends WeakMap<infer Key extends object, infer Value>
                ? WeakMap<Key, Value>
                : T extends WeakSet<infer Value extends object>
                  ? WeakSet<Value>
                  : T extends readonly unknown[]
                    ? { [Key in keyof T]: StoreArrayValue<T[Key]> }
                    : T extends object
                      ? { [Key in keyof T]: StoreValue<T[Key]> }
                      : T;

export type Store<T extends object> = StoreValue<T>;
export type Async<T> = State<T>;

export interface Owner {
  readonly kind: "owner";
  readonly parent: Owner | null;
  readonly children: Set<Owner>;
  readonly cleanups: Set<() => void>;
  readonly context: Map<string | symbol, unknown>;
  readonly identity: boolean;
  disposed: boolean;
}

export interface OwnerOptions {
  identity?: boolean;
  server?: boolean;
}

export type ResourceGetter<T> =
  (signal: AbortSignal) => T | PromiseLike<T> | Generator<unknown, T, unknown>;

export declare function $state<T>(initializer: ResourceGetter<T>): State<T>;
export declare function $state<T>(initialValue: PromiseLike<T>): State<T | undefined>;
export declare function $state<T>(initialValue: T): State<T>;
export declare function $state<T = undefined>(): State<T | undefined>;

export declare function $store<T extends object>(
  initializer: ResourceGetter<T>
): Store<T>;
export declare function $store<T extends object>(
  initialValue: T
): Store<T>;

export declare function $computed<T>(
  compute: ResourceGetter<T>,
  options?: ComputedOptions<T>
): Computed<T>;

export declare function $effect(
  compute: () => void | (() => void)
): () => void;

export declare function $renderEffect(
  compute: () => void | (() => void)
): () => void;

export declare function isPending(value: unknown): boolean;
export declare function resolve<T>(value: State<T> | Computed<T> | PromiseLike<T> | (() => T) | T): Promise<T>;

export declare function batch<T>(callback: () => T): T;
export declare const transaction: typeof batch;
export declare function untrack<T>(callback: () => T): T;
export declare function flushSync(): void;

export declare function createOwner(parent?: Owner | null, options?: OwnerOptions): Owner;
export declare function getOwner(): Owner | null | undefined;
export declare function captureOwner(): Owner | null | undefined;
export declare function bindOwner<Args extends unknown[], Result>(callback: (...args: Args) => Result): (...args: Args) => Result;
export declare function runWithOwner<T>(owner: Owner | null | undefined, callback: () => T): T;
export declare function disposeOwner(owner: Owner | null | undefined): void;
export declare function createRoot<T>(callback: (dispose: () => void) => T): T;

export declare function onMount(callback: () => void | (() => void)): () => void;
export declare function onDestroy(cleanup: () => void): () => void;
export declare function setOwnerContext<T>(key: symbol, value: T): void;
export declare function getOwnerContext<T>(key: symbol): T | undefined;
