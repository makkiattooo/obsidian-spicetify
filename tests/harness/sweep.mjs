/**
 * Every Home module at every kind of size: nothing cut off, nothing outside its card, no errors.
 *   node tests/harness/sweep.mjs [type,type]     SHOTS=<dir> saves one screenshot per size, W=2200 a wide window (12 columns)
 */
import { readFileSync, readdirSync } from "node:fs";
import { launch } from "./driver.mjs";
import { seedHistory } from "./seed.mjs";

const SIZES = [[2, 1], [2, 2], [3, 1], [3, 3], [4, 2], [2, 5], [6, 3], [12, 1], [8, 5], [12, 6]];
const dir = new URL("../../src/dashboard/modules/", import.meta.url);
const TYPES = readdirSync(dir).flatMap((f) => [...readFileSync(new URL(f, dir), "utf8").matchAll(/(?:type: |(?:rankedModule|feedModule|tileModule|chartModule|entityModule|trackModule|historyList)\()"([a-z]+(?:-[a-z]+)*)"/g)].map((m) => m[1]))
  .filter((v, i, a) => a.indexOf(v) === i);

export async function sweep(b, types = TYPES, onSize = null) {
  const bad = [];
  const long = "?tracks=60&library=60&long=1";
  await b.open(long, "document.querySelector('.oh-card')"); await seedHistory(b);
  for (const [w, hh] of SIZES) {
    // all modules of one size on one page: rows of modules, a preset the user never has
    const per = Math.floor(12 / w);
    const modules = types.map((type, i) => ({ id: "s" + i, type, x: (i % per) * w, y: Math.floor(i / per) * hh, w, h: hh, config: {} }));
    const cfg = { dashboardLayouts: { sweep: { schemaVersion: 1, id: "sweep", name: "sweep", columns: 12, autoCompact: false, modules, updatedAt: 1 } }, activeLayoutId: "sweep", homeUiRev: 99 };
    // written before the app starts, so the previous page cannot save over it
    const { identifier } = await b.send("Page.addScriptToEvaluateOnNewDocument", { source: `{ const k = "obsidian:config:v9", cur = JSON.parse(localStorage.getItem(k) || "{}"); localStorage.setItem(k, JSON.stringify({ ...cur, ...${JSON.stringify(cfg)} })); }` });
    await b.open(long, "document.querySelector('.oh-card')"); await b.sleep(1800);
    await b.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    const found = await b.evaluate(() => [...document.querySelectorAll(".oh-grid > .oh-card")].map((card) => {
      const type = card.dataset.modType ?? card.dataset.modId, box = card.getBoundingClientRect(), body = card.querySelector(".oh-card-body");
      const issues = [];
      if (body.querySelector(".oh-empty.is-error")) issues.push("error state: " + body.querySelector(".oh-empty.is-error").textContent.slice(0, 160));
      // a control is cut when part of it lies outside the card or outside an ancestor that clips
      for (const el of card.querySelectorAll(".oh-card-body :is(button, input, select, [role=slider])")) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
        let clip = { l: box.left, t: box.top, r: box.right, b: box.bottom }, scrolls = false;
        for (let n = el.parentElement; n && n !== card; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (s.overflow === "visible" && s.overflowY === "visible" && s.overflowX === "visible") continue;
          if (/auto|scroll/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) { scrolls = true; break; }
          const c = n.getBoundingClientRect();
          clip = { l: Math.max(clip.l, c.left), t: Math.max(clip.t, c.top), r: Math.min(clip.r, c.right), b: Math.min(clip.b, c.bottom) };
        }
        if (!scrolls && (r.left < clip.l - 1.5 || r.top < clip.t - 1.5 || r.right > clip.r + 1.5 || r.bottom > clip.b + 1.5)) issues.push("cut: " + (el.className || el.tagName).toString().slice(0, 40) + " " + (el.getAttribute("aria-label") ?? el.textContent).slice(0, 20));
      }
      if (body.scrollWidth > body.clientWidth + 1) issues.push("sideways overflow " + (body.scrollWidth - body.clientWidth));
      const hidden = body.scrollHeight - body.clientHeight;
      if (hidden > 4) issues.push("hidden below " + hidden);
      return { type, issues: [...new Set(issues)].slice(0, 4) };
    }));
    if (found.length !== types.length) bad.push({ size: `${w}x${hh}`, type: "*", issues: [`${found.length} of ${types.length} cards mounted`] });
    for (const f of found) if (f.issues.length) bad.push({ size: `${w}x${hh}`, ...f });
    if (onSize) await onSize(`${w}x${hh}`);
  }
  return bad;
}

if (process.argv[1]?.endsWith("sweep.mjs")) {
  const b = await launch({ width: Number(process.env.W) || 1440, height: 2400 });
  try {
    const bad = await sweep(b, process.argv[2]?.split(",") ?? TYPES, process.env.SHOTS ? (s) => b.shot(`${process.env.SHOTS}/${s}.png`) : null);
    console.log(`${TYPES.length} modules, ${SIZES.length} sizes`);
    const by = {};
    for (const x of bad) (by[x.type] ??= []).push(`${x.size}: ${x.issues.join(" | ")}`);
    for (const [k, v] of Object.entries(by)) console.log(k + "\n  " + v.join("\n  "));
    console.log("console errors:", b.errors.length, b.errors.slice(0, 6));
    process.exitCode = bad.length || b.errors.length ? 1 : 0;
  } finally { await b.close(); }
}
