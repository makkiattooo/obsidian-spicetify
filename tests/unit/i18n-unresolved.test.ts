import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { en } from "../../src/i18n/en.ts";

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name.endsWith(".ts")) {
      out.push(p);
    } else if (!name.includes(".")) {
      try {
        out.push(...walkTs(p));
      } catch {
        /* not a directory */
      }
    }
  }
  return out;
}

describe("Unresolved i18n key regression guard", () => {
  it("every static t('...') key referenced in src/ exists in en.ts (and therefore all 15 locales)", () => {
    const missing = new Map<string, Set<string>>();
    const re = /\bt\(\s*["']([a-zA-Z0-9_.-]+)["']/g;
    for (const file of walkTs("src")) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(re)) {
        const key = m[1];
        if (!(key in en)) {
          if (!missing.has(key)) missing.set(key, new Set());
          missing.get(key)!.add(file);
        }
      }
    }
    const list = [...missing.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, files]) => `${k} (${[...files].join(", ")})`);
    assert.equal(list.length, 0, `Unresolved i18n keys found:\n${list.join("\n")}`);
  });
});
