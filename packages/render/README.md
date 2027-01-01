# @swirl-js/render

The renderer works with actual host nodes. A compiled template is cloned once,
dynamic expressions are attached to a known node/property, and structural
updates are limited to an anchored region.

There is no virtual DOM tree and no whole-tree reconciliation pass.

This first slice exposes cached HTML templates, direct text/attribute/property
bindings, stable event listeners, and bounded child insertion. Hydration and
keyed list regions are subsequent implementation slices.
