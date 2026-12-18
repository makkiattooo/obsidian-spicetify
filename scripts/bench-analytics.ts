// Synthetic benchmark of the analytics core. Usage: node --expose-gc scripts/bench-analytics.ts
import { computeAnalytics, resolveTimeRange } from "../src/history/analytics.ts";
import type { ListenEvent } from "../src/history/tracker.ts";

const NOW = Date.now();
function synth(n: number): ListenEvent[] {
  const out: ListenEvent[] = [];
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const span = 365 * 86_400_000;
  for (let i = 0; i < n; i++) {
    const startTs = NOW - Math.floor(rnd() * span);
    const track = Math.floor(rnd() * 5000), artist = Math.floor(rnd() * 800);
    const listened = 20_000 + Math.floor(rnd() * 200_000);
    out.push({ id: `e${i}`, uri: `spotify:track:${track}`, trackId: String(track), title: `T${track}`, artists: [{ name: `A${artist}`, uri: `spotify:artist:${artist}` }], album: `Al${track % 900}`, albumUri: `spotify:album:${track % 900}`, contextUri: "", durationMs: 220_000, sessionId: `s${Math.floor(startTs / 1_800_000)}`, startTs, endTs: startTs + listened, listenedMs: listened, qualified: listened > 30_000, completed: rnd() > 0.5, skipped: rnd() > 0.85, replay: false, seeks: 0, pauses: 0, endReason: "trackchange", source: "observed", kind: "music", accountHash: "default", dayKey: new Date(startTs).toISOString().slice(0, 10), schema: 2 });
  }
  return out;
}
const gc = (globalThis as { gc?: () => void }).gc;
for (const n of [10_000, 100_000, 1_000_000]) {
  gc?.();
  const mem0 = process.memoryUsage().heapUsed;
  const events = synth(n);
  for (const preset of ["today", "30d", "all"] as const) {
    const win = resolveTimeRange(preset, NOW, undefined, NOW - 365 * 86_400_000);
    const inWin = events.filter((e) => e.endTs >= win.from && e.startTs <= win.to);
    const t0 = performance.now();
    computeAnalytics(inWin, win, {});
    const ms = performance.now() - t0;
    console.log(`${String(n).padStart(9)} events | window ${preset.padEnd(5)} (${String(inWin.length).padStart(8)} in window) | compute ${ms.toFixed(1)} ms`);
  }
  console.log(`          heap for synthetic events: ${((process.memoryUsage().heapUsed - mem0) / 1048576).toFixed(0)} MB`);
}
