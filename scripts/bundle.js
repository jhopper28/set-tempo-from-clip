// Puts src/ and the SDK code it uses into the one CommonJS file that Live loads.
//
//   node scripts/bundle.js <output file> [replacement for the SDK, used by the tests]
import { build } from "esbuild";
import * as path from "node:path";

const SDK = "@ableton-extensions/sdk";

export function bundle(outfile, sdk) {
  return build({
    entryPoints: [path.join(import.meta.dirname, "../src/extension.js")],
    outfile,
    bundle: true,
    platform: "node",
    format: "cjs",
    minify: true,
    legalComments: "inline",
    logLevel: "warning",
    ...(sdk && { alias: { [SDK]: path.resolve(sdk) } }),
  });
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const [outfile, sdk] = process.argv.slice(2);
  await bundle(outfile, sdk);
  console.log(`Wrote ${outfile}`);
}
