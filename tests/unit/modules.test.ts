/** Every Home module: complete schema, valid defaults, texts for each option, sizes inside the limits. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDefaultRegistry } from "../../src/dashboard/modules/index.ts";
import { BUILTIN_DASHBOARD_PRESETS, createPresetLayout } from "../../src/dashboard/presets.ts";
import { sizesOf } from "../../src/dashboard/form.ts";
import { isoWeek } from "../../src/dashboard/modules/utility.ts";
import { en } from "../../src/i18n/en.ts";

const has = (k: string) => k in en;
describe("home modules", () => {
  const all = createDefaultRegistry().all();
  it("have a name, a description and texts for every option", () => {
    const missing: string[] = [];
    for (const d of all) for (const k of [`mod.${d.type}`, `moddesc.${d.type}`, ...d.configSchema.flatMap((f) => [f.label, ...(f.options ?? []).map((o) => o.label)])]) if (!has(k)) missing.push(`${d.type}: ${k}`);
    assert.deepEqual(missing, []);
  });
  it("start from defaults their own form accepts", () => {
    for (const d of all) for (const f of d.configSchema) {
      const v = d.defaultConfig[f.key];
      if (f.common || v === undefined) { assert.ok(f.common || f.type === "boolean", `${d.type}.${f.key} has no default`); continue; }
      const values = (f.options ?? []).map((o) => o.value);
      if (f.type === "select" && !f.load) assert.ok(values.includes(String(v)), `${d.type}.${f.key}`);
      if (f.type === "multi") assert.ok((v as string[]).every((x) => values.includes(x)), `${d.type}.${f.key}`);
      if (f.type === "number") assert.ok(Number(v) >= f.min! && Number(v) <= f.max!, `${d.type}.${f.key}`);
    }
  });
  it("offer different sizes within their limits", () => {
    for (const d of all) {
      const s = sizesOf(d);
      assert.ok(s.some((x) => x.size.w === d.defaultSize.w && x.size.h === d.defaultSize.h), d.type);
      assert.equal(new Set(s.map((x) => `${x.size.w}x${x.size.h}`)).size, s.length, d.type);
      for (const { size } of s) assert.ok(size.w >= d.minSize.w && size.w <= d.maxSize.w && size.h >= d.minSize.h && size.h <= d.maxSize.h, d.type);
    }
  });
  it("presets use known modules at allowed sizes and known options", () => {
    const bad: string[] = [];
    const by = new Map(all.map((d) => [d.type, d]));
    for (const p of BUILTIN_DASHBOARD_PRESETS) for (const m of createPresetLayout(p).modules) {
      const d = by.get(m.type);
      assert.ok(d, m.type);
      if (!(m.w >= d.minSize.w && m.w <= d.maxSize.w && m.h >= d.minSize.h && m.h <= d.maxSize.h)) bad.push(`${p}: ${m.id} ${m.w}x${m.h}`);
      for (const k of Object.keys(m.config)) assert.ok(d.configSchema.some((f) => f.key === k), `${p}: ${m.id}.${k}`);
    }
    assert.deepEqual(bad, []);
  });
  it("ISO week numbers", () => {
    assert.equal(isoWeek(new Date(2026, 0, 1)), 1);
    assert.equal(isoWeek(new Date(2027, 0, 1)), 53);
    assert.equal(isoWeek(new Date(2026, 11, 23)), 52);
  });
});
