# Swirl engine architecture

## Direction

Swirl is a new engine with the Vynn public API as its compatibility target. It
combines compile-time JSX understanding with a fine-grained reactive graph.
This is not a Vynn internals port and not a direct Svelte or Solid clone.

## What we take from Svelte

Svelte demonstrates the value of understanding component structure at compile
time. Its compiler analyzes source and emits specialized JavaScript rather
than making every update walk a generic UI description. Its runes are
compiler-recognized language constructs.

Swirl will use compile-time analysis for static structure, binding expressions,
component callsites, list regions, and async boundaries. Unlike Svelte runes,
Swirl keeps the imported Vynn API: $state(), $store(), $computed(), and
$effect() remain ordinary public APIs. The compiler recognizes JSX and its
binding locations without requiring a new syntax for state.

Official references:
- https://svelte.dev/docs/svelte/what-are-runes
- https://svelte.dev/docs/svelte/svelte-compiler

## What we take from Solid

Solid demonstrates how ordinary function components can execute once while
reactive expressions update independently. Its reactive primitives and its
web renderer are separate layers. JSX lowers to direct host operations rather
than a virtual DOM tree reconstructed on every update.

Swirl uses the same separation: reactivity is host-independent, rendering
targets known DOM nodes, and components are not rerun for ordinary value
changes. Context and component children are modeled through logical ownership,
not through DOM ancestry.

Official references:
- https://docs.solidjs.com/concepts/reactivity
- https://docs.solidjs.com/concepts/components-and-jsx
- https://docs.solidjs.com/concepts/intro-to-reactivity

## Runtime layers

1. **Reactive core** in @swirl-js/reactivity: sources, subscribers, computed
   nodes, effects, deep stores, batching, owner scopes, and cleanup.
2. **Render runtime** in @swirl-js/render: cached template factories, direct
   text/property/attribute bindings, stable event listeners, and bounded child
   regions.
3. **Client backend** in @swirl-js/client: root ownership, browser mounting,
   and eventually DOM-claiming hydration.
4. **Server backend** in @swirl-js/server: DOM-free HTML serialization and
   pending-resource retries are implemented. Streaming and hydration markers
   remain future work. It does not create browser nodes or use the client
   renderer as an intermediate representation.
5. **Compiler** in @swirl-js/compiler: source parsing, JSX normalization,
   compiler-only IR, diagnostics, client/server code generation, and maps.
6. **Integration** in @swirl-js/vite, @swirl-js/router, and
   @swirl-js/server-function: build integration, navigation, and RPC.

## Compiler model

The compiler pipeline is intended to be:

1. Parse TS/JS/JSX with source locations and parser diagnostics.
2. Analyze lexical bindings, JSX names, namespaces, props, spreads, events,
   refs, component callsites, and source dependencies.
3. Normalize text, children, fragments, keys, and deferred child factories.
4. Build a compact compiler-only representation:
   - **Template**: static host structure, hoisted at module scope.
   - **Binding**: one dynamic text, attribute, property, style, event, or ref.
   - **Component callsite**: component function and lazy prop/child accessors.
   - **Region**: a bounded dynamic child sequence for conditions, lists,
     fragments, async boundaries, and error boundaries.
5. Validate the representation and retain source spans for diagnostics.
6. Emit client code that clones a static template once and keeps direct target
   references.
7. Emit server instructions that serialize values and static chunks separately.
8. Produce source maps and apply semantics-preserving optimizations.

The current compiler parses TSX, lowers JSX to direct runtime calls, and
hoists fully static JSX subtrees into module-level template factories. It
supports components, lazy children, fragments, expression children, attributes,
spreads, and basic SVG namespace propagation. It does not yet emit the final
binding/region IR, partial static templates, or source maps.

## Component and child semantics

A component executes once for a render instance. A reactive write updates a
binding or a structural region; it does not re-run the component body.

Props that represent JSX expressions are accessors. Children are represented
by a lazy accessor and are instantiated only when the receiving component
reads them. This lets a Provider establish context before descendants execute.
Context follows logical component ancestry. A wrapper that does not consume its
children should not instantiate them.

The browser renderer does not allocate an owner for every component function.
Owners are explicit lifetime boundaries: root render, dynamic branch, keyed
row, provider, async/error boundary, or explicit scope. The compiler and
renderer should not create owners merely to mirror the component call stack.
The server renderer retains one root owner across pending-resource retries and
does not rerun the root component.

## Renderer model

A production component should eventually lower to:

- clone a module-level static template;
- resolve compiled target references once;
- install direct bindings for dynamic expressions;
- install stable event listeners and update a callback cell;
- mount dynamic child content inside bounded region anchors;
- preserve row DOM identity and owner scope when a keyed item moves;
- dispose only the removed region and its dependencies.

Text interpolation is a binding, not a general child reconciliation pass.
Static nodes do not receive subscriptions. An update to one known target must
not search the DOM, enumerate unrelated siblings, or recreate its parent.

Hydration must claim existing DOM and attach bindings without replacing nodes.
It must preserve form state changed before hydration and recover at the
smallest safe boundary.

## Complexity contract

These are targets, not blanket O(1) guarantees:

| Operation | Target |
| --- | --- |
| Read one reactive value | O(1) |
| Write one source before notifications | O(1) |
| Notify k subscribers | O(k) |
| Update one known DOM binding | O(1) |
| Initial mount or hydration | O(n) in nodes processed |
| Look up a keyed row | O(1) average |
| Append one keyed row | O(1) average bookkeeping, excluding DOM work |
| Replace or reorder n rows | O(n) or O(n log n) |
| Dispose a subtree | O(size of disposed subtree) |

No credible renderer can make arbitrary replacement, arbitrary reorder,
initial mount, or subtree disposal constant-time.

## Delivery order

1. Reactive graph, stores, batching, and owner cleanup.
2. Direct DOM bindings and browser root mount.
3. Real compiler IR, static template hoisting, and generated target tables.
4. Component props, deferred children, context, fragments, and lifecycle
   compatibility fixtures.
5. Conditional and keyed/positional list regions.
6. Server string rendering (initial implementation complete).
7. DOM-claiming hydration and SSR markers.
8. Streaming SSR, request isolation, and boundary hardening.
9. Router and server-function rebuilds.
10. Cross-mode compatibility tests, memory profiling, and benchmarks.

Benchmarking is deliberately deferred until the implementation is correct
enough to compare equivalent workloads.


## Router and server-function milestones

The router now has isolated instances, nested branch matching, browser and memory
history, parameter and wildcard matching, Standard Schema search validation,
abortable guards, lazy preloading, redirects, and reactive links. File-based
manifest generation and browser scroll restoration remain future work.

The server-function package is a transport layer rather than a compiler feature.
Client references call registered server handlers through Fetch. The server
handler accepts a finite allowlist, passes an AbortSignal and request context,
bounds request bodies, can enforce an origin allowlist, and redacts unknown
exceptions. Automatic `"use server"` extraction and client/server module
splitting remain future compiler and Vite work. No server-function API existed
in the Vynn source tree to preserve.
