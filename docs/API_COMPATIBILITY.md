# Vynn API compatibility target

Swirl keeps Vynn's public API shape as the compatibility target. This table
separates the first working implementation from the remaining framework
milestones. Internal Vynn data structures are not compatibility requirements.

| Vynn API | Swirl package | Current status |
| --- | --- | --- |
| $state and State | swirl-js, @swirl-js/reactivity | Basic sync and Promise-backed state; pending reads throw PendingReadError |
| $store and Store | swirl-js, @swirl-js/reactivity | Plain objects, arrays, Map, Set |
| $computed and Computed | swirl-js, @swirl-js/reactivity | Synchronous cached derived values |
| $effect and $renderEffect | swirl-js, @swirl-js/reactivity | Fine-grained synchronous dependency collection |
| batch, transaction, untrack | swirl-js, @swirl-js/reactivity | Implemented |
| isPending and resolve | swirl-js, @swirl-js/reactivity | Promise-backed state |
| onMount and onDestroy | swirl-js, @swirl-js/reactivity | Basic owner-scoped cleanup |
| getOwner, createOwner, runWithOwner, disposeOwner | swirl-js, @swirl-js/reactivity | Implemented with explicit owner trees |
| createContext | swirl-js | Provider/consumer with lazy children |
| JSX, FC, PropsWithChildren, PropsWithRef | swirl-js | Initial public types |
| Await | swirl-js | Initial pending-read fallback; full boundary semantics pending |
| Catch | swirl-js | Initial synchronous fallback; reactive error boundary pending |
| lazy | swirl-js | Initial promise-backed component loader |
| Portal | swirl-js | Client mount and owner cleanup |
| renderToDOM | @swirl-js/client | Implemented |
| hydrateToDOM | @swirl-js/client | Explicitly unavailable; it throws instead of duplicating server DOM |
| renderToServer | @swirl-js/server | Not implemented |
| keyed and positional list reconciliation | @swirl-js/render | Not implemented |
| compiled template factories and structural regions | @swirl-js/compiler, @swirl-js/render | Bootstrap lowering only; final render IR pending |
| Router, Route, Link, navigation and history | @swirl-js/router | Reserved for later rebuild |
| Server function APIs and serialization | @swirl-js/server-function | Reserved for later rebuild |
| Vite integration | @swirl-js/vite | CSR JSX transform |

## Compatibility rules

1. Components are ordinary functions and execute once per mounted instance.
2. Reactive expressions are tracked independently of the component body.
3. Component children remain lazy until the receiving component reads them.
4. Context follows logical component ancestry, not DOM ancestry.
5. A state or store mutation updates only dependents that read the changed source.
6. Disposal is explicit and idempotent. Detaching a DOM node is not, by itself,
   an ownership operation.
7. Public API names and JSX behavior are preserved where possible; any
   unavoidable semantic differences must be documented and tested.

The first implementation intentionally does not preserve Vynn's owner
representation, render helpers, list reconciler, template serializer, compiler
lowerers, hydration markers, or renderer host abstraction.
