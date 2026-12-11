/** Parse every module file as an ES module, so syntax errors fail CI without Foundry. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const files = fs.readdirSync(path.join(root, "module"), { recursive: true }).filter(f => f.endsWith(".mjs"));
let failed = 0;
for (const f of files) {
  try {
    execFileSync(process.execPath, ["--check", path.join(root, "module", f)], { stdio: "pipe" });
  } catch (err) {
    failed++;
    console.error(`${f}\n${err.stderr}`);
  }
}
console.log(`${files.length - failed}/${files.length} files parse`);
process.exit(failed ? 1 : 0);
