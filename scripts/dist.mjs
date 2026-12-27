// Builds the production bundle, verifies it, and writes dist/obsidian-<version>/ plus a .zip (needs `tar`, bundled with Windows 10+, macOS, Linux).
import { cpSync, mkdirSync, rmSync, existsSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const name = `obsidian-${pkg.version}`;
const out = join(root, "dist", name);

execFileSync(process.execPath, [join(root, "scripts/build.mjs")], { stdio: "inherit" });
execFileSync(process.execPath, [join(root, "scripts/verify.mjs")], { stdio: "inherit" });

rmSync(join(root, "dist"), { recursive: true, force: true });
mkdirSync(join(out, "fonts"), { recursive: true });
for (const f of ["user.css", "theme.js", "color.ini", "manifest.json", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md", "PRIVACY.md", "CHANGELOG.md"]) cpSync(join(root, f), join(out, f));
for (const f of ["CascadiaCode.woff2", "OFL.txt", "README.md"]) cpSync(join(root, "fonts", f), join(out, "fonts", f));
for (const f of ["install.ps1", "uninstall.ps1", "update.ps1"]) cpSync(join(root, "install", f), join(out, f));

const zip = join(root, "dist", `${name}.zip`);
// On Windows use the bundled bsdtar (a GNU tar earlier on PATH, e.g. from Git Bash, cannot write zip files).
const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
execFileSync(tar, ["-a", "-c", "-f", zip, "-C", join(root, "dist"), name], { stdio: "inherit" });
for (const f of ["update.ps1", "setup.ps1"]) cpSync(join(root, "install", f), join(root, "dist", f)); // also release assets of their own
const sha = createHash("sha256").update(readFileSync(zip)).digest("hex");
console.log(`\n${zip}\n  size ${statSync(zip).size} bytes\n  sha256 ${sha}`);
for (const f of ["user.css", "theme.js"]) console.log(`  ${f}: ${statSync(join(out, f)).size} bytes`);
