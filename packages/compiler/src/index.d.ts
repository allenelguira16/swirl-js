export interface SwirlCompilerOptions {
  lang?: "js" | "jsx" | "ts" | "tsx";
  sourceType?: "module" | "script" | "unambiguous";
}

export interface SwirlCompilerResult {
  code: string;
  map: null;
  ir: {
    templates: number;
    bindings: number;
    components: number;
    regions: number;
  };
  changed: boolean;
}

export declare function compile(
  source: string,
  filename?: string,
  options?: SwirlCompilerOptions
): SwirlCompilerResult;

export declare function transformSwirlOxc(
  source: string,
  filename?: string,
  options?: SwirlCompilerOptions
): string;

export declare function analyze(
  source: string,
  filename?: string,
  options?: SwirlCompilerOptions
): {
  filename: string;
  hasJSX: boolean;
  jsxNodes: number;
  parseErrors: Array<{ severity: string; message: string; labels: unknown[] }>;
};
