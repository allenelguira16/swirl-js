# @swirl-js/vite

The Vite plugin runs the Swirl Oxc compiler before Vite's normal TypeScript
transformation. It handles JSX/TSX modules and emits imports from the public
swirl-js/jsx-runtime entry point.

Browser rendering is supported by the initial engine slice. Server rendering
is intentionally rejected until the independent server compiler/backend is
implemented.
