import {
  decodeServerFunctionValue, encodeServerFunctionValue,
  ServerFunctionError, SERVER_FUNCTION_PROTOCOL_VERSION
} from "./protocol.js";

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,191}$/;
const DEFAULT_PREFIX = "/_swirl/functions";

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}
function failure(error, options) {
  const known = error instanceof ServerFunctionError;
  const output = new ServerFunctionError(
    options.exposeErrors || known ? String(error?.message || "Server function failed.") : "Server function failed.",
    {
      name: options.exposeErrors || known ? error?.name : "ServerFunctionError",
      code: known ? error.code : "SERVER_FUNCTION_ERROR",
      status: known ? error.status : 500,
      details: known ? error.details : undefined
    }
  );
  return encodeServerFunctionValue(output);
}
function getId(request, prefix) {
  const pathname = new URL(request.url).pathname;
  const base = prefix.replace(/\/$/, "");
  const route = base + "/";
  if (!pathname.startsWith(route)) return undefined;
  const encoded = pathname.slice(route.length);
  if (!encoded || encoded.includes("/")) return undefined;
  let id;
  try { id = decodeURIComponent(encoded); } catch { return undefined; }
  return ID_PATTERN.test(id) ? id : undefined;
}

export function createServerFunctionRegistry(initial: Record<string, any> = {}): any {
  const handlers = new Map();
  for (const [id, handler] of Object.entries(initial)) {
    if (!ID_PATTERN.test(id) || typeof handler !== "function") throw new TypeError("Invalid server-function registration: " + id);
    handlers.set(id, handler);
  }
  return Object.freeze({
    get(id) { return handlers.get(id); },
    has(id) { return handlers.has(id); },
    get ids() { return [...handlers.keys()]; },
    register(id: string, handler: any, options: any = {}) {
      if (!ID_PATTERN.test(id) || typeof handler !== "function") throw new TypeError("Invalid server-function registration.");
      if (handlers.has(id) && options.replace !== true) throw new Error("Server function already registered: " + id);
      handlers.set(id, handler);
      return () => { if (handlers.get(id) === handler) handlers.delete(id); };
    },
    unregister(id) { return handlers.delete(id); }
  });
}

export function createServerFunctionHandler(registry: any, options: any = {}) {
  if (!registry || typeof registry.get !== "function") throw new TypeError("A server-function registry is required.");
  const prefix = options.prefix || DEFAULT_PREFIX;
  const maxBodyBytes = options.maxBodyBytes ?? 1024 * 1024;

  return async function handle(request) {
    if (
      !request ||
      typeof request.url !== "string" ||
      typeof request.method !== "string" ||
      typeof request.text !== "function" ||
      typeof request.headers?.get !== "function"
    ) throw new TypeError("Expected a Fetch-compatible Request.");
    if (request.method !== "POST") {
      const error = new ServerFunctionError("Method not allowed.", { status: 405, code: "SERVER_FUNCTION_METHOD_NOT_ALLOWED" });
      return json({ version: SERVER_FUNCTION_PROTOCOL_VERSION, ok: false, error: failure(error, options) }, 405, { allow: "POST" });
    }

    try {
      const origin = request.headers.get("origin");
      if (origin && options.allowedOrigins) {
        const allowed = Array.isArray(options.allowedOrigins) ? options.allowedOrigins : [options.allowedOrigins];
        if (!allowed.includes(origin)) throw new ServerFunctionError("Origin is not allowed.", { status: 403, code: "SERVER_FUNCTION_ORIGIN_DENIED" });
      }

      const id = getId(request, prefix);
      const handler = id && registry.get(id);
      if (!handler) throw new ServerFunctionError("Server function not found.", { status: 404, code: "SERVER_FUNCTION_NOT_FOUND" });

      const declaredLength = Number(request.headers.get("content-length"));
      if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
        throw new ServerFunctionError("Request body is too large.", { status: 413, code: "SERVER_FUNCTION_BODY_TOO_LARGE" });
      }
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > maxBodyBytes) {
        throw new ServerFunctionError("Request body is too large.", { status: 413, code: "SERVER_FUNCTION_BODY_TOO_LARGE" });
      }

      let payload;
      try { payload = JSON.parse(text); }
      catch { throw new ServerFunctionError("Request body must be valid JSON.", { status: 400, code: "SERVER_FUNCTION_INVALID_JSON" }); }
      if (payload?.version !== SERVER_FUNCTION_PROTOCOL_VERSION) {
        throw new ServerFunctionError("Unsupported protocol version.", { status: 400, code: "SERVER_FUNCTION_PROTOCOL_MISMATCH" });
      }

      const input = decodeServerFunctionValue(payload.input);
      const context = typeof options.context === "function"
        ? await options.context({ id, request, signal: request.signal })
        : options.context;
      const result = await handler(input, { id, request, signal: request.signal, context });
      if (request.signal.aborted) {
        const error = new ServerFunctionError("Request aborted.", { status: 499, code: "SERVER_FUNCTION_ABORTED" });
        return json({ version: SERVER_FUNCTION_PROTOCOL_VERSION, ok: false, error: failure(error, options) }, 499);
      }
      return json({
        version: SERVER_FUNCTION_PROTOCOL_VERSION,
        ok: true,
        value: encodeServerFunctionValue(result)
      });
    } catch (error) {
      const status = error instanceof ServerFunctionError ? error.status : 500;
      return json({ version: SERVER_FUNCTION_PROTOCOL_VERSION, ok: false, error: failure(error, options) }, status);
    }
  };
}

export async function handleServerFunctionRequest(request: Request, registry: any, options: any = {}): Promise<Response> {
  return createServerFunctionHandler(registry, options)(request);
}
