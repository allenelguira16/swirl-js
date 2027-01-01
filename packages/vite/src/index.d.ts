export interface SwirlViteOptions {
  lang?: "js" | "jsx" | "ts" | "tsx";
  /** Set to "client" only when deliberately compiling browser code in an SSR pipeline. */
  ssr?: "client";
}

export declare function swirl(options?: SwirlViteOptions): {
  name: string;
  enforce: "pre";
  transform(
    source: string,
    id: string,
    options?: { ssr?: boolean }
  ): { code: string; map: null } | null;
};

export default swirl;
