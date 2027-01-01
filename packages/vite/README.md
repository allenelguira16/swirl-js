# @swirl-js/vite

The Vite plugin runs the Swirl Oxc compiler before Vite's normal TypeScript
transformation. It handles JSX/TSX modules and emits imports from the public
swirl-js/jsx-runtime entry point.

The JSX runtime selects its host at execution time: browser modules create
native DOM elements and server modules create lightweight descriptors consumed
by @swirl-js/server. Streaming SSR and hydration are not implemented yet.
