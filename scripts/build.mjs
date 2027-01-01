import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const compiler = join(root, "node_modules", "typescript", "bin", "tsc");
if (!existsSync(compiler)) {
  throw new Error("TypeScript is not installed. Run pnpm install before building.");
}

rmSync(".build", { recursive: true, force: true });
rmSync("dist", { recursive: true, force: true });

const compilation = spawnSync(process.execPath, [compiler, "-p", "tsconfig.build.json"], {
  cwd: root,
  stdio: "inherit"
});
if (compilation.error) throw compilation.error;
if (compilation.status !== 0) process.exit(compilation.status ?? 1);

mkdirSync("dist", { recursive: true });
cpSync(".build/src", "dist/src", { recursive: true });

for (const entry of readdirSync("packages", { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const source = join(".build", "packages", entry.name, "src");
  if (!existsSync(source)) continue;

  const output = join("packages", entry.name, "dist");
  rmSync(output, { recursive: true, force: true });
  mkdirSync(output, { recursive: true });
  cpSync(source, output, { recursive: true });
}

rmSync(".build", { recursive: true, force: true });

const checks = spawnSync(process.execPath, ["scripts/check-workspace.mjs"], {
  cwd: root,
  stdio: "inherit"
});
if (checks.error) throw checks.error;
if (checks.status !== 0) process.exit(checks.status ?? 1);

process.stdout.write("Built TypeScript sources into package-local dist directories.\n");
