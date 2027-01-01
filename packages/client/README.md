# @swirl-js/client

The browser package owns the application root lifetime and connects it to the
host renderer. Client mounting is available in this initial milestone.
Hydration is intentionally not approximated by rendering a duplicate tree;
the real claim-and-bind hydrator is a later slice.
