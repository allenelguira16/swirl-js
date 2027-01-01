import { compile } from "@swirl-js/compiler";

const SCRIPT_RE = /\.[jt]sx?$/;
const DEFAULT_EXCLUDE = /[/\\](node_modules|dist|\.git)[/\\]/;

/** Vite integration for Swirl's Oxc JSX compiler. */
export function swirl(options = {}) {
  return {
    name: "@swirl-js/vite",
    enforce: "pre",

    transform(source, id, transformOptions) {
      const filename = id.split("?")[0];
      if (!SCRIPT_RE.test(filename) || DEFAULT_EXCLUDE.test(filename)) return null;
      if (!source.includes("<")) return null;

      const result = compile(source, filename, {
        lang: options.lang,
        sourceType: "module"
      });

      if (!result.changed) return null;

      // Server output is intentionally not emitted yet. Avoid claiming that a
      // browser-only JSX runtime is a working SSR backend.
      if (transformOptions?.ssr) {
        this.error(
          "Swirl SSR compilation is not implemented in this engine milestone. " +
          "Use CSR until the independent server backend is available."
        );
      }

      return {
        code: result.code,
        map: result.map
      };
    }
  };
}

export default swirl;
