const TAG = "@swirl-js/value";
export const SERVER_FUNCTION_PROTOCOL_VERSION = 1;

export class ServerFunctionError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;
  constructor(message: string, options: any = {}) {
    super(message);
    this.name = options.name || "ServerFunctionError";
    this.code = options.code || "SERVER_FUNCTION_ERROR";
    this.status = options.status || 500;
    if (options.details !== undefined) this.details = options.details;
  }
}

export function encodeServerFunctionValue(value, seen = new WeakSet()) {
  if (value === undefined) return [TAG, "undefined"];
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (Number.isNaN(value)) return [TAG, "number", "NaN"];
    if (value === Infinity) return [TAG, "number", "Infinity"];
    if (value === -Infinity) return [TAG, "number", "-Infinity"];
    if (Object.is(value, -0)) return [TAG, "number", "-0"];
    return value;
  }
  if (typeof value === "bigint") return [TAG, "bigint", value.toString()];
  if (typeof value === "function" || typeof value === "symbol") {
    throw new TypeError("Server function values cannot contain functions or symbols.");
  }
  if (seen.has(value)) throw new TypeError("Server function values cannot contain circular references.");
  seen.add(value);
  try {
    if (value instanceof Date) return [TAG, "date", Number.isNaN(value.getTime()) ? null : value.toISOString()];
    if (value instanceof Map) return [TAG, "map", [...value].map(([k, v]) => [
      encodeServerFunctionValue(k, seen), encodeServerFunctionValue(v, seen)
    ])];
    if (value instanceof Set) return [TAG, "set", [...value].map(v => encodeServerFunctionValue(v, seen))];
    if (value instanceof Error) {
      const error = value as ServerFunctionError;
      return [TAG, "error", {
        name: error.name, message: error.message, code: error.code, status: error.status,
        details: error.details === undefined ? undefined : encodeServerFunctionValue(error.details, seen)
      }];
    }
    if (Array.isArray(value)) return [TAG, "array", value.map(v => encodeServerFunctionValue(v, seen))];
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError("Only plain objects, arrays, Date, BigInt, Map, Set, and Error values are supported.");
    }
    const entries: Array<[string, unknown]> = [];
    for (const key of Object.keys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !("value" in descriptor)) throw new TypeError("Accessor properties cannot cross a server-function boundary.");
      entries.push([key, encodeServerFunctionValue(descriptor.value, seen)]);
    }
    return [TAG, "object", entries];
  } finally {
    seen.delete(value);
  }
}

export function decodeServerFunctionValue(value) {
  if (value === null || typeof value !== "object") return value;
  if (!Array.isArray(value) || value[0] !== TAG) {
    throw new TypeError("Invalid server-function value encoding.");
  }
  const kind = value[1];
  switch (kind) {
    case "undefined": return undefined;
    case "number":
      if (value[2] === "NaN") return NaN;
      if (value[2] === "Infinity") return Infinity;
      if (value[2] === "-Infinity") return -Infinity;
      if (value[2] === "-0") return -0;
      throw new TypeError("Invalid encoded number.");
    case "bigint": return BigInt(value[2]);
    case "date": return value[2] === null ? new Date(NaN) : new Date(value[2]);
    case "array": return value[2].map(decodeServerFunctionValue);
    case "map": return new Map<any, any>(value[2].map(([k, v]) => [decodeServerFunctionValue(k), decodeServerFunctionValue(v)]));
    case "set": return new Set(value[2].map(decodeServerFunctionValue));
    case "object": {
      const result = {};
      for (const [key, item] of value[2]) {
        Object.defineProperty(result, key, {
          value: decodeServerFunctionValue(item), enumerable: true, configurable: true, writable: true
        });
      }
      return result;
    }
    case "error": {
      const item = value[2] || {};
      return new ServerFunctionError(item.message || "Server function failed.", {
        name: item.name, code: item.code, status: item.status,
        details: item.details === undefined ? undefined : decodeServerFunctionValue(item.details)
      });
    }
    default: throw new TypeError("Unknown server-function value tag.");
  }
}
