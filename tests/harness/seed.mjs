/** Fills the harness profile's local history with deterministic events; aggregates are rebuilt by the app itself on the next start. */
import { hashAccountId } from "../../src/history/tracker.ts";

export async function seedHistory(b, n = 3000) {
  // the app creates the database; opening it earlier would create an empty version 1
  for (let i = 0; i < 100 && !(await b.evaluate(async () => (await indexedDB.databases()).some((d) => d.name === "obsidian-history" && d.version > 1))); i++) await b.sleep(50);
  await b.evaluate(async (count, account) => {
    const db = await new Promise((ok, no) => { const r = indexedDB.open("obsidian-history"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const tx = db.transaction(["events", "meta"], "readwrite"), st = tx.objectStore("events"), all = __mock.all, now = Date.now();
    for (let i = 0; i < count; i++) {
      const t = all[Math.floor(rnd() ** 2 * Math.min(60, all.length))], startTs = now - 600_000 - Math.floor(rnd() * 60 * 86_400_000), listenedMs = 20_000 + Math.floor(rnd() * 180_000), endTs = startTs + listenedMs, d = new Date(endTs);
      st.put({ id: "seed" + i, uri: t.uri, trackId: t.uri.split(":")[2], title: t.name, artists: t.artists.map((a) => ({ name: a.name, uri: a.uri })), album: t.album.name, albumUri: t.album.uri, contextUri: "", durationMs: t.duration.milliseconds, sessionId: "s" + Math.floor(startTs / 3_600_000), startTs, endTs, listenedMs, qualified: listenedMs >= 30_000, completed: listenedMs > 150_000, skipped: false, replay: false, seeks: 0, pauses: 0, endReason: "trackchange", source: "observed", kind: "music", accountHash: account, dayKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, schema: 2 });
    }
    tx.objectStore("meta").put({ key: "schema", version: db.version, aggregatesDirty: true });
    await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); });
    db.close();
  }, n, hashAccountId("spotify:user:harness"));
}
