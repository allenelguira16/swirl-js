export declare const SERVER_FUNCTION_PROTOCOL_VERSION: 1;
export interface ServerFunctionCallOptions {
  endpoint?: string;
  fetch?: typeof globalThis.fetch;
  headers?: HeadersInit;
  signal?: AbortSignal;
}
export interface ServerFunctionErrorOptions {
  name?: string; code?: string; status?: number; details?: unknown;
}
export declare class ServerFunctionError extends Error {
  readonly code: string; readonly status: number; readonly details?: unknown;
  constructor(message: string, options?: ServerFunctionErrorOptions);
}
export declare function encodeServerFunctionValue(value: unknown): unknown;
export declare function decodeServerFunctionValue<T = unknown>(value: unknown): T;
