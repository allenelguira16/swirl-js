import type { ServerFunctionCallOptions } from "./protocol.js";
export declare function invokeServerFunction<Input, Output = unknown>(id: string, input: Input, options?: ServerFunctionCallOptions): Promise<Output>;
export interface ServerFunctionReference<Input, Output> {
  (input: Input, options?: ServerFunctionCallOptions): Promise<Output>;
  readonly id: string;
  invoke(input: Input, options?: ServerFunctionCallOptions): Promise<Output>;
}
export declare function createServerFunction<Input, Output = unknown>(id: string, defaults?: ServerFunctionCallOptions): ServerFunctionReference<Input, Output>;
