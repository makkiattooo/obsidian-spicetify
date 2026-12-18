// Idempotently appends sidebar strings and the 50 individual module descriptions to every locale dictionary.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LOCALES } from "./home-ui.mjs";
import { SIDEBARS } from "./home-sidebars.mjs";
import { MODDESC_A } from "./home-moddesc-a.mjs";
import { MODDESC_B } from "./home-moddesc-b.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FILES = { "en-US": "en.ts", "pl-PL": "pl.ts", "de-DE": "locales/de.ts", "fr-FR": "locales/fr.ts", "es-ES": "locales/es.ts", "it-IT": "locales/it.ts", "pt-BR": "locales/pt-BR.ts", "uk-UA": "locales/uk.ts", "cs-CZ": "locales/cs.ts", "nl-NL": "locales/nl.ts", "tr-TR": "locales/tr.ts", "ja-JP": "locales/ja.ts", "ko-KR": "locales/ko.ts", "zh-CN": "locales/zh-CN.ts", "id-ID": "locales/id.ts" };
const EXTRA = {
  "home.library.size": ["Size {w}×{h} (min {minw}×{minh})", "Rozmiar {w}×{h} (min. {minw}×{minh})", "Größe {w}×{h} (min. {minw}×{minh})", "Taille {w}×{h} (min. {minw}×{minh})", "Tamaño {w}×{h} (mín. {minw}×{minh})", "Dimensione {w}×{h} (min. {minw}×{minh})", "Tamanho {w}×{h} (mín. {minw}×{minh})", "Розмір {w}×{h} (мін. {minw}×{minh})", "Velikost {w}×{h} (min. {minw}×{minh})", "Formaat {w}×{h} (min. {minw}×{minh})", "Boyut {w}×{h} (en az {minw}×{minh})", "サイズ {w}×{h}（最小 {minw}×{minh}）", "크기 {w}×{h} (최소 {minw}×{minh})", "大小 {w}×{h}（最小 {minw}×{minh}）", "Ukuran {w}×{h} (min. {minw}×{minh})"],
  "home.library.needsHistory": ["Needs local listening history, which is turned off.", "Wymaga lokalnej historii słuchania, która jest wyłączona.", "Benötigt den lokalen Hörverlauf, der ausgeschaltet ist.", "Nécessite l'historique d'écoute local, actuellement désactivé.", "Necesita el historial de escucha local, que está desactivado.", "Richiede la cronologia di ascolto locale, che è disattivata.", "Precisa do histórico de escuta local, que está desativado.", "Потребує локальної історії прослуховування, яку вимкнено.", "Vyžaduje místní historii poslechu, která je vypnutá.", "Vereist de lokale luistergeschiedenis, die uit staat.", "Yerel dinleme geçmişi gerekir; şu an kapalı.", "ローカル再生履歴が必要ですが、現在オフです。", "로컬 청취 기록이 필요하지만 꺼져 있습니다.", "需要本地收听历史，但目前已关闭。", "Membutuhkan riwayat dengar lokal, yang sedang nonaktif."],
  "home.library.configurable": ["{n} options", "Opcje: {n}", "{n} Optionen", "{n} options", "{n} opciones", "{n} opzioni", "{n} opções", "Опцій: {n}", "Možnosti: {n}", "{n} opties", "{n} seçenek", "{n} 件のオプション", "옵션 {n}개", "{n} 个选项", "{n} opsi"],
};
const entries = (idx) => {
  const out = {};
  for (const [k, v] of Object.entries(SIDEBARS)) { if (v.length !== 15) throw new Error(`${k}: ${v.length}`); out[k] = v[idx]; }
  for (const [k, v] of Object.entries(EXTRA)) { if (v.length !== 15) throw new Error(`${k}: ${v.length}`); out[k] = v[idx]; }
  for (const [k, v] of Object.entries({ ...MODDESC_A, ...MODDESC_B })) { if (v.length !== 15) throw new Error(`moddesc.${k}: ${v.length}`); out[`moddesc.${k}`] = v[idx]; }
  return out;
};
LOCALES.forEach((loc, idx) => {
  const path = join(root, "src/i18n", FILES[loc]);
  let src = readFileSync(path, "utf8");
  const add = Object.entries(entries(idx)).filter(([k]) => !new RegExp(`^\\s*"?${k.replace(/\./g, "\\.")}"?\\s*:`, "m").test(src));
  if (!add.length) return;
  const block = `  // Home 6.1.0-beta.2: sidebars + individual module descriptions\n${add.map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join("\n")}\n`;
  const end = src.lastIndexOf("};");
  src = src.slice(0, end).replace(/\s*$/, "\n") + block + src.slice(end);
  writeFileSync(path, src);
  console.log(`${loc}: +${add.length}`);
});
