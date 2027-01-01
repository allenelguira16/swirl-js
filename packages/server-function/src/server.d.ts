export interface ServerFunctionContext<TContext = unknown> {
  id: string; request: Request; signal: AbortSignal; context: TContext;
}
export type ServerFunctionHandler<Input = unknown, Output = unknown, TContext = unknown> =
  (input: Input, context: ServerFunctionContext<TContext>) => Output | Promise<Output>;
export interface ServerFunctionRegistry {
  readonly ids: readonly string[];
  get(id: string): ServerFunctionHandler | undefined;
  has(id: string): boolean;
  register(id: string, handler: ServerFunctionHandler, options?: { replace?: boolean }): () => void;
  unregister(id: string): boolean;
}
export interface ServerFunctionHandlerOptions<TContext = unknown> {
  prefix?: string; maxBodyBytes?: number; allowedOrigins?: string | readonly string[];
  context?: TContext | ((args: { id: string; request: Request; signal: AbortSignal }) => TContext | Promise<TContext>);
  exposeErrors?: boolean;
}
export declare function createServerFunctionRegistry(initial?: Record<string, ServerFunctionHandler>): ServerFunctionRegistry;
export declare function createServerFunctionHandler<TContext = unknown>(registry: ServerFunctionRegistry, options?: ServerFunctionHandlerOptions<TContext>): (request: Request) => Promise<Response>;
export declare function handleServerFunctionRequest<TContext = unknown>(request: Request, registry: ServerFunctionRegistry, options?: ServerFunctionHandlerOptions<TContext>): Promise<Response>;
