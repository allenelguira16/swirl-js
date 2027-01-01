# @swirl-js/compiler

Swirl's compiler parses TSX with Oxc, analyzes JSX structure, and emits direct
JSX runtime calls. It does not ship an intermediate virtual DOM.

This is the first compiler slice. It supports intrinsic elements, component
calls, fragments, static text, expression children, boolean attributes,
ordinary attributes, spread attributes, SVG namespace propagation, and lazy
component children.

Dynamic text and child expressions are emitted as explicit runtime dynamic
markers. Component prop expressions are emitted as getters. That keeps
reactivity out of the JSX factory and allows the renderer to track only the
expression that actually reads a reactive source.

The compiler currently returns no source map and does not yet emit module-level
static template factories or a server backend. Those are subsequent steps.
