import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

// Bundle the SDK in the executable. Keep the modules emitted by tsc shared with koyu.
const entry = "dist/mcp.js";
const { metafile } = await build({
  entryPoints: [entry], outfile: entry, allowOverwrite: true, external: ["./dist/*"],
  bundle: true, platform: "node", target: "node22", format: "esm",
  sourcemap: true, sourcesContent: false, metafile: true,
});

// Use the packages actually included after tree shaking, excluding client and build tools.
const packages = new Set();
for (const file of Object.keys(metafile.outputs[entry].inputs)) {
  const dir = file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0];
  if (dir) packages.add(dir);
}
const licenses = [...packages].sort().map(dir => {
  const { name, version } = JSON.parse(readFileSync(dir + "/package.json", "utf8"));
  return name + " " + version + "\n\n" + readFileSync(dir + "/LICENSE", "utf8");
});
writeFileSync("dist/mcp.LICENSE.txt", licenses.join("\n\n"));
