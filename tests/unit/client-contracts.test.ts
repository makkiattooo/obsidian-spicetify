/** Rules learned from the real client that a plain mock does not enforce. Each one was a bug users could see. */
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { SpotifyPlatform } from "../../src/platform/spotify.ts";
import { DEFAULT_CONFIG } from "../../src/state/config.ts";
import { ThemeEngine } from "../../src/design-system/theme.ts";
// @ts-expect-error plain script without type declarations
import { defer, restore, stateOf } from "../../scripts/marketplace-defer.mjs";

const dir = join(import.meta.dirname, "..", "..", "styles");
const css = readdirSync(dir).filter((f) => f.endsWith(".css")).map((f) => readFileSync(join(dir, f), "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith("@"));

describe("contracts with the Spotify client", () => {
  const g = globalThis as any, before = g.Spicetify;
  afterEach(() => { g.Spicetify = before; });

  it("never listens to an event that needs a uri without giving one, and removes every listener again", () => {
    const live: string[] = [];
    const em = (api: string) => ({ addListener: (n: string, _f: unknown, o?: any) => { assert.ok(!/^update_(item|artist_view)$/.test(n) || o?.uri, `${api}.${n} without a uri`); live.push(api + n); }, removeListener: (n: string) => { live.splice(live.indexOf(api + n), 1); } });
    const L = em("library"), P = em("playlist"), R = em("rootlist");
    g.Spicetify = { Player: { addEventListener() {}, removeEventListener() {} }, LocalStorage: {}, Platform: { LibraryAPI: { getEvents: () => L }, PlaylistAPI: { getEvents: () => P }, RootlistAPI: { getEvents: () => R } } };
    const p = new SpotifyPlatform();
    p.connect();
    assert.ok(live.includes("libraryupdate"), "library changes are still noticed");
    p.disconnect();
    assert.deepEqual(live, []);
  });

  it("sorts the library by item type, not by the client's numeric filter ids", async () => {
    const asked: any[] = [];
    const items = ["album", "artist", "playlist", "album"].map((type, i) => ({ type, uri: `spotify:${type}:${i}`, name: type + i }));
    g.Spicetify = { Platform: { LibraryAPI: { getContents: async (o: any) => { asked.push(o); return { items }; } } } };
    const p = new SpotifyPlatform();
    assert.deepEqual((await p.libraryItems("albums")).map((x) => x.uri), ["spotify:album:0", "spotify:album:3"]);
    assert.deepEqual((await p.libraryItems("artists")).map((x) => x.uri), ["spotify:artist:1"]);
    assert.ok(asked.every((o) => !o.filters?.length));
  });

  it("mutes and restores the volume without Spicetify's toggleMute, which does nothing in the current client", () => {
    let vol = 0.4;
    g.Spicetify = { Player: { getVolume: () => vol, getMute: () => vol === 0, setVolume: (v: number) => { vol = v; }, toggleMute() {} } };
    const p = new SpotifyPlatform();
    p.toggleMute();
    assert.equal(vol, 0);
    p.toggleMute();
    assert.equal(vol, 0.4);
    vol = 0; // muted elsewhere, the earlier volume is unknown
    new SpotifyPlatform().toggleMute();
    assert.ok(vol > 0);
  });
});

describe("stylesheet rules that keep the client fast and usable", () => {
  it("no attribute-substring selector is the ancestor of a universal selector (every class change then re-matches the page)", () => {
    const bad = selectors.flatMap((s) => s.split(/,(?![^(]*\))/)).filter((s) => /\[class[*^$~]=[^\]]+\]\s+(>\s*)?\*/.test(s) && !s.includes(".oh-dialog-root"));
    assert.deepEqual(bad, []);
  });

  it("route-dependent rules end in a plain class, so changing the route does not re-match the page", () => {
    const bad = selectors.flatMap((s) => s.split(/,(?![^(]*\))/)).filter((s) => s.includes("data-ob-route") && /(\[role="grid"\]|\[class\*="actionBar[^\]]*\])/.test(s));
    assert.deepEqual(bad, []);
  });

  it("the native page is never hidden with visibility (Spotify then stops loading it)", () => {
    const bad = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /main-view-container/.test(m[1]) && /[^-]visibility:\s*hidden/.test(" " + m[2])).map((m) => m[1].trim());
    assert.deepEqual(bad, []);
  });

  it("no universal rule gives elements a non-zero transition (every style change would start one)", () => {
    const bad = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /(^|[\s,])\*(::?[\w-]+)?\s*(,|$)/.test(m[1].trim()) && !/\.o[bh]-[\w-]+ \*/.test(m[1]) && /transition(-duration)?:[^;]*[1-9]\d*m?s/.test(m[2])).map((m) => m[1].trim());
    assert.deepEqual(bad, []);
  });

  it("row height of virtualised track lists is never changed", () => {
    assert.ok(!/--row-height\s*:/.test(css));
  });
});

describe("theme tokens", () => {
  it("artwork accent wins over the custom colour only when it is switched on", () => {
    const set = new Map<string, string>();
    const g = globalThis as any, doc = g.document;
    g.document = { documentElement: { style: { setProperty: (k: string, v: string) => set.set(k, v), removeProperty: (k: string) => set.delete(k) }, getAttribute: () => null, hasAttribute: () => false, setAttribute() {}, removeAttribute() {}, toggleAttribute() {}, classList: { toggle() {}, add() {}, remove() {} } } };
    try {
      const e = new ThemeEngine() as any;
      e.dynamicHex = "#e7a341";
      const cfg = { ...DEFAULT_CONFIG, accentOverride: "#e4e4e7", performanceMode: "balanced" } as any;
      e.applyNow({ ...cfg, dynamicAccent: true });
      assert.equal(set.get("--ob-accent"), "#e7a341");
      e.applyNow({ ...cfg, dynamicAccent: false });
      assert.equal(set.get("--ob-accent"), "#e4e4e7");
    } finally { g.document = doc; }
  });
});

describe("marketplace-defer", () => {
  const code = 'x();await Promise.all([Nt("extension",0),Nt("theme",0),Nt("app",0)]);y()';
  it("removes only the start-up download and restores the file exactly", () => {
    assert.equal(stateOf(code), "preloading");
    const d = defer(code);
    assert.equal(stateOf(d), "deferred");
    assert.ok(d.startsWith("x();") && d.endsWith(";y()"));
    assert.equal(restore(d), code);
    assert.equal(stateOf("another version"), "unknown");
  });
});
