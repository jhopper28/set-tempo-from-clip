// Moves the packaged extension to "<name> <version>.ablx", as the manifest has them.
import * as fs from "node:fs";

const { name, version } = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const file = `${name} ${version}.ablx`;
fs.renameSync("dist/extension.ablx", file);
console.log(`Wrote ${file}`);
