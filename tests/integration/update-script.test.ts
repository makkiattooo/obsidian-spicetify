// install/update.ps1 against a fake Spicetify: nothing outside a temporary folder is touched.
// @ts-nocheck: Node APIs beyond the small stubs in tests/node.d.ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const script = resolve("install/update.ps1");
const FAKE = `
$root = $PSScriptRoot
if ($args[0] -eq 'config' -and $args[1] -eq 'current_theme') { Get-Content "$root\\theme-name" }
elseif ($args[0] -eq 'apply') {
  if (Test-Path "$root\\fail-apply") { Remove-Item "$root\\fail-apply"; exit 1 }
  if (-not (Test-Path "$root\\apply-does-nothing")) {
    Copy-Item "$root\\userdata\\Themes\\Obsidian\\theme.js" "$root\\xpui\\extensions\\theme.js" -Force
    Copy-Item "$root\\userdata\\Themes\\Obsidian\\user.css" "$root\\xpui\\user.css" -Force
  } else { Remove-Item "$root\\apply-does-nothing" }
}
exit 0
`;
const files = (dir: string, v: string) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "theme.js"), `/* Obsidian ${v} for Spicetify */\n`);
  writeFileSync(join(dir, "user.css"), `/* Obsidian ${v} - compiled */\n`);
  writeFileSync(join(dir, "color.ini"), `; Obsidian ${v}\n`);
  writeFileSync(join(dir, "manifest.json"), "{}");
};

function setup() {
  const root = mkdtempSync(join(tmpdir(), "ob-upd-"));
  const theme = join(root, "userdata", "Themes", "Obsidian"), xpui = join(root, "xpui");
  files(theme, "1.0.0"); files(join(xpui, "extensions"), "1.0.0"); writeFileSync(join(xpui, "user.css"), "/* Obsidian 1.0.0 - compiled */\n");
  writeFileSync(join(theme, "my-notes.txt"), "keep me");
  writeFileSync(join(root, "theme-name"), "Obsidian");
  writeFileSync(join(root, "spicetify.ps1"), FAKE);
  files(join(root, "obsidian-2.0.0"), "2.0.0");
  const zip = join(root, "release.zip");
  execFileSync(join(process.env.SystemRoot!, "System32", "tar.exe"), ["-a", "-c", "-f", zip, "-C", root, "obsidian-2.0.0"]);
  const sha = createHash("sha256").update(readFileSync(zip)).digest("hex");
  const run = (...args: string[]) => spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-UserData", join(root, "userdata"), "-XpuiDir", xpui, "-Spicetify", join(root, "spicetify.ps1"), ...args], { encoding: "utf8" });
  const update = (hash = sha) => run("-Package", zip, "-Version", "2.0.0", "-Sha256", hash);
  const versions = () => [join(theme, "theme.js"), join(xpui, "extensions", "theme.js"), join(xpui, "user.css")].map((f) => /Obsidian (\S+)/.exec(readFileSync(f, "utf8"))![1]);
  const backups = () => (existsSync(join(root, "userdata", "Backups", "obsidian")) ? readdirSync(join(root, "userdata", "Backups", "obsidian")) : []);
  return { root, theme, run, update, versions, backups, done: () => rmSync(root, { recursive: true, force: true }) };
}

describe("update.ps1", { skip: process.platform !== "win32" }, () => {
  const each = (name: string, body: (t: ReturnType<typeof setup>) => void) => it(name, () => { const t = setup(); try { body(t); } finally { t.done(); } });

  each("installs, confirms Spotify's copy, keeps other files and rolls back", (t) => {
    const up = t.update();
    assert.equal(up.status, 0, up.stdout + up.stderr);
    assert.deepEqual(t.versions(), ["2.0.0", "2.0.0", "2.0.0"]);
    assert.equal(readFileSync(join(t.theme, "my-notes.txt"), "utf8"), "keep me");
    assert.match(t.update().stdout, /already installed/);
    const back = t.run("-Rollback");
    assert.equal(back.status, 0, back.stdout + back.stderr);
    assert.deepEqual(t.versions(), ["1.0.0", "1.0.0", "1.0.0"]);
  });
  each("a wrong checksum changes nothing", (t) => {
    const up = t.update("0".repeat(64));
    assert.equal(up.status, 1);
    assert.match(up.stdout, /Checksum mismatch/);
    assert.deepEqual(t.versions(), ["1.0.0", "1.0.0", "1.0.0"]);
    assert.deepEqual(t.backups(), []);
  });
  for (const marker of ["fail-apply", "apply-does-nothing"]) each(`${marker}: the previous version is restored and a retry succeeds`, (t) => {
    writeFileSync(join(t.root, marker), "");
    const up = t.update();
    assert.equal(up.status, 1, up.stdout);
    assert.match(up.stdout, /is restored/);
    assert.deepEqual(t.versions(), ["1.0.0", "1.0.0", "1.0.0"]);
    assert.equal(t.update().status, 0);
    assert.deepEqual(t.versions(), ["2.0.0", "2.0.0", "2.0.0"]);
  });
  each("a theme folder already holding the new files backs up what Spotify runs", (t) => {
    files(t.theme, "2.0.0");
    assert.equal(t.update().status, 0);
    assert.equal(t.run("-Rollback").status, 0);
    assert.deepEqual(t.versions(), ["1.0.0", "1.0.0", "1.0.0"]);
  });
  each("a Marketplace setup is left alone", (t) => {
    writeFileSync(join(t.root, "theme-name"), "marketplace");
    const up = t.update();
    assert.equal(up.status, 1);
    assert.match(up.stdout, /Nothing was changed/);
  });
});
