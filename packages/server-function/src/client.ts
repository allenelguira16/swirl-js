import {
  decodeServerFunctionValue, encodeServerFunctionValue,
  ServerFunctionError, SERVER_FUNCTION_PROTOCOL_VERSION
} from "./protocol.js";

export async function invokeServerFunction(id: string, input: unknown, options: any = {}): Promise<any> {
  if (typeof id !== "string" || !id.trim()) throw new TypeError("A server function id is required.");
  const fetcher = options.fetch ?? globalThis.fetch;
  if (typeof fetcher !== "function") throw new Error("Fetch is unavailable in this runtime.");
  const endpoint = String(options.endpoint || "/_swirl/functions").replace(/\/$/, "");
  const headers = new Headers(options.headers || {});
  headers.set("accept", "application/json");
  headers.set("content-type", "application/json");

  const response = await fetcher(endpoint + "/" + encodeURIComponent(id), {
    method: "POST", headers,
    body: JSON.stringify({ version: SERVER_FUNCTION_PROTOCOL_VERSION, input: encodeServerFunctionValue(input) }),
    signal: options.signal
  });

  let body;
  try { body = JSON.parse(await response.text()); }
  catch {
    throw new ServerFunctionError("The server-function endpoint returned invalid JSON.", {
      status: response.status || 502, code: "SERVER_FUNCTION_INVALID_RESPONSE"
    });
  }
  if (body?.version !== SERVER_FUNCTION_PROTOCOL_VERSION) {
    throw new ServerFunctionError("Server-function protocol version mismatch.", {
      status: 502, code: "SERVER_FUNCTION_PROTOCOL_MISMATCH"
    });
  }
  if (!response.ok || body.ok !== true) {
    const error = body.error ? decodeServerFunctionValue(body.error) : null;
    if (error instanceof Error) {
      (error as Error & { status?: number }).status = response.status || (error as any).status;
      throw error;
    }
    throw new ServerFunctionError("Server function failed with HTTP " + response.status + ".", {
      status: response.status || 500, code: "SERVER_FUNCTION_HTTP_ERROR"
    });
  }
  return decodeServerFunctionValue(body.value);
}

export function createServerFunction(id: string, defaults: any = {}): any {
  if (typeof id !== "string" || !id.trim()) throw new TypeError("A server function id is required.");
  const reference = (input, options = {}) => invokeServerFunction(id, input, { ...defaults, ...options });
  Object.defineProperties(reference, {
    id: { value: id, enumerable: true },
    invoke: { value: reference }
  });
  return reference;
}
