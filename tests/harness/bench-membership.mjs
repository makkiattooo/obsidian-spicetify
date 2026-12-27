/**
 * Cost of "is this track saved?" on the mocked client: node tests/harness/bench-membership.mjs [buildDir]
 * The mock answers after `latency` ms; "kB" is the size of the answers as JSON (the real transfer is compressed).
 */
import { launch } from "./driver.mjs";

const build = process.argv[2], rows = [];
const b = await launch({ build });
const route = "/playlist/" + "pl0000Aa0Bb1Cc2Dd3Ee4Ff5Gg6Hh7".slice(0, 22);
try {
  for (const curation of [1, 0]) {
    const count = () => b.evaluate(() => {
      const by = {};
      for (const r of __mock.requests) if (/playlist\.getContents|rootlist|library\.contains|curation/.test(r.kind)) by[r.kind] = (by[r.kind] ?? 0) + 1;
      return { by, total: Object.values(by).reduce((a, n) => a + n, 0) };
    });
    // every playlist read is one track object per entry; measured on the same mock objects the theme receives
    const bytes = () => b.evaluate(async () => {
      let n = 0;
      for (const r of __mock.requests) if (r.kind === "playlist.getContents") n += JSON.stringify(__held.get(r.detail) ?? []).length;
      return Math.round(n / 1024);
    });
    await b.open(`?tracks=300&library=600&size=200&member=1&curation=${curation}&latency=60&route=${route}`, "document.querySelector('.ob-tl-row .ob-member')");
    const t0 = Date.now();
    // without CurationAPI a track that is not liked stays "unknown" on purpose, so there is nothing to wait for
    if (curation) await b.evaluate(() => new Promise((done) => { const end = Date.now() + 20_000, tick = () => ([...document.querySelectorAll(".ob-tl-row .ob-member")].every((e) => e.dataset.state !== "unknown") || Date.now() > end ? done(1) : setTimeout(tick, 25)); tick(); }));
    const painted = Date.now() - t0;
    await b.sleep(6000);
    const m = await b.metrics(), boot = await count();
    const r = { api: curation ? "CurationAPI" : "no CurationAPI", bootRequests: boot.total, boot: boot.by, bootKB: await bytes(), rowsAnsweredMs: painted, scriptMs: Math.round(m.ScriptDuration * 1000), heapMB: Math.round(m.JSHeapUsedSize / 1048576) };
    for (let i = 0; i < 5; i++) { await b.evaluate(() => Spicetify.Platform.History.push("/collection/tracks")); await b.sleep(500); await b.evaluate((p) => Spicetify.Platform.History.push(p), route); await b.sleep(500); }
    const later = await count();
    r.after10ViewChanges = later.total - boot.total;
    r.viewChanges = Object.fromEntries(Object.entries(later.by).map(([k, n]) => [k, n - (boot.by[k] ?? 0)]));
    await b.evaluate(() => 1);
    const before = (await count()).total;
    await b.evaluate(() => document.querySelector(".ob-tl-row .ob-member").click()); await b.sleep(4000);
    r.openPanelRequests = (await count()).total - before;
    const ticked = () => b.evaluate(() => [...document.querySelectorAll(".ob-pick[data-uri]")].filter((e) => e.getAttribute("aria-checked") === "true").length);
    r.panelTicked = await ticked();
    await b.key("Escape"); await b.sleep(300);
    // a change made elsewhere must reach the button: take the first track out of everything
    r.sync = await b.evaluate(async () => {
      const row = document.querySelector(".ob-tl-row .ob-member"), uri = row.dataset.obMember;
      for (const [list] of __held) if (__held.get(list).some((t) => t.uri === uri)) await Spicetify.Platform.PlaylistAPI.remove(list, [{ uri }]);
      await Spicetify.Platform.LibraryAPI.remove({ uris: [uri] });
      await new Promise((f) => setTimeout(f, 1500));
      return document.querySelector(`[data-ob-member="${uri}"]`)?.dataset.state;
    });
    rows.push(r);
  }
} finally { await b.close(); }
console.log(JSON.stringify(rows, null, 1));
