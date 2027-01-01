# @swirl-js/server-function

Fetch-based RPC transport for Swirl. This package separates client references
from server handler registration.

- `createServerFunction(id)` creates a typed client reference.
- `createServerFunctionRegistry()` creates an allowlisted server registry.
- `createServerFunctionHandler(registry)` returns a Fetch
  `(request) => Response` endpoint handler.
- The default endpoint prefix is `/_swirl/functions`.

The value protocol supports plain objects, arrays, Date, BigInt, Map, Set,
undefined, and Error. It rejects cycles, functions, symbols, accessors, and
unsupported class instances. Unknown server exceptions are redacted by
default. Origin allowlists and request body limits are configurable.

This is a transport foundation only. It does not yet extract `"use server"`
functions, split client/server modules, discover actions, or register Vite
endpoints automatically. No Vynn server-function API was present to port.


## Server endpoint integration

Mount `createServerFunctionHandler(registry)` under the configured endpoint
prefix in the host server or framework adapter. The package intentionally does
not add hidden Vite middleware or register handlers globally. Keep handler
registration in server-only modules and import client references from the
client entry point.
