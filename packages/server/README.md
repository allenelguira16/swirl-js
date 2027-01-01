# @swirl-js/server

The server package renders compiled JSX through the same runtime factories as the
browser renderer. Without a DOM, intrinsic JSX creates lightweight descriptors
that are serialized directly to HTML. This does not construct browser nodes or
perform virtual-DOM reconciliation.

`renderToString(component, props?)` waits for pending reactive resources and
retries dynamic output while keeping the root component instance alive. Static
compiler templates are emitted directly.

Streaming output, SSR hydration markers, and client hydration are not implemented
yet.
