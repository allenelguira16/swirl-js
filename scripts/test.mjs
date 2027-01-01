import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

async function collectTests(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectTests(path));
    } else if (entry.isFile() && entry.name.endsWith(".test.mjs")) {
      files.push(path);
    }
  }
  return files;
}

const testFiles = await collectTests("packages");
if (testFiles.length === 0) {
  throw new Error("No package test files were found.");
}

const result = spawnSync(process.execPath, ["--test", ...testFiles], {
  stdio: "inherit"
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
