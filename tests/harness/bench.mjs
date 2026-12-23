/**
 * Repeatable UI benchmark on the mocked page: node tests/harness/bench.mjs [buildDir] [--json out.json]
 * Point buildDir at a folder with another theme.js/user.css to compare two builds with identical data.
 */
import { writeFileSync } from "node:fs";
import { launch } from "./driver.mjs";
import { seedHistory } from "./seed.mjs";

const args = process.argv.slice(2);
const jsonAt = args.indexOf("--json");
const out = jsonAt >= 0 ? args[jsonAt + 1] : null;
const build = args[0] && !args[0].startsWith("--") ? args[0] : undefined;
const b = await launch({ build });
const res = {};
const r1 = (n) => Math.round(n * 10) / 10;

/** Counts DOM churn per region, layout shifts and long tasks while `fn` runs. */
const install = () => b.evaluate(() => {
  const c = (window.__c = { home: 0, dock: 0, center: 0, cls: 0, long: 0, longMax: 0 });
  const region = (n) => (n.closest?.(".oh-home") ? "home" : n.closest?.(".ob-dock") ? "dock" : n.closest?.(".ob-center") ? "center" : null);
  new MutationObserver((l) => { for (const m of l) { const k = m.target.nodeType === 1 && region(m.target); if (k) for (const a of m.addedNodes) if (a.nodeType === 1) c[k] += 1 + a.querySelectorAll("*").length; } }).observe(document.body, { childList: true, subtree: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) c.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { c.long++; c.longMax = Math.max(c.longMax, e.duration); } }).observe({ type: "longtask", buffered: true });
});
const phase = async (name, n, fn) => {
  await b.evaluate(() => { for (const k in window.__c) window.__c[k] = 0; });
  const m0 = await b.metrics(), q0 = await b.evaluate("__mock.requests.length");
  await fn();
  const m1 = await b.metrics(), c = await b.evaluate("({...window.__c})"), q1 = await b.evaluate("__mock.requests.length");
  res[name] = { per: n, taskMs: r1(((m1.TaskDuration - m0.TaskDuration) * 1000) / n), scriptMs: r1(((m1.ScriptDuration - m0.ScriptDuration) * 1000) / n), layouts: r1((m1.LayoutCount - m0.LayoutCount) / n), styleRecalcs: r1((m1.RecalcStyleCount - m0.RecalcStyleCount) / n), newNodesHome: r1(c.home / n), newNodesDock: r1(c.dock / n), newNodesCenter: r1(c.center / n), requests: r1((q1 - q0) / n), cls: Math.round(c.cls * 10000) / 10000, longTasks: c.long, longestMs: r1(c.longMax) };
};

try {
  await b.open("?tracks=400&library=600");
  await seedHistory(b, 3000);

  await b.open("?tracks=400&library=600&latency=60", "document.querySelectorAll('.oh-card').length > 3");
  await b.sleep(2500);
  await install(); await b.sleep(200);
  const boot = await b.metrics();
  res.boot = await b.evaluate(() => ({ requests: __mock.requests.length, duplicateRequests: __mock.requests.length - new Set(__mock.requests.map((r) => r.kind + JSON.stringify(r.detail))).size, playbackCommands: __mock.commands.length, cls: Math.round(window.__c.cls * 10000) / 10000, longTasks: window.__c.long, longestMs: Math.round(window.__c.longMax) }));
  res.boot.scriptMs = r1(boot.ScriptDuration * 1000); res.boot.taskMs = r1(boot.TaskDuration * 1000); res.boot.nodes = boot.Nodes;

  await phase("playing, per second", 10, () => b.sleep(10_000));
  await phase("track change", 10, async () => { for (let i = 1; i <= 10; i++) { await b.evaluate((n) => __mock.remote.song(n), i); await b.sleep(500); } });
  await phase("pause / resume", 10, async () => { for (let i = 0; i < 10; i++) { await b.evaluate((v) => __mock.remote.pause(v), i % 2 === 0); await b.sleep(150); } });
  await phase("unrelated setting change", 6, async () => { for (let i = 0; i < 6; i++) { await b.evaluate(() => document.querySelector(".ob-dock-time.is-right").click()); await b.sleep(150); } });

  await b.click(".ob-center-tab:nth-child(3)"); await b.sleep(600);
  res.queueScroll = await b.evaluate(async () => { const s = document.querySelector(".ob-center-body"); const list = [s, ...s.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY)); if (!list) return null; list.scrollTop = 600; await new Promise((r) => setTimeout(r, 200)); const before = list.scrollTop; __mock.remote.queue(); await new Promise((r) => setTimeout(r, 700)); return { before, after: list.isConnected ? list.scrollTop : 0 }; });
  await phase("queue event, queue tab open", 10, async () => { for (let i = 0; i < 10; i++) { await b.evaluate(() => __mock.remote.queue()); await b.sleep(250); } });
  await b.click(".ob-center-tab:nth-child(1)");

  const leak = () => b.evaluate(() => __OBSIDIAN__.inspector().then((i) => ({ ...i.counters, subs: Object.values(i.subscriptions).reduce((a, x) => a + (typeof x === "number" ? x : 0), 0) })));
  const l0 = await leak(), n0 = (await b.metrics()).Nodes;
  await phase("leave and re-open Home", 20, async () => { for (let i = 0; i < 20; i++) { await b.evaluate(() => { __mock.state.x = 1; Spicetify.Platform.History.push("/search"); }); await b.sleep(60); await b.evaluate(() => Spicetify.Platform.History.push("/")); await b.sleep(240); } });
  await b.sleep(800); await b.send("HeapProfiler.collectGarbage");
  res.leak = { before: l0, after: await leak(), nodesBefore: n0, nodesAfter: (await b.metrics()).Nodes };
  res.errors = [...new Set(b.errors)];
} finally { await b.close(); }
console.log(JSON.stringify(res, null, 1));
if (out) writeFileSync(out, JSON.stringify(res, null, 1));
