import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const output = join(root, "dist");

await mkdir(output, { recursive: true });
await build({
  entryPoints: [join(root, "solver-core.entry.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2020",
  outfile: join(output, "solver-core.mjs"),
});

for (const file of ["index.html", "app.js", "styles.css", "solver-worker.js"]) {
  await copyFile(join(root, file), join(output, file));
}
await copyFile(join(root, "vendor/fixcube/LICENSE"), join(output, "FIXCUBE-LICENSE.txt"));
