// Idempotently appends the Home 6.1.0-beta.2 strings to every locale dictionary (keys already present are skipped).
// Usage: node scripts/i18n/apply-home.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LOCALES, UI, PLURALS } from "./home-ui.mjs";
import { MODULE_NAMES } from "./home-modules.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FILES = { "en-US": "en.ts", "pl-PL": "pl.ts", "de-DE": "locales/de.ts", "fr-FR": "locales/fr.ts", "es-ES": "locales/es.ts", "it-IT": "locales/it.ts", "pt-BR": "locales/pt-BR.ts", "uk-UA": "locales/uk.ts", "cs-CZ": "locales/cs.ts", "nl-NL": "locales/nl.ts", "tr-TR": "locales/tr.ts", "ja-JP": "locales/ja.ts", "ko-KR": "locales/ko.ts", "zh-CN": "locales/zh-CN.ts", "id-ID": "locales/id.ts" };

const entries = (loc, idx) => {
  const out = {};
  for (const [k, v] of Object.entries(UI)) { if (v.length !== 15) throw new Error(`${k}: ${v.length} columns`); out[k] = v[idx]; }
  for (const [t, v] of Object.entries(MODULE_NAMES)) { if (v.length !== 15) throw new Error(`mod.${t}: ${v.length} columns`); out[`mod.${t}`] = v[idx]; }
  for (const [k, perLoc] of Object.entries(PLURALS)) for (const [cat, s] of Object.entries(perLoc[loc])) out[`${k}_${cat}`] = s;
  return out;
};

LOCALES.forEach((loc, idx) => {
  const path = join(root, "src/i18n", FILES[loc]);
  let src = readFileSync(path, "utf8");
  const add = Object.entries(entries(loc, idx)).filter(([k]) => !new RegExp(`^\\s*"?${k.replace(/\./g, "\\.")}"?\\s*:`, "m").test(src));
  if (!add.length) return;
  const block = `\n  // Home 6.1.0-beta.2\n${add.map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join("\n")}\n`;
  const end = src.lastIndexOf("};");
  src = src.slice(0, end).replace(/\s*$/, "\n") + block.slice(1) + src.slice(end);
  writeFileSync(path, src);
  console.log(`${loc}: +${add.length}`);
});
