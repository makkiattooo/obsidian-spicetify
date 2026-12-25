import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../src/state/studio.ts";
import { bindingsOf, canonical, chordOf, conflictsOf, reservedBy } from "../../src/core/actions.ts";
import { place } from "../../src/components/layer.ts";
import { islandGaps, islandVars } from "../../src/layout/islands.ts";
import { TOKENS } from "../../src/state/studio.ts";
import { computeTokens, diagnose, makePalette, SCHEMES } from "../../src/design-system/tokens.ts";
import { contrastRatio, formatColor, hexToHsv, hsvToHex, paletteOf, parseColor, COLOR_FORMATS } from "../../src/core/color.ts";
import { arrange, sectioned, smart, tabsFor, toLibItem } from "../../src/library/model.ts";
import { ClientServices } from "../../src/platform/client.ts";
import { rightsOf } from "../../src/playback/details.ts";
import { readFileSync } from "node:fs";
import { SETTINGS_GROUPS, SETTINGS_NAV, SETTINGS_PAGES } from "../../src/settings/workspace.ts";
import { en } from "../../src/i18n/en.ts";

describe("settings centre", () => {
  const strings = en as Record<string, string>;
  it("every page stands under exactly one entry of one of the two scopes", () => {
    const placed = SETTINGS_NAV.flatMap((n) => n.pages);
    assert.deepEqual([...placed].sort(), [...SETTINGS_PAGES].sort());
    assert.equal(new Set(placed).size, placed.length);
    assert.deepEqual([...new Set(SETTINGS_NAV.map((n) => n.scope))], ["obsidian", "spotify"]);
    assert.equal(SETTINGS_NAV.filter((n) => n.scope === "obsidian").length, 11);
    assert.equal(SETTINGS_NAV.filter((n) => n.scope === "spotify").length, 6);
  });
  it("pages and groups have names, without the repeated Spotify prefix", () => {
    for (const p of SETTINGS_PAGES) { assert.ok(strings[`set.sec.${p}`], p); assert.ok(!/^Spotify\s*:/.test(strings[`set.sec.${p}`]), p); }
    assert.ok(SETTINGS_GROUPS.length > 25);
  });
});

describe("stored settings of schema 9", () => {
  it("falls back to defaults for anything unusable", () => {
    for (const bad of [null, undefined, 5, "x", [], { left: "no", right: 3 }]) {
      assert.deepEqual(S.validateTopbar(bad), S.DEFAULT_TOPBAR);
      assert.deepEqual(S.validateSlots(bad), S.DEFAULT_SLOTS);
      assert.deepEqual(S.validateDockExtra(bad), S.DEFAULT_DOCK_EXTRA);
      assert.deepEqual(S.validateVideo(bad), S.DEFAULT_VIDEO);
      assert.deepEqual(S.validateRules(bad), []);
      assert.deepEqual(S.validateMacros(bad), []);
    }
  });
  it("a second pass changes nothing", () => {
    for (const f of [S.validateTopbar, S.validateSlots, S.validateDockExtra, S.validateIslands, S.validateLib, S.validateFx]) { const once = f(undefined as never); assert.deepEqual(f(once as never), once, f.name); }
  });
  it("keeps one of each module, the search in the middle and Play in the player", () => {
    assert.deepEqual(S.validateTopbar({ left: [], center: ["home", "search", "browse"], right: [] }).center, ["home", "search"]); // Browse is inside the search field
    assert.deepEqual(S.validateTopbar({ left: [], center: ["home", "browse"], right: [] }).center, ["home", "browse"]);
    const top = S.validateTopbar({ left: ["back", "back", "search", "<img>"], center: [], right: ["back", "sep", "sep"] });
    assert.deepEqual([top.left, top.center, top.right], [["back"], ["search"], ["sep", "sep"]]);
    assert.ok(S.validateSlots({ left: ["cover"], center: [], right: [] }).center.includes("play"));
  });
  it("the player switches used before schema 9 become slots", () => {
    const s = S.slotsFromItems({ like: false, shuffle: false, queue: false }, "hidden"), all = [...s.left, ...s.center, ...s.right];
    for (const gone of ["like", "shuffle", "queue", "volume"]) assert.ok(!all.includes(gone), gone);
    for (const kept of ["play", "repeat", "lyrics"]) assert.ok(all.includes(kept), kept);
  });
  it("macros cannot run macros or anything that is not an action name", () => {
    const [m] = S.validateMacros([{ id: "a", name: "A", steps: ["playback.next", "macro.b", "alert(1)", "<b>"] }]);
    assert.deepEqual(m.steps, ["playback.next"]);
  });
  it("an imported theme keeps only colours", () => {
    const t = S.validateTokens({ bg: "#101010", text: "url(https://x)", accent: "red;}", nope: "#ffffff", card: "#1112" });
    assert.deepEqual(t, { bg: "#101010" });
  });
});

describe("shortcuts", () => {
  const key = (o: object) => ({ ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, key: "", code: "", ...o });
  it("one spelling per combination", () => {
    assert.equal(canonical("shift+ctrl+k"), "Ctrl+Shift+K");
    assert.equal(canonical("ctrl+k  g"), "Ctrl+K G");
    assert.equal(chordOf(key({ ctrlKey: true, key: "Control" })), "");
    assert.equal(chordOf(key({ altKey: true, key: "ó", code: "KeyO" })), "Alt+O");
  });
  it("knows what Windows and Spotify need", () => {
    assert.equal(reservedBy("Alt+F4"), "system"); assert.equal(reservedBy("Meta+L"), "system"); assert.equal(reservedBy("Ctrl+Alt+F9"), "");
  });
  it("the user's keys replace the defaults, conflicts need the same place", () => {
    const acts: any = { a: { id: "a", keys: ["Ctrl+1"] }, b: { id: "b", keys: ["Ctrl+2"] }, c: { id: "c", keys: ["Ctrl+3"], context: "home" }, d: { id: "d" } };
    const reg: any = { list: () => Object.values(acts), get: (r: string) => acts[r], has: (r: string) => r in acts };
    const list = bindingsOf(reg, { b: ["ctrl+1"], c: ["Ctrl+1"], d: ["Ctrl+1 X"], gone: ["F9"] });
    assert.deepEqual(list.map((x) => `${x.ref}=${x.seq}`).sort(), ["a=Ctrl+1", "b=Ctrl+1", "c=Ctrl+1", "d=Ctrl+1 X"]);
    const c = conflictsOf(list);
    assert.ok(c.get("a|Ctrl+1")!.some((x) => x.with === "b" && !x.prefix));
    assert.ok(c.get("a|Ctrl+1")!.some((x) => x.with === "d" && x.prefix));
    assert.ok(!c.has("c|Ctrl+1"));
  });
});

describe("placing popups", () => {
  it("always stays inside the window, whatever the anchor", () => {
    for (const vw of [420, 1200]) for (const vh of [300, 900]) for (const x of [0, vw / 2, vw - 20]) for (const y of [0, vh / 2, vh - 20]) for (const side of ["top", "bottom", "left", "right"] as const) for (const align of ["start", "center", "end"] as const) {
      const size = { w: 260, h: 500 }, p = place({ left: x, right: x + 20, top: y, bottom: y + 20 }, size, vw, vh, { side, align });
      const h = Math.min(size.h, p.maxHeight), w = Math.min(size.w, p.maxWidth);
      assert.ok(p.left >= 8 && p.left + w <= vw - 7 && p.top >= 8 && p.top + h <= vh - 7, JSON.stringify({ vw, vh, x, y, side, align, p }));
    }
  });
  it("flips to the side with room", () => assert.equal(place({ left: 0, right: 20, top: 880, bottom: 895 }, { w: 100, h: 200 }, 800, 900).side, "top"));
});

describe("islands", () => {
  const vars = (i: object, x: object = {}) => islandVars({ islands: { ...S.DEFAULT_ISLANDS, ...i }, radius: 12, gap: 8, swap: false, left: true, right: true, full: "none", dockAt: "bottom", dockFlat: false, dockRadius: 12, ...x });
  it("separate panels keep every corner, a joined edge has one line and no radius", () => {
    assert.equal(vars({})["--isl-m-r"], "12px 12px 12px 12px");
    const v = vars({ left: true });
    assert.equal(v["--isl-m-r"], "0px 12px 12px 0px"); assert.equal(v["--isl-l-r"], "12px 0px 0px 12px");
    assert.equal(v["--isl-l-w"].split(" ")[1], "0px"); assert.equal(v["--isl-m-w"].split(" ")[3], "1px");
  });
  it("a closed panel leaves no open edge and swapped panels mirror", () => {
    assert.equal(vars({ right: true }, { right: false })["--isl-m-r"], "12px 12px 12px 12px");
    assert.equal(vars({ left: true }, { swap: true })["--isl-m-r"], "12px 0px 0px 12px");
  });
  it("joined sides have no gap", () => assert.deepEqual(islandGaps({ ...S.DEFAULT_ISLANDS, left: true, outer: 3 }, 8), { left: 0, right: 8, dock: 8, top: 8, outer: 3 }));
});

describe("theme tokens", () => {
  it("every generated palette is complete and readable", () => {
    for (const s of SCHEMES) for (const light of [false, true]) for (const seed of ["#1db954", "#ff3b30", "#3344ff", "#808080"]) {
      if (s === "amoled" && light) continue;
      const p = makePalette(seed, s, light), t = computeTokens(p.base, p.tokens);
      for (const k of TOKENS) assert.ok(t[k], `${s} ${k}`);
      assert.ok(contrastRatio(t.text, t.main) >= 4.5, `${s} ${light} ${seed} text`);
    }
  });
  it("finds a pair that cannot be read and proposes one that can", () => {
    const p = makePalette("#1db954", "mono", false), t = computeTokens(p.base, { ...p.tokens, text: "#202020" }), f = diagnose(t).find((x) => x.token === "text")!;
    assert.ok(f && f.ratio < f.need);
    assert.ok(!diagnose({ ...t, text: f.fix }).some((x) => x.token === "text"));
  });
});

describe("colours", () => {
  it("every format can be read back", () => {
    for (const c of ["#1db954", "#000000", "#ffffff", "#7f3aa1"]) {
      for (const f of COLOR_FORMATS) { const back = parseColor(formatColor(c, f)); assert.ok(back, `${f} ${formatColor(c, f)}`); for (const i of [1, 3, 5]) assert.ok(Math.abs(parseInt(back.slice(i, i + 2), 16) - parseInt(c.slice(i, i + 2), 16)) <= 4, `${c} ${f} ${back}`); }
      const v = hexToHsv(c); assert.equal(hsvToHex(v.h, v.s, v.v), c);
    }
    for (const bad of ["", "javascript:1", "url(x)", "#12", "rgb(a,b,c)"]) assert.equal(parseColor(bad), null, bad);
  });
  it("a picture gives its own colours", () => {
    const px: number[] = []; for (let i = 0; i < 400; i++) px.push(...(i % 2 ? [220, 30, 40, 255] : [20, 60, 200, 255]));
    assert.ok(paletteOf(px).length >= 2); assert.deepEqual(paletteOf([]), []);
  });
});

describe("library", () => {
  const now = Date.parse("2026-06-01"), ago = (d: number) => new Date(now - d * 86_400_000).toISOString();
  const it1 = (id: string, type: string, o: object = {}) => toLibItem({ uri: `spotify:${type}:${id}`, type, name: id, ...o })!;
  const items = [it1("A", "playlist", { lastPlayedAt: ago(2), isOwnedBySelf: true }), it1("B", "album", { lastPlayedAt: ago(200), artists: [{ name: "Zoë" }] }), it1("C", "album", { artists: [{ name: "Abe" }] }), it1("D", "artist", { pinned: true }), it1("F", "folder")];
  const facts = { downloaded: (u: string) => u.endsWith(":C"), top: ["d", "abe"], now };
  const ids = (l: any[]) => l.map((x) => x.name).join("");
  it("smart filters use dates, ownership and downloads only", () => {
    assert.deepEqual(["never", "month", "forgotten", "downloaded", "own", "top"].map((k) => ids(smart(items, k, facts))), ["CD", "A", "B", "C", "A", "DC"]);
  });
  it("pinned entries lead; text ignores accents", () => {
    assert.equal(ids(arrange(items, { tab: "all", text: "", sort: "name", hidePodcasts: false })), "DABCF");
    assert.equal(ids(arrange(items, { tab: "album", text: "zoe", sort: "name", hidePodcasts: false })), "B");
    assert.deepEqual(tabsFor(items), ["all", "playlist", "album", "artist"]);
  });
  it("sections skip what is empty or off and respect limits", () => {
    const sec = (id: any, o: object = {}) => ({ id, on: true, collapsed: false, limit: 0, ...o });
    const rows = sectioned(items, [sec("albums", { limit: 1 }), sec("podcasts"), sec("artists", { on: false }), sec("playlists", { collapsed: true }), sec("collections")], [{ id: "x", name: "Mine", uris: ["spotify:album:C", "spotify:album:gone"] }], facts, (i) => i);
    assert.deepEqual(rows.map((r) => (r.kind === "head" ? `${r.name}:${r.count}` : r.item.name)), ["albums:2", "B", "playlists:1", "Mine:1", "C"]);
  });
});

describe("track rights", () => {
  it("one line per owner", () => {
    assert.deepEqual(rightsOf([{ type: "C", text: "© 2020 Label" }, { type: "P", text: "℗ 2020 Label" }]), [["© ℗", "2020 Label"]]);
    assert.deepEqual(rightsOf([{ type: "C", text: "A" }, { type: "C", text: "A" }, { type: "P", text: "B" }]), [["©", "A"], ["℗", "B"]]);
    assert.deepEqual(rightsOf(null), []);
  });
});

describe("downloads", () => {
  it("asks Spotify for whole lists and follows only its answers", async () => {
    const calls: string[] = []; let listen: ((e: unknown) => void) | undefined, state = "no";
    const g = globalThis as any, before = g.Spicetify, uri = "spotify:playlist:test";
    g.Spicetify = { Platform: { OfflineAPI: {
      getEvents: () => ({ addListener: (n: string, f: any) => { if (n === "update_availability") listen = f; }, removeListener() {} }),
      getAvailabilitySync: () => state, addDownload: async (u: string) => { calls.push(`add ${u}`); }, removeDownload: async (u: string) => { calls.push(`remove ${u}`); }, getDownloads: async () => [],
    } } };
    try {
      const c = new ClientServices({ describe: async () => null } as any);
      assert.equal(c.canDownload("spotify:track:x"), false);
      assert.equal(c.offline(uri), "no");
      await c.download(uri); state = "yes"; listen?.({ data: { uri, availability: "yes" } });
      assert.equal(c.offline(uri), "yes");
      state = "no"; await c.undownload(uri);
      assert.equal(c.offline(uri), "no");
      assert.deepEqual(calls, [`add ${uri}`, `remove ${uri}`]);
      c.dispose();
    } finally { g.Spicetify = before; }
  });
});

describe("player above the panels", () => {
  it("has its own row for every combination of swapped and full-height columns", () => {
    const css = readFileSync("styles/00-tokens.css", "utf8");
    for (const swap of ["", '[data-ob-swap="true"]']) for (const full of ["", "left", "right", "both"]) {
      const sel = `html[data-ob-dock-pos="top"]${swap}${full && `[data-ob-fullh="${full}"]`} .Root__top-container.Root__top-container { grid-template-areas:`;
      const rows = css.split(sel)[1]?.split("}")[0].match(/"[^"]+"/g)?.map((r) => r.slice(1, -1).split(" "));
      assert.equal(rows?.length, 4, sel);
      assert.equal(rows![2][1], "now-playing-bar"); assert.equal(rows![3][1], "main-view");
      const [l, r] = swap ? ["right-sidebar", "left-sidebar"] : ["left-sidebar", "right-sidebar"];
      assert.deepEqual(rows![3], [l, "main-view", r]);
      assert.equal(rows![2].includes("left-sidebar"), full === "left" || full === "both"); assert.equal(rows![2].includes("right-sidebar"), full === "right" || full === "both");
    }
  });
});

describe("services Spotify adds late", () => {
  it("the private session is followed even when its service appears after the start", async () => {
    const g = globalThis as Record<string, any>, before = g.Spicetify, platform: Record<string, any> = {};
    g.Spicetify = { Platform: platform };
    let tell: (v: boolean) => void = () => {}, joined = 0;
    const c = new ClientServices({} as never), seen: boolean[] = [];
    c.events.on("private", (v) => seen.push(v));
    try {
      c.init();
      assert.equal(c.privateSession(), null);
      platform.PrivateSessionAPI = { setPrivateSession: async () => {}, subscribeToPrivateSession: (f: (v: boolean) => void) => { joined++; tell = f; f(true); return () => {}; } };
      await new Promise((r) => setTimeout(r, 1300));
      assert.equal(c.privateSession(), true);
      tell(true); tell(false);
      assert.deepEqual(seen, [true, false]);
      assert.equal(joined, 1);
    } finally { c.dispose(); g.Spicetify = before; }
  });
});
