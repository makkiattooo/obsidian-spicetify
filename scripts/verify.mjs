// Release verification: version sync, Marketplace manifest, color scheme, bundled font, network surface, private data.
// Usage: node scripts/verify.mjs   (exit code 1 on any failure). Does not modify anything.
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rd = (f) => readFileSync(join(root, f), "utf8");
const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); else console.log("  ok  " + msg); };

const pkg = JSON.parse(rd("package.json"));
const lock = JSON.parse(rd("package-lock.json"));
const manifest = JSON.parse(rd("manifest.json"));
const V = pkg.version;

console.log(`Verifying Obsidian ${V}`);
// 1. version sync
ok(/^\d+\.\d+\.\d+(-beta\.\d+)?$/.test(V), `package.json version is semver (${V})`);
ok(lock.version === V && lock.packages?.[""]?.version === V, "package-lock.json versions match");
ok(new RegExp(`export const VERSION = "${V.replace(/\./g, "\\.")}"`).test(rd("src/state/config.ts")), "runtime VERSION constant matches");
ok(rd("theme.js").startsWith(`/* Obsidian ${V} `), "theme.js banner matches (rebuild if not)");
ok(rd("user.css").startsWith(`/* Obsidian ${V} `), "user.css banner matches");
ok(rd("color.ini").startsWith(`; Obsidian ${V}`), "color.ini banner matches");
ok(rd("CHANGELOG.md").includes(`## ${V}`), "CHANGELOG has an entry for this version");

// 2. Marketplace theme manifest (official wiki: Publishing-to-Marketplace)
const ALLOWED = new Set(["name", "description", "preview", "usercss", "schemes", "include", "readme", "branch", "authors", "tags"]);
const REQUIRED = ["name", "description", "preview", "usercss", "schemes", "readme"];
for (const k of Object.keys(manifest)) ok(ALLOWED.has(k), `manifest key "${k}" is part of the Marketplace theme schema`);
for (const k of REQUIRED) ok(typeof manifest[k] === "string" && manifest[k].length > 0, `manifest.${k} present`);
for (const k of ["preview", "usercss", "schemes", "readme"]) ok(existsSync(join(root, manifest[k] ?? "__missing__")), `manifest.${k} file exists (${manifest[k]})`);
if (manifest.include) ok(Array.isArray(manifest.include) && manifest.include.every((u) => /^https:\/\//.test(u)), "manifest.include entries are absolute https URLs (GitHub Pages)");
if (manifest.authors) ok(Array.isArray(manifest.authors) && manifest.authors.every((a) => a.name && a.url), "manifest.authors have name+url");

// 3. color.ini
const ini = rd("color.ini");
ok(/^\[Obsidian\]/m.test(ini), "color.ini has the [Obsidian] scheme");
for (const k of ["text", "subtext", "main", "main-elevated", "highlight", "highlight-elevated", "sidebar", "player", "card", "shadow", "selected-row", "button", "button-active", "button-disabled", "tab-active", "notification", "notification-error", "misc"]) ok(new RegExp(`^${k}\\s*=\\s*[0-9a-fA-F]{6}\\s*$`, "m").test(ini), `color.ini defines ${k}`);

// 4. font
const fontBytes = readFileSync(join(root, "fonts/CascadiaCode.woff2"));
const PINNED = "3ec1f7e7250c055d35504a1500e8a9ba12b26f25214a86da6537e28abc60dccc";
ok(createHash("sha256").update(fontBytes).digest("hex") === PINNED, "fonts/CascadiaCode.woff2 matches the pinned official SHA-256 (microsoft/cascadia-code v2407.24)");
ok(fontBytes.subarray(0, 4).toString() === "wOF2", "font is a WOFF2 file");
ok(existsSync(join(root, "fonts/OFL.txt")) && /SIL OPEN FONT LICENSE/.test(rd("fonts/OFL.txt")), "OFL license text shipped with the font");
const css = rd("user.css");
const m = /@font-face\{font-family:"Cascadia Code";[^}]*base64,([A-Za-z0-9+/=]+)\)/.exec(css);
ok(!!m && Buffer.from(m[1], "base64").equals(fontBytes), "user.css embeds the font byte-for-byte");
ok(!/@import|url\((?!["']?data:)["']?(https?:|\/\/)/i.test(css), "user.css has no @import or external url()");

// 5. network surface of theme.js
const js = rd("theme.js");
const hosts = new Set([...js.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((x) => x[1].toLowerCase()));
const ALLOWED_HOSTS = new Set(["i.scdn.co", "mosaic.scdn.co", "spclient.wg.spotify.com", "api.spotify.com", "fonts.googleapis.com", "fonts.google.com", "open.spotify.com" /* text of a copied share link, never requested */, "www.spotify.com", "support.spotify.com" /* account and help pages, opened in the browser on a click, never requested */, "www.w3.org", "lrclib.net", "lrc.red", "api.github.com", "github.com", "www.wikidata.org", "itunes.apple.com" /* Radar's optional external sources, off by default */, "music.apple.com", "musicbrainz.org", "www.discogs.com", "genius.com", "www.deezer.com", "www.youtube.com" /* profile links, opened on a click, never requested */, "obsidian.jamrelay.com" /* text of the update command the user runs, never requested */]);
for (const h of hosts) ok(ALLOWED_HOSTS.has(h), `theme.js references only allowed host: ${h}`);
ok(!/\beval\s*\(|new Function\s*\(/.test(js), "theme.js uses no eval/new Function");

// 6. private data in tracked files
let tracked = [];
try { tracked = execSync("git ls-files -co --exclude-standard", { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean); } catch { /* not a git checkout */ }
const SKIP = /^(package-lock\.json|fonts\/|theme\.js|user\.css|scripts\/verify\.mjs)/;
const PRIVATE = [/mikol/i, /makkiatto006|@gmail\.com/i, /C:\\Users\\/i, /C:\/Users\//i, /AppData[\\/]Roaming/i];
let leaks = 0;
for (const f of tracked) {
  if (SKIP.test(f) || /\.(png|jpg|woff2|zip)$/i.test(f) || !existsSync(join(root, f))) continue;
  const t = readFileSync(join(root, f), "utf8");
  for (const re of PRIVATE) if (re.test(t)) { leaks++; console.log(`  LEAK ${f}: ${re}`); }
}
ok(leaks === 0, "no personal paths/e-mail/usernames in source and docs");

console.log(failures.length ? `\n${failures.length} FAILED:\n - ${failures.join("\n - ")}` : "\nAll release checks passed.");
process.exit(failures.length ? 1 : 0);
