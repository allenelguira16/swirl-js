# @swirl-js/router

Client-side router for Swirl. The initial runtime supports nested route trees,
dynamic path parameters, wildcard segments, memory/browser history, route guards,
Standard Schema search validation, lazy component preloading, links, and
router-scoped location/parameter/search state.

`createRouter({ routes, url?, context?, history? })` creates an isolated
router instance. Render it with `<Router router={router} />`, or pass route
options directly to `Router`. Navigation is available through
`router.navigate()`, `router.replace()`, `navigate()`, and `replace()`.

File-route manifest generation and browser scroll restoration are not included
in this first router implementation.
