// install/setup.ps1 with a fake Spotify, Spicetify and installer. PATH and the profile folders point into a temporary folder,
// so the real Spicetify of this computer cannot be reached.
// @ts-nocheck: Node APIs beyond the small stubs in tests/node.d.ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const FAKE = `
$root = $env:FAKE_ROOT
$theme = "$root\\userdata\\Themes\\Obsidian"
Add-Content "$root\\calls" ($args -join ' ')
if ($args[0] -eq 'path') { "$root\\userdata" }
elseif ($args[1] -eq 'spotify_path') { "$env:APPDATA\\Spotify" }
elseif ($args[0] -eq 'config' -and $args.Count -eq 2) { Get-Content "$root\\theme-name" -ErrorAction SilentlyContinue }
elseif ($args[0] -eq 'config') { Set-Content "$root\\theme-name" $args[2] }
elseif ($args[0] -eq 'apply' -and -not (Test-Path "$root\\backup")) { exit 1 }
else {
  Set-Content "$root\\backup" 1
  New-Item -ItemType Directory -Force "$env:APPDATA\\Spotify\\Apps\\xpui\\extensions" | Out-Null
  Copy-Item "$theme\\theme.js" "$env:APPDATA\\Spotify\\Apps\\xpui\\extensions\\theme.js" -Force
  Copy-Item "$theme\\user.css" "$env:APPDATA\\Spotify\\Apps\\xpui\\user.css" -Force
}
exit 0
`;

function setup({ spotify = true, spicetify = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "ob-setup-"));
  const appdata = join(root, "appdata"), local = join(root, "local"), bin = join(root, "bin");
  for (const d of [appdata, local, bin, join(root, "userdata")]) mkdirSync(d, { recursive: true });
  if (spotify) { mkdirSync(join(appdata, "Spotify")); writeFileSync(join(appdata, "Spotify", "Spotify.exe"), ""); writeFileSync(join(appdata, "Spotify", "prefs"), ""); }
  writeFileSync(join(root, "fake.ps1"), FAKE);
  if (spicetify) cpSync(join(root, "fake.ps1"), join(bin, "spicetify.ps1"));
  writeFileSync(join(root, "installer.ps1"), `New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\\spicetify" | Out-Null\nCopy-Item "$env:FAKE_ROOT\\fake.ps1" "$env:LOCALAPPDATA\\spicetify\\spicetify.ps1"\n`);
  const src = join(root, "obsidian-2.0.0");
  mkdirSync(src);
  for (const f of ["install.ps1", "update.ps1"]) cpSync(resolve("install", f), join(src, f));
  writeFileSync(join(src, "theme.js"), "/* Obsidian 2.0.0 for Spicetify */\n");
  writeFileSync(join(src, "user.css"), "/* Obsidian 2.0.0 - compiled */\n");
  writeFileSync(join(src, "color.ini"), "; Obsidian 2.0.0\n");
  writeFileSync(join(src, "manifest.json"), "{}");
  const sys = process.env.SystemRoot!;
  const zip = join(root, "release.zip");
  execFileSync(join(sys, "System32", "tar.exe"), ["-a", "-c", "-f", zip, "-C", root, "obsidian-2.0.0"]);
  const sha = createHash("sha256").update(readFileSync(zip)).digest("hex");
  const ps = join(sys, "System32", "WindowsPowerShell", "v1.0");
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (["path", "appdata", "localappdata"].includes(k.toLowerCase())) delete env[k];
  Object.assign(env, { PATH: [bin, join(sys, "System32"), ps].join(";"), APPDATA: appdata, LOCALAPPDATA: local, FAKE_ROOT: root });
  const run = (hash = sha) => spawnSync(join(ps, "powershell.exe"), ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", resolve("install/setup.ps1"), "-Package", zip, "-Version", "2.0.0", "-Sha256", hash, "-SpicetifyInstaller", join(root, "installer.ps1")], { encoding: "utf8", env });
  const applied = () => { const f = join(appdata, "Spotify", "Apps", "xpui", "extensions", "theme.js"); return existsSync(f) ? readFileSync(f, "utf8") : ""; };
  return { root, local, run, applied, done: () => rmSync(root, { recursive: true, force: true }) };
}

describe("setup.ps1", { skip: process.platform !== "win32" }, () => {
  const each = (name: string, options: object, body: (t: ReturnType<typeof setup>) => void) => it(name, () => { const t = setup(options); try { body(t); } finally { t.done(); } });

  each("installs Spicetify when missing, then the theme, and a second run only updates", { spicetify: false }, (t) => {
    const first = t.run();
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.ok(existsSync(join(t.local, "spicetify", "spicetify.ps1")));
    assert.ok(t.applied().includes("Obsidian 2.0.0"), first.stdout);
    const second = t.run();
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.ok(second.stdout.includes("already installed"), second.stdout);
  });
  each("stops without Spotify and touches nothing", { spotify: false }, (t) => {
    const r = t.run();
    assert.equal(r.status, 1);
    assert.ok(r.stdout.includes("Spotify was not found"));
    assert.ok(!existsSync(join(t.root, "calls")));
  });
  each("a wrong checksum installs nothing", {}, (t) => {
    const r = t.run("0".repeat(64));
    assert.equal(r.status, 1);
    assert.ok(r.stdout.includes("Checksum mismatch"));
    assert.equal(t.applied(), "");
  });
});
