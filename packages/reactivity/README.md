# @swirl-js/reactivity

The reactive core is host-independent. It owns signals, computed values, effects,
deep stores, batching, and explicit owner scopes. It does not create DOM nodes
or know about JSX.

## Public primitives

- $state(value) creates a writable ref with a .value property.
- $computed(getter) creates a cached read-only ref.
- $store(object) creates a deeply reactive proxy for plain objects, arrays,
  Maps, and Sets.
- $effect(callback) tracks synchronous reads and schedules later runs in a
  microtask. Returning a function registers cleanup.
- $renderEffect(callback) is the synchronous effect primitive used by renderer
  bindings.
- batch(callback) and transaction(callback) group writes.
- untrack(callback) executes without dependency collection.
- createOwner, runWithOwner, disposeOwner, onMount, and onDestroy manage
  deterministic lifetimes.

A signal read is constant-time. Updating a source visits its subscribers;
therefore notification cost is proportional to the number of affected
computations. Store property access uses WeakMap/Map lookups and is average
constant-time.

This is the first runtime slice. Async boundaries, advanced async resources,
and the full SSR lifecycle contract are being implemented in later slices.
