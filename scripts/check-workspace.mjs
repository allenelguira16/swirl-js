import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";

async function collectJavaScript(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectJavaScript(path));
    } else if (entry.isFile() && path.endsWith(".js")) {
      files.push(path);
    }
  }

  return files;
}

const rootManifest = JSON.parse(await readFile("package.json", "utf8"));
if (rootManifest.name !== "swirl-js") {
  throw new Error("The workspace root package must be named swirl-js.");
}

const packageDirectories = await readdir("packages", { withFileTypes: true });
const packageManifests = [];

for (const entry of packageDirectories) {
  if (!entry.isDirectory()) continue;
  const manifestPath = join("packages", entry.name, "package.json");
  try {
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    if (!manifest.name?.startsWith("@swirl-js/")) {
      throw new Error(manifestPath + " must use the @swirl-js/ package scope.");
    }
    packageManifests.push(manifest.name);
  } catch (error) {
    if (error && error.code === "ENOENT") continue;
    throw error;
  }
}

const files = [
  ...await collectJavaScript("packages"),
  ...await collectJavaScript("dist"),
  ...await collectJavaScript("src"),
  ...await collectJavaScript("scripts")
];

let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write("Syntax check failed: " + relative(process.cwd(), file) + "\n");
  }
}

if (failed) process.exitCode = 1;
else {
  process.stdout.write("Checked " + files.length + " JavaScript files.\n");
  process.stdout.write("Validated " + packageManifests.length + " scoped workspace packages.\n");
}
