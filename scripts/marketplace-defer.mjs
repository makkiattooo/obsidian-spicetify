/**
 * Stops Spicetify Marketplace from downloading every extension, theme and app manifest at each start.
 *
 * At startup Marketplace clears its cache and starts one Worker per repository (more than 900) just to warm that cache. The
 * store page fetches the same data itself when it is opened, so only the warm-up is removed: installed extensions, snippets,
 * themes and the store keep working. The change is one expression in the local copy and can be undone.
 *
 *   node scripts/marketplace-defer.mjs            apply
 *   node scripts/marketplace-defer.mjs --restore  undo
 *   node scripts/marketplace-defer.mjs --check    report only
 *
 * Run `spicetify apply` afterwards, and run this again after updating Marketplace.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const PRELOAD = /await Promise\.all\(\[([\w$]+)\("extension",0\),\1\("theme",0\),\1\("app",0\)\]\)/;
const DEFERRED = /void 0\/\*obsidian-deferred:([\w$]+)\*\//;

export const stateOf = (code) => (DEFERRED.test(code) ? "deferred" : PRELOAD.test(code) ? "preloading" : "unknown");
export const defer = (code) => code.replace(PRELOAD, (_, fn) => `void 0/*obsidian-deferred:${fn}*/`);
export const restore = (code) => code.replace(DEFERRED, (_, fn) => `await Promise.all([${fn}("extension",0),${fn}("theme",0),${fn}("app",0)])`);

function locate() {
  const roots = [process.env.SPICETIFY_CONFIG, process.env.APPDATA && join(process.env.APPDATA, "spicetify"), join(homedir(), ".config", "spicetify")];
  return roots.filter(Boolean).map((r) => join(r, "CustomApps", "marketplace", "extension.js")).find(existsSync);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = locate();
  if (!file) { console.log("Marketplace is not installed: nothing to do."); process.exit(0); }
  const code = readFileSync(file, "utf8"), state = stateOf(code), undo = process.argv.includes("--restore");
  if (state === "unknown") { console.error("This Marketplace version is not recognised; the file was left untouched."); process.exit(1); }
  if (process.argv.includes("--check")) console.log(`Marketplace start-up download: ${state}`);
  else if (undo === (state === "preloading")) console.log(`Already ${state}.`);
  else {
    writeFileSync(file, undo ? restore(code) : defer(code));
    console.log(`Marketplace start-up download ${undo ? "restored" : "deferred"}. Run "spicetify apply".`);
  }
}
