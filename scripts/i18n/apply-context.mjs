// Idempotently appends the Dynamic & Context-Aware Home strings (greetings, messages, personalization, picks) to every locale.
// Usage: node scripts/i18n/apply-context.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LOCALES } from "./home-ui.mjs";
import { GREET_A } from "./home-greetings-a.mjs";
import { GREET_B } from "./home-greetings-b.mjs";
import { CTX, CTX_PLURALS } from "./home-context.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FILES = { "en-US": "en.ts", "pl-PL": "pl.ts", "de-DE": "locales/de.ts", "fr-FR": "locales/fr.ts", "es-ES": "locales/es.ts", "it-IT": "locales/it.ts", "pt-BR": "locales/pt-BR.ts", "uk-UA": "locales/uk.ts", "cs-CZ": "locales/cs.ts", "nl-NL": "locales/nl.ts", "tr-TR": "locales/tr.ts", "ja-JP": "locales/ja.ts", "ko-KR": "locales/ko.ts", "zh-CN": "locales/zh-CN.ts", "id-ID": "locales/id.ts" };
const GREET = { ...GREET_A, ...GREET_B };

const entries = (loc, idx) => {
  const out = {};
  for (const [period, rows] of Object.entries(GREET)) {
    if (rows.length !== 8) throw new Error(`${period}: ${rows.length} variants`);
    rows.forEach((row, v) => { if (row.length !== 15) throw new Error(`${period}.${v + 1}: ${row.length} columns`); out[`home.greet.${period}.${v + 1}`] = row[idx]; });
  }
  for (const [k, row] of Object.entries(CTX)) { if (row.length !== 15) throw new Error(`${k}: ${row.length} columns`); out[k] = row[idx]; }
  for (const [k, per] of Object.entries(CTX_PLURALS)) for (const [cat, s] of Object.entries(per[loc])) out[`${k}_${cat}`] = s;
  return out;
};

LOCALES.forEach((loc, idx) => {
  const path = join(root, "src/i18n", FILES[loc]);
  let src = readFileSync(path, "utf8");
  const add = Object.entries(entries(loc, idx)).filter(([k]) => !new RegExp(`^\\s*"?${k.replace(/\./g, "\\.")}"?\\s*:`, "m").test(src));
  if (!add.length) return;
  const block = `  // Home 6.1.0-beta.2: dynamic & context-aware\n${add.map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join("\n")}\n`;
  const end = src.lastIndexOf("};");
  src = src.slice(0, end).replace(/\s*$/, "\n") + block + src.slice(end);
  writeFileSync(path, src);
  console.log(`${loc}: +${add.length}`);
});
