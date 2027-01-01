# Vynn API compatibility target

Swirl keeps Vynn's public API shape as the compatibility target. The table
distinguishes working behavior from remaining production milestones.

| Vynn API | Swirl package | Current status |
| --- | --- | --- |
| $state and State | swirl-js, @swirl-js/reactivity | Sync values, Promise-backed values, abortable getters, generator getters, writable resource state |
| $store and Store | swirl-js, @swirl-js/reactivity | Deep object/array/Map/Set stores, ref unwrapping on object properties, async resource initializer |
| $computed and Computed | swirl-js, @swirl-js/reactivity | Cached sync/async/generator derivations, AbortSignal cancellation, equality options |
| $effect and $renderEffect | swirl-js, @swirl-js/reactivity | Fine-grained dependency collection and owner cleanup |
| batch, transaction, untrack | swirl-js, @swirl-js/reactivity | Implemented |
| isPending and resolve | swirl-js, @swirl-js/reactivity | Supports state, computed resources, and resource-backed stores |
| onMount and onDestroy | swirl-js, @swirl-js/reactivity | Owner-scoped lifecycle; server owners suppress onMount |
| getOwner, createOwner, runWithOwner, disposeOwner | swirl-js, @swirl-js/reactivity | Explicit owner trees; createOwner accepts identity options |
| createContext | swirl-js | Provider/consumer with deferred children |
| JSX, FC, PropsWithChildren, PropsWithRef | swirl-js | Public DOM/SVG and component types |
| Await | swirl-js | Initial fallback and opt-in subsequent suspense; server string rendering awaits pending resources |
| Catch | swirl-js | Reactive fallback for errors thrown in dynamic regions |
| lazy | swirl-js | Shared loader, default/named exports, internal preload capability |
| Portal | swirl-js | Client mount and owner cleanup |
| renderToDOM | @swirl-js/client | Implemented |
| hydrateToDOM | @swirl-js/client | Not implemented; it fails explicitly instead of duplicating server DOM |
| renderToString | @swirl-js/server | DOM-free string renderer; awaits pending resources |
| Streaming SSR | @swirl-js/server | Not implemented |
| keyed and positional list reconciliation | @swirl-js/render | Not implemented |
| compiled template factories | @swirl-js/compiler, @swirl-js/render | Fully static JSX subtrees are hoisted and cached; partial dynamic templates and final binding IR remain |
| Router, Link, nested routes, history and navigation | @swirl-js/router | Core browser/memory routing, params, wildcard matching, search validation, async guards, lazy preload, redirects, and reactive links implemented; file-route generation and scroll restoration remain |
| Server function transport | @swirl-js/server-function | Experimental Fetch RPC, handler registry, client references, tagged serialization, origin/body limits, and error redaction; no `"use server"` transform or automatic endpoint integration |
| Vite integration | @swirl-js/vite | JSX transform runs for client and SSR; server runtime emits HTML |

## Compatibility rules

1. Components are ordinary functions and execute once per render instance.
2. Reactive expressions are tracked independently of the component body.
3. Component children remain lazy until the receiving component reads them.
4. Context follows logical component ancestry, not DOM ancestry.
5. A state or store mutation updates only dependents that read the changed source.
6. Disposal is explicit and idempotent. Detaching a DOM node is not, by itself,
   an ownership operation.
7. Public API names and JSX behavior are preserved where possible; any
   unavoidable semantic differences must be documented and tested.

The rewrite does not preserve Vynn's internal owner representation, render
helpers, list reconciler, SSR hydration markers, or renderer host abstraction.
These are implementation details unless they affect documented public behavior.
