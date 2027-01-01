# Swirl

Swirl is a TypeScript UI framework with a compiler-first, fine-grained reactive
engine. Its public component and reactivity API is based on Vynn, while its
compiler, render runtime, browser backend, and future server backend are being
rebuilt independently.

The current branch contains the first working engine slice: a reactive source
graph, computed values, effects, deep stores, owner scopes, direct DOM bindings,
a JSX compiler bootstrap, and browser mounting.

## Package layout

| Package | Responsibility |
| --- | --- |
| swirl-js | Public API, JSX types, and JSX runtime |
| @swirl-js/reactivity | State, stores, computed values, effects, batching, owners |
| @swirl-js/render | Direct DOM bindings, template factories, child regions |
| @swirl-js/client | Browser root mounting and hydration entry point |
| @swirl-js/compiler | Oxc parser, JSX analysis, and code generation |
| @swirl-js/vite | Vite integration |
| @swirl-js/server | Independent string and streaming backend, reserved |
| @swirl-js/router | Routing and navigation, reserved |
| @swirl-js/server-function | Server function transforms and transport, reserved |

## API direction

The root package preserves the Vynn-facing names: $state, $store, $computed,
$effect, $renderEffect, batch, transaction, untrack, isPending, resolve,
createContext, onMount, onDestroy, Await, Catch, lazy, Portal, JSX, FC,
PropsWithChildren, and PropsWithRef.

The compatibility document identifies which APIs work in this initial slice
and which require the compiler, SSR, hydration, or router milestones.

## Development

Install workspace dependencies using pnpm.

- pnpm build checks JavaScript syntax and workspace package names.
- pnpm test runs reactive core, compiler, client, and server tests.
- pnpm typecheck checks the public declaration files.
- pnpm lint runs Oxlint.
- pnpm format runs Oxfmt.

The current JSX compiler output is a bootstrap lowering to direct runtime calls.
The final compiler will hoist static templates, bind known targets once, and
emit distinct client and server instructions. The browser runtime does not use
a virtual DOM.

## Performance contract

A known state read and a known target write are intended to be O(1). Notifying
k subscribers is O(k). Initial rendering and hydration are O(n) in the nodes
processed. Looking up a keyed row should be O(1) on average, but replacing or
reordering n rows is necessarily at least O(n). We will benchmark after the
semantic and compatibility fixtures are in place.
