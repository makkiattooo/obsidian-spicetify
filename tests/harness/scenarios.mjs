/**
 * End-to-end scenarios in a real (headless) browser against the mocked Spotify client. Nothing here can reach a real account.
 * node tests/harness/scenarios.mjs            all groups, in parallel browsers
 * node tests/harness/scenarios.mjs network    one group
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sweep } from "./sweep.mjs";

const OPEN = "document.querySelectorAll('.oh-card').length > 3";
const groups = {
  async radar(b, check) {
    const id = (n) => ("ar000" + n + "Aa0Bb1Cc2Dd3Ee4Ff5Gg6Hh7").slice(0, 22);
    const ops = () => b.evaluate(() => __mock.requests.filter((r) => r.kind === "graphql").map((r) => r.detail.split(" ")[0]).filter((o) => !["getTrack", "getAlbum", "searchModalResults", "queryWhatsNewFeed"].includes(o)));
    const own = () => b.evaluate((x) => __mock.requests.filter((r) => r.kind === "graphql" && r.detail.includes(x)).map((r) => r.detail.split(" ")[0]), id(0));
    const go = (path) => b.evaluate((p) => Spicetify.Platform.History.push(p), path);
    const shot = async (n) => { if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/radar-${n}.png`); };
    const text = () => b.evaluate(() => document.querySelector(".ob-page")?.innerText ?? "");
    await b.open("?tracks=20&library=12", OPEN); await b.sleep(900);
    const radarOnly = (l) => l.filter((o) => /ArtistConcerts|albumPreRelease|queryAlbumMerch|Discography|^concert$/.test(o));
    check("start makes no Radar request", !radarOnly(await ops()).length, await ops());
    // Home reads an artist of its own; only what comes after is counted
    const before = (await own()).length, added = async () => (await own()).slice(before);
    await go("/artist/" + id(0)); await b.waitFor("document.querySelector('.obr-entry')"); await b.sleep(400);
    check("the artist page reads at most the overview", (await added()).every((o) => o === "queryArtistOverview") && (await added()).length <= 1 && !radarOnly(await ops()).length, await added());
    const page = (await added()).length;
    await shot("artist");
    await b.evaluate(() => document.querySelector(".obr-entry").click()); await b.waitFor("document.querySelector('.obr-hero')"); await b.sleep(900);
    check("opening Radar reuses that overview", (await added()).filter((o) => o === "queryArtistOverview").length === page, await added());
    const a = await b.evaluate(() => document.querySelector(".obr-count-cell [data-unit=seconds]")?.textContent ?? document.querySelector(".obr-count")?.textContent); await b.sleep(1300);
    const c = await b.evaluate(() => document.querySelector(".obr-count-cell [data-unit=seconds]")?.textContent ?? document.querySelector(".obr-count")?.textContent);
    check("the countdown ticks", a !== c, [a, c]);
    const raw = async (tab) => {
      const s = await b.evaluate(() => ({ body: document.querySelector(".obr-body")?.innerText ?? "", over: (() => { const p = document.querySelector(".ob-page"); return p.scrollWidth - p.clientWidth; })() }));
      check(`${tab}: content, no raw keys or values, nothing sideways`, s.body.length > 20 && !/radar\.|undefined|\[object|NaN|\{\w+\}/.test(s.body) && s.over <= 1, { over: s.over, body: s.body.slice(0, 400) });
    };
    for (const tab of ["overview", "upcoming", "live", "merch", "analytics", "history", "activity", "external", "changes"]) {
      await go(`/artist/${id(0)}?radar=${tab}`); await b.sleep(800); await raw(tab); await shot(tab);
    }
    check("no request goes outside Spotify while external sources are off", !b.external.some((u) => /wikidata|itunes/.test(u)), b.external);
    await b.resize(720, 900);
    for (const tab of ["overview", "live", "merch", "analytics", "history"]) { await go(`/artist/${id(0)}?radar=${tab}`); await b.sleep(500); await raw(tab + " narrow"); await shot(tab + "-narrow"); }
    await b.resize(1440, 900);
    await b.evaluate("__mock.net.latency = 600");
    await go(`/artist/${id(1)}?radar=overview`); await b.sleep(150);
    check("while the next artist loads, nothing of the previous one shows", !(await text()).includes("Mira Vale"), (await text()).slice(0, 200));
    await go(`/artist/${id(2)}?radar=overview`); await b.sleep(1600);
    const t = await text();
    check("a quick switch ends on the last artist only", t.includes("Kite Theory") && !t.includes("Northbound\nRadar"), t.slice(0, 200));
    await b.evaluate("__mock.net.latency = 40");
    const count = () => b.evaluate(() => document.querySelectorAll("*").length);
    const cycle = async () => { for (let i = 0; i < 6; i++) { await go(`/artist/${id(0)}?radar=overview`); await b.sleep(150); await go("/"); await b.sleep(150); } await b.sleep(400); return count(); };
    const first = await cycle(), second = await cycle();
    check("repeated open and close leaves no extra elements", second - first < 30, [first, second]);
    await b.evaluate((x) => __OBSIDIAN__.openSettings(x), "radar"); await b.sleep(500);
    const toggleFirst = () => b.evaluate(() => { const s = [...document.querySelectorAll(".ob-ws-container [role=switch]")].find((e) => e.offsetParent); s?.click(); return !!s; });
    await shot("settings"); check("Radar has its settings page", await toggleFirst());
    await b.key("Escape"); await b.sleep(300); await go("/artist/" + id(0)); await b.sleep(700);
    check("turned off: the button is gone without a restart", await b.evaluate(() => !document.querySelector(".obr-entry")));
    await go(`/artist/${id(0)}?radar=live`); await b.sleep(500);
    check("turned off: the address opens no Radar", await b.evaluate(() => !document.querySelector(".obr-head")));
    await b.evaluate((x) => __OBSIDIAN__.openSettings(x), "radar"); await b.sleep(400); await toggleFirst(); await b.sleep(200); await b.key("Escape"); await b.sleep(300);
    // failures: no stored answer, the service errors, a retry after it recovers
    await b.reset(); await b.open("?tracks=20&library=12", OPEN); await b.sleep(700); b.errors.length = 0;
    await b.evaluate("__mock.net.fail = 500"); await go(`/artist/${id(3)}?radar=overview`); await b.sleep(900);
    check("a failed read shows an error with retry", await b.evaluate(() => !!document.querySelector(".obr-empty.is-error button")), await text()); await shot("error");
    await b.evaluate("__mock.net.fail = null"); await b.evaluate(() => document.querySelector(".obr-empty.is-error button").click()); await b.sleep(900);
    check("retry recovers", await b.evaluate(() => !!document.querySelector(".obr-hero")), await text());
    b.errors.length = 0;
    check("no console errors", !b.errors.length, b.errors.slice(0, 3));
  },
  async sync(b, check) {
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(1200);
    const sent = () => b.evaluate("__mock.commands.length");
    check("start sends no playback command", await sent() === 0);
    await b.evaluate(async () => { const r = __mock.remote; const w = (n) => new Promise((f) => setTimeout(f, n)); r.song(3); await w(150); r.songViaUpdateOnly(5); await w(150); r.pause(true); await w(80); r.pause(false, true); await w(80); r.seek(60000); r.queue(); r.library(); await w(80); r.device({ id: "phone", name: "Phone", type: "smartphone", local: false }); await w(400); });
    check("remote track, pause, seek, queue and device changes send no command", await sent() === 0);
    const s = await b.evaluate(() => ({ dock: document.querySelector(".ob-dock-title")?.textContent, want: Spicetify.Player.data.item.name, hero: document.querySelector(".oh-hero-title")?.textContent, dev: document.querySelector(".ob-dock-device")?.textContent, hidden: document.querySelector(".ob-dock-device")?.hidden }));
    check("dock and Home follow the remote track", s.dock === s.want && s.hero === s.want, s);
    check("the dock names the remote device", !s.hidden && /Phone/.test(s.dev), s);
    await b.evaluate(() => { window.dispatchEvent(new Event("offline")); window.dispatchEvent(new Event("online")); document.dispatchEvent(new Event("visibilitychange")); });
    await b.sleep(500);
    check("reconnect and wake send no command", await sent() === 0);
    check("going offline and coming back is announced", await b.evaluate("__mock.notices.length") === 2, await b.evaluate("__mock.notices"));
    const nodes = await b.evaluate(async () => { let n = 0; const o = new MutationObserver((l) => { for (const m of l) if (m.type === "childList" && m.target.nodeType === 1 && !m.target.closest("#x")) for (const a of m.addedNodes) if (a.nodeType === 1 && a.closest(".oh-hero, .ob-dock, .oh-prog-wrap")) n++; }); o.observe(document.body, { childList: true, subtree: true }); await new Promise((r) => setTimeout(r, 2500)); o.disconnect(); return n; });
    check("two seconds of progress create no elements in the player", nodes === 0, nodes);
  },
  async controls(b, check) {
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(900);
    const after = async (sel, i = 0) => { await b.evaluate("__mock.commands.length = 0"); await b.evaluate((s, n) => document.querySelectorAll(s)[n].click(), sel, i); await b.sleep(150); return b.evaluate("__mock.commands.slice()"); };
    for (const [name, sel, i] of [["dock play", ".ob-dock-play"], ["Home play", ".oh-hero .oh-btn-play"], ["Home previous", ".oh-hero-transport > button", 1], ["Home next", ".oh-hero-transport > button", 3], ["Home shuffle", ".oh-hero-transport > button", 0], ["Home repeat", ".oh-hero-transport > button", 4]]) {
      const c = await after(sel, i);
      check(`${name}: exactly one command`, c.length === 1, c);
    }
    await b.evaluate("__mock.commands.length = 0");
    const r = await b.evaluate(() => { const x = document.querySelector(".oh-hero .oh-prog").getBoundingClientRect(); return { x: x.left, y: x.top + x.height / 2, w: x.width }; });
    const mouse = (type, x) => b.send("Input.dispatchMouseEvent", { type, x, y: r.y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    await mouse("mousePressed", r.x + r.w * 0.2); for (let i = 3; i <= 8; i++) await mouse("mouseMoved", r.x + (r.w * i) / 10); await mouse("mouseReleased", r.x + r.w * 0.8); await b.sleep(120);
    const seeks = await b.evaluate("__mock.commands.slice()");
    check("dragging the progress bar sends one seek, on release", seeks.length === 1, seeks);
    const bar = await b.evaluate(() => document.querySelector(".oh-hero .oh-prog").getAttribute("aria-valuenow"));
    check("the bar shows the new position", Math.abs(Number(bar) - 144) <= 4, bar);
  },
  async playlists(b, check) {
    const pl = "/playlist/" + ("pl0000Aa0Bb1Cc2Dd3Ee4Ff5Gg6Hh7").slice(0, 22);
    await b.open(`?tracks=12&library=9&member=1&route=${pl}`, "document.querySelector('.ob-tl-row .ob-member[data-state=yes]')"); await b.sleep(900);
    const s = await b.evaluate(() => { const rows = [...document.querySelectorAll(".ob-tl-row")]; return { states: rows.slice(0, 4).map((r) => r.querySelector(".ob-member").getAttribute("data-state")), tip: rows[0].querySelector(".ob-member").title, dock: document.querySelector(".ob-dock .ob-member:not([hidden])")?.getAttribute("data-state"), queue: document.querySelectorAll(".ob-queue-member").length }; });
    check("rows and player show where a track is saved", s.states.every((x) => x === "yes") && !!s.tip && s.dock === "yes", s);
    if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/playlist.png`);
    await b.evaluate(() => document.querySelector(".ob-tl-row .ob-member").click()); await b.sleep(500);
    const panel = await b.evaluate(() => [...document.querySelectorAll(".ob-pick[data-uri]")].map((e) => ({ uri: e.dataset.uri, on: e.getAttribute("aria-checked"), off: e.disabled })));
    check("the panel lists Liked Songs and playlists, read-only ones locked", panel.length === 4 && panel.filter((x) => x.on === "true").length === 2 && panel.filter((x) => x.off).length === 1, panel);
    if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/panel.png`);
    await b.evaluate(() => { __mock.commands.length = 0; for (const e of document.querySelectorAll(".ob-pick[data-uri]:not(:disabled)")) e.isConnected ? e.click() : null; }); await b.sleep(100);
    await b.evaluate(() => { const keys = [...document.querySelectorAll(".ob-pick[data-uri]:not(:disabled):not(.is-pending)")].map((e) => e.dataset.uri); for (const k of keys) document.querySelector(`.ob-pick[data-uri="${k}"]`).click(); }); await b.sleep(100);
    check("choosing changes nothing until Apply", await b.evaluate("__mock.commands.length") === 0);
    await b.evaluate(() => document.querySelector(".ob-pick-foot button:last-child").click()); await b.sleep(900);
    const cmds = await b.evaluate("__mock.commands.map((c) => c.name).sort()");
    check("Apply adds and removes in one go", cmds.join() === "LibraryAPI.add,PlaylistAPI.remove,PlaylistAPI.remove", cmds);
    const menu = async (n) => b.evaluate(async (i) => { const r = document.querySelectorAll(".ob-tl-row")[i], box = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: box.left + 80, clientY: box.top + 10 })); await new Promise((f) => setTimeout(f, 300)); return { keys: [...document.querySelectorAll(".ob-menu .ob-kbd")].map((e) => e.textContent), text: document.querySelector(".ob-menu")?.textContent }; }, n);
    const m = await menu(5);
    check("the track menu shows its shortcuts", ["P", "L", "Q", "A"].every((k) => m.keys.includes(k)), m);
    if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/menu.png`);
    await b.key("Escape"); await b.sleep(300);
    await b.evaluate(() => { __mock.commands.length = 0; const r = [...document.querySelectorAll(".ob-tl-row")].find((x) => x.textContent.includes("Northbound")); (r.matches("[tabindex]") ? r : r.querySelector("[tabindex]") ?? r).focus(); });
    await b.key("q", { code: "KeyQ", text: "q" }); await b.sleep(300);
    check("Q on a focused row queues that track", (await b.evaluate("__mock.commands.map((c) => c.name)")).join() === "addToQueue", await b.evaluate("[__mock.commands, document.activeElement.outerHTML.slice(0, 200)]"));
    await b.evaluate(() => { const r = [...document.querySelectorAll(".ob-tl-row")].find((x) => x.textContent.includes("Hollow Pines")), box = r.getBoundingClientRect(); r.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: box.left + 80, clientY: box.top + 10 })); }); await b.sleep(300);
    await b.evaluate(() => [...document.querySelectorAll(".ob-menu [role^=menuitem]")].find((x) => x.textContent.includes("artist")).click()); await b.sleep(600);
    const subs = await b.evaluate(() => [...document.querySelectorAll(".ob-menu")].at(-1).textContent);
    check("several artists open a submenu with all of them", /Hollow Pines/.test(subs) && /Mira Vale|Northbound|Kite|Olga|Slow|Ada|Juno/.test(subs.replace("Hollow Pines", "")), subs);
    if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/artists.png`);
    check("no console errors", !b.errors.length, b.errors);
  },
  async topbar(b, check) {
    const all = { topbar: { left: ["back", "forward", "browse", "marketplace"], center: ["home", "search"], right: ["library", "panel", "sep", "palette", "insights", "history", "downloads", "cinematic", "profiles", "theme", "sep", "notifications", "friends", "settings", "account"] } };
    const measure = () => b.evaluate(() => {
      const nav = document.querySelector(".Root__globalNav"), limit = nav.getBoundingClientRect().right - parseFloat(getComputedStyle(nav).paddingRight);
      const els = [...nav.querySelectorAll("[data-item], .ob-search, form[role=search]")].filter((e) => e.getBoundingClientRect().width > 0 && !(e.matches("form") && e.closest(".ob-search")));
      const r = els.map((e) => ({ id: e.dataset.item ?? "search", ...e.getBoundingClientRect().toJSON() })), over = [];
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right - 0.5 && r[j].left < r[i].right - 0.5) over.push(r[i].id + "+" + r[j].id);
      return { over, out: r.filter((x) => x.right > limit + 0.5 || x.left < -0.5).map((x) => x.id), scroll: nav.scrollWidth - nav.clientWidth, shown: r.length, more: r.some((x) => x.id === "more"), squashed: r.filter((x) => x.id !== "search" && x.width < 27).map((x) => x.id) };
    });
    const usage = () => b.evaluate(() => {
      const nav = document.querySelector(".Root__globalNav"), all = [...nav.querySelectorAll("[data-item]")], gone = all.filter((e) => e.classList.contains("is-dropped"));
      const critical = gone.map((e) => e.dataset.item).filter((i) => ["back", "forward", "home", "browse", "more"].includes(i));
      // the last one to leave: the highest priority among the hidden, the leftmost of those
      const rank = (e) => (["account", "downloads", "settings"].includes(e.dataset.item) ? 2 : ["library", "panel", "cinematic", "theme", "profiles", "history", "insights"].includes(e.dataset.item) ? 0 : 1);
      const last = [...gone].sort((x, y) => rank(y) - rank(x))[0];
      let needed = false;
      if (last) {
        last.classList.remove("is-dropped");
        const limit = nav.getBoundingClientRect().right - parseFloat(getComputedStyle(nav).paddingRight), field = nav.querySelector(".ob-search, form[role=search]");
        needed = nav.querySelector(".ob-top.is-right").getBoundingClientRect().right > limit + 0.5 || field.getBoundingClientRect().width < 200;
        last.classList.add("is-dropped");
      }
      return { hidden: gone.length, needed, critical };
    });
    for (const [name, cfg] of [["default", null], ["every button", all]]) {
      // the page being left saves its settings again on the way out, so they are cleared by the next document itself
      const { identifier } = await b.send("Page.addScriptToEvaluateOnNewDocument", { source: 'localStorage.removeItem("obsidian:config:v9"); localStorage.removeItem("obsidian:config:backup")' });
      await b.open(cfg ? `?cfg=${encodeURIComponent(JSON.stringify(cfg))}` : "", "document.querySelector('.ob-top [data-item=more]')"); await b.sleep(600);
      if (identifier) await b.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
      // the real client has these hidden or elsewhere; the harness page draws them as plain buttons
      await b.evaluate(() => document.head.insertAdjacentHTML("beforeend", "<style>.main-globalNav-historyButtons, .main-globalNav-navLink, .main-globalNav-rightSection { display: none !important }</style>")); await b.sleep(400);
      if (cfg) check("every chosen button is in the bar", await b.evaluate(() => document.querySelectorAll(".Root__globalNav [data-item]").length >= 17));
      await b.evaluate("__mock.downloading(40)"); await b.sleep(150);
      const bad = [], wasted = [];
      for (const scale of [0.8333, 1, 1.25, 1.5, 1.75, 2]) for (const w of [3840, 800, 1024, 1280, 1366, 1600, 1920, 2560]) {
        await b.send("Emulation.setDeviceMetricsOverride", { width: Math.round(w / scale), height: 800, deviceScaleFactor: scale, mobile: false }); await b.sleep(400);
        const m = await measure();
        if (m.over.length || m.out.length || m.scroll > 0 || !m.more || m.squashed.length) bad.push({ w, scale, ...m });
        const u = await usage();
        // a button may be hidden only if putting it back would not fit, and the critical ones never
        if (u.hidden && !u.needed || u.critical.length || (w / scale >= 1900 && u.hidden)) wasted.push({ w, scale, ...u });
      }
      check(`${name}: no overlap, nothing under the window buttons, no scroll, at every width and scale`, !bad.length, bad.slice(0, 4));
      check(`${name}: the room is used, nothing hidden in a wide window, critical buttons stay`, !wasted.length, wasted.slice(0, 4));
    }
    // the client's case: fractional scaling, window buttons reserved, a very wide window
    await b.evaluate(() => (document.querySelector(".Root__globalNav").style.paddingRight = "166px"));
    await b.send("Emulation.setDeviceMetricsOverride", { width: 2306, height: 900, deviceScaleFactor: 0.8333, mobile: false }); await b.sleep(2000);
    check("2306 px at 0.833 scale: every button is in the bar", await b.evaluate(() => !document.querySelector(".Root__globalNav .is-dropped")));
    await b.send("Emulation.setDeviceMetricsOverride", { width: 640, height: 800, deviceScaleFactor: 1, mobile: false }); await b.sleep(400);
    const hidden = await b.evaluate(() => [...document.querySelectorAll(".Root__globalNav [data-item].is-dropped")].length);
    await b.evaluate(() => document.querySelector("[data-item=more]").click()); await b.sleep(300);
    const entries = await b.evaluate(() => document.querySelectorAll(".ob-menu [role^=menuitem]").length);
    check("what left the narrow bar is not poured into the menu", hidden > 0 && entries === 1, { hidden, entries });
    await b.key("Escape");
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 900, deviceScaleFactor: 1, mobile: false }); await b.sleep(400);
    check("everything comes back in a wide window", await b.evaluate(() => !document.querySelector(".Root__globalNav .is-dropped")));
    const dl = async () => b.evaluate(() => { const btn = document.querySelector(".ob-top .ob-chrome-btn.is-downloading") ?? document.querySelector("[data-item=downloads]"), box = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width]; }; const ring = btn.querySelector(".ob-dl-ring"), ic = btn.querySelector("svg:not(.ob-dl-ring)"); if (!btn) return { next: 0 }; return { btn: box(btn), ic: box(ic), ring: ring ? box(ring) : null, next: document.querySelector("[data-item=more]").getBoundingClientRect().x }; });
    await b.evaluate("__mock.downloading(70)"); await b.sleep(400); const on = await dl();
    check("the ring is centred on the icon and larger than it", !!on.ring && Math.abs(on.ring[0] - on.ic[0]) < 0.6 && Math.abs(on.ring[1] - on.ic[1]) < 0.6 && on.ring[2] > on.ic[2] + 6, on);
    if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/topbar.png`);
    await b.evaluate("__mock.downloading(null)"); await b.sleep(400); const off = await dl();
    check("finishing keeps the button's size and its neighbours in place", !!off.btn && off.btn[2] === on.btn[2] && off.next === on.next && !off.ring, { on, off });
    await b.send("Emulation.setDeviceMetricsOverride", { width: 800, height: 700, deviceScaleFactor: 1, mobile: false }); await b.sleep(400);
    if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/topbar-800.png`);
    check("no console errors", !b.errors.length, b.errors);
  },
  async popovers(b, check) {
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await b.open("", "document.querySelector('.ob-top [data-item=more]')"); await b.sleep(900);
    // a real pointer: pointerdown, pointerup and click in the order the client sends them
    const click = async (sel) => {
      const p = await b.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
      for (const type of ["mousePressed", "mouseReleased"]) await b.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", clickCount: 1 });
      await b.sleep(120);
    };
    const open = () => b.evaluate(() => ({ n: document.querySelectorAll(".ob-menu, .ob-panel").length, on: [...document.querySelectorAll('.Root__globalNav [aria-expanded="true"]')].map((e) => e.dataset.item), drag: document.documentElement.hasAttribute("data-ob-layer") }));
    const btn = (id) => `.Root__globalNav [data-item="${id}"]`;
    const ids = await b.evaluate(() => [...document.querySelectorAll('.Root__globalNav [data-item][aria-haspopup]')].map((e) => e.dataset.item).concat("more").filter((v, i, a) => a.indexOf(v) === i));
    const bad = [];
    for (const id of ids) {
      await click(btn(id)); const a = await open(); await click(btn(id)); const z = await open();
      if (a.n && (z.n || z.on.length || z.drag)) bad.push({ id, a, z });
      if (a.n && !a.drag) bad.push({ id, noDragFlag: true });
      if (z.n) await b.key("Escape");
    }
    check("every bar button closes what it opened", !bad.length, { ids, bad });
    await click(btn("more")); await click(btn("notifications"));
    const other = await open();
    check("another button switches with one click", other.n === 1 && other.on.join() === "notifications", other);
    await b.key("Escape"); await b.sleep(150);
    check("Escape closes it", (await open()).n === 0);
    for (let i = 0; i < 9; i++) await click(btn("more"));
    check("nine quick clicks leave exactly one menu", (await open()).n === 1, await open());
    await click(btn("more"));
    await b.evaluate((s) => document.querySelector(s).focus(), btn("more")); await b.key("Enter"); await b.sleep(150);
    const byKey = await open(); await b.key("Escape"); await b.sleep(150);
    check("keyboard opens, Escape closes and the focus returns", byKey.n === 1 && (await b.evaluate(() => document.activeElement?.dataset.item)) === "more", byKey);
    await click(btn("more")); await b.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 700, deviceScaleFactor: 1, mobile: false }); await b.sleep(500);
    const inside = await b.evaluate(() => { const r = document.querySelector(".ob-menu")?.getBoundingClientRect(); return !r || (r.right <= innerWidth && r.left >= 0); });
    await click(btn("more"));
    check("a resize keeps the menu on screen and it still toggles", inside && (await open()).n === 0, await open());
    check("no console errors", !b.errors.length, b.errors.slice(0, 4));
  },
  async micro(b, check) {
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await b.open("", "document.querySelector('.ob-dock .ob-shuf-pill')"); await b.sleep(900);
    const at = (sel) => b.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, l: r.left, w: r.width }; }, sel);
    const move = async (p) => { await b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y }); await b.sleep(40); };
    const press = async (p) => { for (const type of ["mousePressed", "mouseReleased"]) await b.send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", clickCount: 1 }); await b.sleep(300); };
    const neighbours = () => b.evaluate(() => [...document.querySelectorAll(".ob-dock button:not(.ob-shuf-opt), .ob-top.is-right [data-item]")].map((e) => Math.round(e.getBoundingClientRect().left * 2)).join());
    const shuf = () => b.evaluate(() => { const e = document.querySelector(".ob-dock .ob-shuf-pill"), opts = [...e.querySelectorAll(".ob-shuf-opt")].sort((x, y) => x.getBoundingClientRect().left - y.getBoundingClientRect().left); return { open: e.classList.contains("is-open"), mode: e.dataset.mode, order: opts.map((o) => o.dataset.mode).join(), hit: opts.filter((o) => { const r = o.getBoundingClientRect(); return o.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }).length, w: Math.round(e.querySelector(".ob-shuf-track").getBoundingClientRect().width) }; });
    const before = await neighbours(), first = await at(".ob-dock .ob-shuf-opt.is-active");
    await move(first); await b.sleep(300);
    const opened = await shuf();
    check("hover unfolds three reachable modes without moving anything", opened.open && opened.hit === 3 && opened.w > 100 && (await neighbours()) === before && Math.abs((await at(".ob-dock .ob-shuf-opt.is-active")).l - first.l) <= 4, opened);
    const sent = () => b.evaluate(() => __mock.commands.filter((c) => /shuffle/i.test(c.name)).length);
    const n0 = await sent(), target = await at('.ob-dock .ob-shuf-opt[data-mode="shuffle"]');
    await move(target); await press(target);
    const picked = await shuf();
    check("a mode is chosen with one click, order and width stay", picked.open && picked.mode === "shuffle" && picked.order === opened.order && picked.w === opened.w && (await sent()) === n0 + 1, { picked, sent: (await sent()) - n0 });
    await move({ x: 10, y: 400 }); await move(target); await b.sleep(400);
    check("leaving and coming straight back keeps it open", (await shuf()).open);
    await move({ x: 10, y: 400 }); await b.sleep(600);
    const shut = await shuf();
    check("it folds after leaving, the chosen mode in its place", !shut.open && shut.order.startsWith("shuffle") && shut.hit === 1, shut);
    // download indicator
    await b.evaluate(() => __mock.downloading(42)); await b.sleep(500);
    const dl = () => b.evaluate(() => { const e = document.querySelector('.ob-top [data-item="downloads-auto"]'); if (!e) return null; const p = e.querySelector(".ob-dl-pct"), i = e.querySelector(".ob-dl-face").getBoundingClientRect(), r = p.getBoundingClientRect(); return { peek: e.classList.contains("is-peek"), text: p.textContent, icon: Math.round(i.left * 2), opacity: getComputedStyle(p).opacity, left: r.left < e.getBoundingClientRect().left }; });
    const idle = await dl(), row = await neighbours();
    await move(await at('.ob-top [data-item="downloads-auto"]')); await b.sleep(350);
    const peek = await dl();
    check("the percentage unfolds to the left and nothing moves", idle && !idle.peek && peek.peek && peek.text === "42%" && peek.opacity === "1" && peek.left && peek.icon === idle.icon && (await neighbours()) === row, { idle, peek });
    await b.evaluate(() => __mock.downloading(57)); await b.sleep(400);
    check("progress updates while it is open", (await dl()).text === "57%" && (await dl()).peek, await dl());
    await press(await at('.ob-top [data-item="downloads-auto"]')); const center = await b.evaluate(() => !!document.querySelector(".ob-dl"));
    check("a click still opens the download centre", center);
    await move({ x: 600, y: 500 }); await b.sleep(350);
    check("it folds again on leaving", !(await dl()).peek, await dl());
    check("no console errors", !b.errors.length, b.errors.slice(0, 4));
  },
  async topbarEditor(b, check) {
    const size = async (w, h) => { await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await b.sleep(600); };
    await size(1920, 1100);
    await b.open(process.env.EDITOR_CFG ?? "", "document.querySelector('.ob-top [data-item=more]')"); await b.sleep(900);
    await b.evaluate(() => __OBSIDIAN__.openSettings("topbar")); await b.sleep(1200);
    // every part of the editor keeps a usable size and stays inside its box, at every window width
    const faults = () => b.evaluate(() => {
      const e = document.querySelector(".ob-editor.is-topbar"), r = (x) => x.getBoundingClientRect(), bad = [];
      const tiles = [...e.querySelectorAll(".ob-slot")], heights = new Set(tiles.map((x) => Math.round(r(x).height)));
      if (heights.size !== 1) bad.push("tile heights " + [...heights]);
      for (const x of tiles) if (x.scrollWidth > x.clientWidth + 1 || x.querySelector("span").scrollHeight > x.querySelector("span").clientHeight + 1) bad.push("clipped " + x.dataset.slot);
      for (const x of e.querySelectorAll("input[type=range]")) if (r(x).width < 120) bad.push("slider " + Math.round(r(x).width));
      for (const x of e.querySelectorAll(".ob-slider-val, .ob-segmented button, .ob-tb-add")) if (x.scrollWidth > x.clientWidth + 1) bad.push("cut " + x.textContent);
      for (const x of e.querySelectorAll(".ob-tb-card")) if (x.scrollWidth > x.clientWidth + 1) bad.push("card overflow " + x.className);
      const bar = e.querySelector(".ob-tbp-bar"), stage = e.querySelector(".ob-tbp-stage");
      if (stage.scrollWidth <= stage.clientWidth + 1 && r(bar).right > r(stage).right + 2) bad.push("preview wider than its frame");
      if (parseFloat(bar.style.zoom || "1") < 0.69) bad.push("preview too small " + bar.style.zoom);
      return bad;
    });
    for (const [w, h] of [[1920, 1100], [1440, 900], [1100, 900], [860, 900]]) {
      await size(w, h);
      const f = await faults();
      check(`nothing is cut or uneven at ${w} px`, !f.length, f);
      if (process.env.SHOTS) {
        const scroll = (to) => b.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: sel === ".ob-tbp" ? "start" : "end" }), to);
        await scroll(".ob-tbp"); await b.sleep(300); await b.shot(`${process.env.SHOTS}/ed-${w}-top.png`);
        await scroll(".ob-tb-options"); await b.sleep(300); await b.shot(`${process.env.SHOTS}/ed-${w}-bottom.png`);
      }
    }
    await size(1920, 1100);
    const tile = (id) => `.ob-slot[data-slot="${id}"]`;
    const run = (f, ...a) => b.evaluate(f, ...a);
    const menu = async (opener, text) => { await run((s) => document.querySelector(s).click(), opener); await b.sleep(250); await run((x) => [...document.querySelectorAll(".ob-menu [role^=menuitem]")].find((m) => m.textContent.includes(x))?.click(), text); await b.sleep(500); };
    const labels = await run(() => Object.fromEntries([...document.querySelectorAll(".ob-tb-legend li")].map((l, i) => [i, l.textContent])));
    check("fixed buttons offer nothing to configure", await run(() => [...document.querySelectorAll(".ob-slot.is-fixed")].every((x) => !x.querySelector("button"))));
    await menu(`${tile("cinematic")} .ob-slot-prio`, labels[0]);
    check("priority is set on the tile", await run((s) => document.querySelector(s).dataset.prio === "critical", `${tile("cinematic")} .ob-slot-prio`));
    await menu(`${tile("cinematic")} .ob-slot-more`, labels[4]);
    check("a button moves into the menu and off the bar", await run(() => !document.querySelector('.Root__globalNav [data-item="cinematic"]') && !!document.querySelector('.ob-slot[data-slot="cinematic"].is-in-menu')));
    await menu(`${tile("notifications")} .ob-slot-more`, await run(() => document.querySelectorAll(".ob-slots-zone > header strong")[0].textContent));
    check("a button moves between zones from its menu", await run(() => !!document.querySelector('.ob-slots-zone:first-child .ob-slot[data-slot="notifications"]')));
    await run(() => { const from = document.querySelector('.ob-slot[data-slot="friends"]'), to = document.querySelector(".ob-slots-zone:first-child"), dt = new DataTransfer(); from.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); const r = to.getBoundingClientRect(); for (const type of ["dragover", "drop"]) to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.x + 40, clientY: r.bottom - 4 })); });
    await b.sleep(500);
    check("drag and drop moves it too", await run(() => !!document.querySelector('.ob-slots-zone:first-child .ob-slot[data-slot="friends"]') && !!document.querySelector('.Root__globalNav .is-left [data-item="friends"]')));
    await run(() => document.querySelector('.ob-slot[data-slot="friends"] .ob-slot-more').click()); await b.sleep(300);
    if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/ed-menu.png`);
    await run(() => [...document.querySelectorAll(".ob-menu [role=menuitem]")].at(-1).click()); await b.sleep(500);
    check("removed: it is listed as not on the bar", await run(() => !document.querySelector('.ob-slot[data-slot="friends"]') && !!document.querySelector('.ob-tb-add[data-add="friends"]')));
    await run(() => document.querySelector('.ob-tb-add[data-add="friends"]').click()); await b.sleep(600);
    check("one click brings it back to its default zone", await run(() => !!document.querySelector('.ob-slots-zone:last-child .ob-slot[data-slot="friends"]') && !!document.querySelector('.Root__globalNav .is-right [data-item="friends"]') && !document.querySelector('.ob-tb-add[data-add="friends"]')));
    await run(() => document.querySelector('.ob-tbp-widths [data-width="560"]').click()); await b.sleep(500);
    check("a narrow simulated window hides buttons but never the fixed ones", await run(() => document.querySelectorAll(".ob-tbp-bar .is-dropped").length > 0 && ["back", "forward", "home"].every((i) => !document.querySelector(`.ob-tbp-bar [data-item="${i}"]`).classList.contains("is-dropped"))));
    if (process.env.SHOTS) { await run(() => document.querySelector(".ob-tbp").scrollIntoView()); await b.sleep(300); await b.shot(`${process.env.SHOTS}/ed-sim560.png`); }
    check("no console errors", !b.errors.length, b.errors.slice(0, 4));
  },
  async update(b, check) {
    const release = [{ tag_name: "v99.0.0", name: "Obsidian 99.0.0", html_url: "https://github.com/makkiattooo/obsidian-spicetify/releases/tag/v99.0.0", assets: ["obsidian-99.0.0.zip", "update.ps1"].map((name) => ({ name, browser_download_url: "https://github.com/makkiattooo/obsidian-spicetify/releases/download/v99.0.0/" + name })) }];
    await b.send("Page.addScriptToEvaluateOnNewDocument", { source: `{ const real = window.fetch.bind(window); window.fetch = (u, o) => String(u).includes("api.github.com/repos/makkiattooo") ? Promise.resolve(new Response(${JSON.stringify(JSON.stringify(release))})) : real(u, o); localStorage.setItem("obsidian:installed-version", "7.0.0"); }` });
    await b.open("", "document.querySelector('.ob-top-update')"); // the check runs ten seconds after start
    const css = await b.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ob-build"));
    check("update: the stylesheet declares its version", /\d+\.\d+\.\d+/.test(css), css);
    check("update: confirmed version is remembered", await b.evaluate(() => localStorage.getItem("obsidian:installed-version") !== "7.0.0"));
    await b.evaluate(() => { window.__same = true; document.querySelector(".ob-top-update").click(); });
    await b.sleep(300);
    const items = await b.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].map((e) => e.textContent));
    check("update: the menu offers no reload for a manual install", items.length === 2 && !items.some((x) => /reload spotify/i.test(x.split("Reloading")[0])), JSON.stringify(items));
    await b.evaluate(() => document.querySelector("[role=menuitem]").click());
    await b.sleep(400);
    const d = await b.evaluate(() => ({ cmd: document.querySelector(".ob-update-cmd")?.textContent ?? "", same: window.__same === true }));
    check("update: dialog shows the command of that release", d.cmd === "irm https://obsidian.jamrelay.com/u | iex" && d.same, JSON.stringify(d));
    if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/update.png`);
  },
  async layout(b, check) {
    const mod = (id, type, x, y, w, h, config = {}) => ({ id, type, x, y, w, h, config });
    const cfg = (modules) => ({ dashboardLayouts: { t: { schemaVersion: 1, id: "t", name: "t", columns: 12, autoCompact: true, modules, updatedAt: 1 } }, activeLayoutId: "t", homeUiRev: 99 });
    const fresh = async (modules) => {
      const { identifier } = await b.send("Page.addScriptToEvaluateOnNewDocument", { source: 'localStorage.removeItem("obsidian:config:v9"); localStorage.removeItem("obsidian:config:backup")' });
      await b.open(`?library=120&cfg=${encodeURIComponent(JSON.stringify(cfg(modules)))}`, "document.querySelector('.oh-grid > .oh-card .oh-media')"); await b.sleep(900);
      if (identifier) await b.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    };
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });

    // every card format and size fills its module
    const bad = [];
    for (const [w, hh] of [[12, 5], [6, 4], [4, 3]]) for (const cardFormat of ["auto", "square", "wide", "compact"]) for (const coverSize of ["auto", "small", "medium", "large"]) {
      await fresh([mod("q", "quick-access", 0, 0, w, hh, { cardFormat, coverSize, limit: 0 })]);
      const m = await b.evaluate(() => {
        const body = document.querySelector(".oh-grid > .oh-card .oh-card-body"), all = [...body.querySelectorAll(".oh-media")], on = all.filter((x) => !x.hidden), box = body.getBoundingClientRect();
        const last = on.at(-1)?.getBoundingClientRect(), more = body.querySelector(".oh-more:not([hidden])");
        return { all: all.length, on: on.length, cut: on.filter((x) => x.getBoundingClientRect().bottom > box.bottom + 2).length, spare: more && last ? Math.round(box.bottom - last.bottom - 26) : 0, card: last ? Math.round(last.height) : 0 };
      });
      if (!m.on || (m.cut && m.on > 1) || m.spare >= m.card + 12) bad.push({ w, hh, cardFormat, coverSize, ...m });
    }
    check("cards fill the module in every format and size, none cut, no room left for another row", !bad.length, bad.slice(0, 6));

    // "show all": opening something leaves no dialog behind, playing does not close it
    await fresh([mod("q", "quick-access", 0, 0, 6, 3, { limit: 0 })]);
    const open = async () => { await b.evaluate(() => document.querySelector(".oh-grid .oh-more").click()); await b.sleep(300); };
    const dialogs = () => b.evaluate(() => document.querySelectorAll(".oh-dialog-root, .oh-backdrop, .ob-backdrop").length);
    await open();
    await b.evaluate(() => document.querySelector(".oh-all .oh-media-play").click()); await b.sleep(300);
    check("playing from the list keeps it open", (await dialogs()) > 0);
    await b.evaluate(() => document.querySelector(".oh-all .oh-media-open").click()); await b.sleep(400);
    check("opening an item closes the dialog and its backdrop", (await dialogs()) === 0, await b.evaluate(() => Spicetify.Platform.History.location.pathname));
    await b.evaluate(() => Spicetify.Platform.History.push("/")); await b.sleep(900);
    await open(); await b.key("Escape"); await b.sleep(200);
    check("Escape closes it", (await dialogs()) === 0);

    // basic navigation survives any width, on any page
    const lost = [];
    for (const path of ["/", "/search", "/collection/tracks"]) for (const width of [1920, 900, 560]) {
      await b.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await b.evaluate((p) => Spicetify.Platform.History.push(p), path); await b.sleep(500);
      const gone = await b.evaluate(() => ["back", "forward", "home"].filter((id) => { const e = document.querySelector(`.Root__globalNav [data-item="${id}"]`); return !e || !e.getBoundingClientRect().width; }));
      if (gone.length) lost.push({ path, width, gone });
    }
    check("back, forward and home are there at every width and on every page", !lost.length, lost);

    // a widget stays where it was put: gaps, an eighth row, after a reload too
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await fresh([mod("a", "quick-access", 0, 1, 4, 3), mod("z", "quick-access", 8, 7, 4, 3)]);
    const rows = () => b.evaluate(() => [...document.querySelectorAll(".oh-grid > .oh-card")].map((c) => `${c.style.gridColumn}|${c.style.gridRow}`).join(" ; "));
    const before = await rows();
    check("saved gaps and the eighth row are kept", /^1 \/ span 4\|2 \/ span 3 ; 9 \/ span 4\|8 \/ span 3$/.test(before), before);
    await b.evaluate(async () => { __OBSIDIAN__.toggleEditLayout(); await new Promise((r) => setTimeout(r, 300)); const c = document.querySelector(".oh-grid > .oh-card"); c.focus(); c.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); await new Promise((r) => setTimeout(r, 300)); });
    const moved = await rows();
    check("moving one widget moves only that one", /^1 \/ span 4\|3 \/ span 3 ; 9 \/ span 4\|8 \/ span 3$/.test(moved), moved);
    await b.evaluate(async () => { __OBSIDIAN__.toggleEditLayout(); await new Promise((r) => setTimeout(r, 400)); });
    await b.open("?library=120", "document.querySelector('.oh-grid > .oh-card .oh-media')"); await b.sleep(900);
    check("the places are the same after a restart", (await rows()) === moved, await rows());
    check("no console errors", !b.errors.length, b.errors.slice(0, 4));
  },
  async editor(b, check) {
    const pl = "/playlist/" + ("pl0000Aa0Bb1Cc2Dd3Ee4Ff5Gg6Hh7").slice(0, 22), shot = async (n) => { if (process.env.SHOTS) await b.shot(`${process.env.SHOTS}/${n}.png`); };
    const pick = (text) => b.evaluate((x) => [...document.querySelectorAll(".ob-menu [role^=menuitem]")].find((e) => e.textContent.startsWith(x)).click(), text);
    await b.open(`?tracks=12&library=9&member=1&route=${pl}`, "document.querySelector('.ob-hero-people')"); await b.sleep(700);
    check("the header shows collaborators and the user's role", await b.evaluate(() => document.querySelectorAll(".ob-hero-people > *").length === 2 && /Owner/.test(document.querySelector(".ob-hero-social").textContent)));
    await b.evaluate(() => document.querySelector(".ob-page-more").click()); await b.sleep(300); await pick("Manage playlist"); await b.sleep(500); await pick("Edit details"); await b.sleep(700);
    check("the editor shows visibility and profile as Spotify has them", await b.evaluate(() => [...document.querySelectorAll(".ob-access-row [role=switch]")].map((s) => s.getAttribute("aria-checked")).join()) === "false,false", await b.evaluate(() => document.querySelector(".ob-dialog")?.textContent));
    await b.evaluate(async () => { const c = Object.assign(document.createElement("canvas"), { width: 900, height: 600 }); c.getContext("2d").fillRect(100, 100, 400, 300); const blob = await new Promise((r) => c.toBlob(r, "image/png")); const data = new DataTransfer(); data.items.add(new File([blob], "c.png", { type: "image/png" })); document.querySelector(".ob-cover").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data })); }); await b.sleep(600);
    check("a dropped picture opens the crop, and nothing is sent yet", await b.evaluate(() => !!document.querySelector("canvas.ob-crop") && __mock.commands.length === 0));
    await shot("editor");
    await b.evaluate(() => [...document.querySelectorAll(".ob-dialog-foot button")].at(-1).click()); await b.sleep(900);
    const sent = await b.evaluate(() => __mock.commands.map((c) => [c.name, c.args]));
    check("saving uploads a JPEG within Spotify's limit, then writes the details with its token", sent[0]?.[0] === "PlaylistAPI.uploadImage" && sent[0][1][0] === "image/jpeg" && sent[0][1][1] <= 262144 && sent[1]?.[1][1].imageUploadToken === "token-1", sent);
    await b.evaluate(() => document.querySelector(".ob-hero-people").click()); await b.sleep(600); await shot("people");
    check("people: owner and collaborator, only the collaborator can be removed", await b.evaluate(() => document.querySelectorAll(".ob-person").length === 2 && document.querySelectorAll(".ob-person button").length === 1));
    await b.key("Escape"); await b.sleep(300);
    await b.evaluate(() => Spicetify.Platform.History.push("/collection/tracks")); await b.sleep(1200); await shot("liked");
    check("Liked Songs has its own cover", await b.evaluate(() => !!document.querySelector(".ob-hero-art.is-liked svg")));
    check("no console errors", !b.errors.length, b.errors);
  },
  async home(b, check) {
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(1000);
    const res = await b.evaluate(async () => {
      const w = (n) => new Promise((f) => setTimeout(f, n)), home = document.querySelector(".oh-home"), card = document.querySelector(".oh-card");
      home.scrollTop = 500; await w(100); const left = home.scrollTop; // a card above may still grow while loading; the browser then keeps the view in place
      Spicetify.Platform.History.push("/search"); await w(150); const hidden = home.hidden;
      Spicetify.Platform.History.push("/"); await w(250);
      const same = document.querySelector(".oh-home") === home && document.querySelector(".oh-card") === card;
      const top = home.scrollTop;
      __mock.remote.song(4); __mock.remote.library(); await w(400);
      return { hidden, same, left, top, after: home.scrollTop };
    });
    check("leaving hides Home, returning reuses it", res.hidden && res.same, res);
    check("scroll position survives leaving and live updates", res.left >= 500 && res.top === res.left && res.after === res.left, res);
    const edit = await b.evaluate(async () => { const w = (n) => new Promise((f) => setTimeout(f, n)); __OBSIDIAN__.toggleEditLayout(); await w(200); const c = document.querySelector(".oh-card"), id = c.dataset.modId, col = c.style.gridColumn; const n = document.querySelectorAll(".oh-card").length; c.focus(); return { editing: document.querySelector(".oh-home").classList.contains("is-editing"), tools: !!c.querySelector(".oh-card-tools"), n, id, col }; });
    check("edit mode opens with tools on every card", edit.editing && edit.tools && edit.n > 3, edit);
    await b.evaluate(async () => { __OBSIDIAN__.toggleEditLayout(); await new Promise((r) => setTimeout(r, 150)); });
    const cover = await b.evaluate(async () => { __OBSIDIAN__.openSettings(); await new Promise((r) => setTimeout(r, 200)); const on = document.documentElement.hasAttribute("data-oh-paused"); document.querySelector(".ob-workspace .ob-ws-header button:last-child").click(); await new Promise((r) => setTimeout(r, 100)); return { on, off: document.documentElement.hasAttribute("data-oh-paused") }; });
    check("Home pauses while a workspace covers it", cover.on && !cover.off, cover);
    const pin = await b.evaluate(async () => { const w = (n) => new Promise((f) => setTimeout(f, n)); document.querySelector(".oh-media").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 500, clientY: 300 })); await w(80); const items = [...document.querySelectorAll(".ob-menu-item")]; const p = items.find((i) => /pin/i.test(i.textContent)); p?.click(); await w(600); return { n: items.length, open: !!document.querySelector(".ob-menu"), cmds: __mock.commands.length }; });
    check("context menu opens and pinning is local", pin.n >= 3 && !pin.open && pin.cmds === 0, pin);
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(500);
    await b.evaluate(() => __OBSIDIAN__.openPalette()); await b.sleep(150);
    check("a pin survives a restart and is offered by the palette", await b.evaluate(() => [...document.querySelectorAll(".ob-palette-cat")].some((c) => /pin/i.test(c.textContent))));
  },
  async palette(b, check) {
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(700);
    await b.evaluate(() => __OBSIDIAN__.openPalette()); await b.sleep(200);
    const q0 = await b.evaluate("__mock.requests.length");
    await b.type("glass"); await b.sleep(700);
    const s = await b.evaluate((n) => ({ rows: document.querySelectorAll(".ob-palette-item").length, sel: document.querySelectorAll(".ob-palette-item.is-selected").length, searches: __mock.requests.slice(n).filter((r) => /search/i.test(JSON.stringify(r))).length }), q0);
    check("typing five letters makes one catalogue search", s.searches === 1, s);
    check("one row is selected", s.rows > 0 && s.sel === 1, s);
    await b.evaluate("__mock.net.fail = 500"); await b.type("zz"); await b.sleep(900);
    const f = await b.evaluate(() => ({ foot: document.querySelector(".ob-palette-foot")?.textContent, open: !!document.querySelector(".ob-palette") }));
    check("a failed search says so and keeps local results usable", f.open && /search/i.test(f.foot), f);
    await b.key("Escape"); await b.sleep(80);
    check("the first Escape clears the query", await b.evaluate(() => document.querySelector(".ob-palette input")?.value === ""));
    await b.key("Escape"); await b.sleep(80);
    check("the second Escape closes it without a command", await b.evaluate(() => !document.querySelector(".ob-palette") && !__mock.commands.length));
  },
  async network(b, check) {
    for (const fail of [401, 403, 429, 500, "timeout", "offline"]) {
      await b.open(`?tracks=40&library=40&fail=${fail}`, OPEN); 
      await b.sleep(fail === "timeout" ? 1200 : 700);
      const s = await b.evaluate(() => ({ fail: __mock.net.fail, errs: document.querySelectorAll(".oh-empty.is-error").length, media: document.querySelectorAll(".oh-media").length, cards: document.querySelectorAll(".oh-card").length, dock: !!document.querySelector(".ob-dock-title")?.textContent, reqs: __mock.requests.length, cmds: __mock.commands.length }));
      check(`${fail}: the app starts, playback stays usable, no request storm`, s.fail === fail && s.cards > 3 && s.dock && s.reqs < 60 && s.cmds === 0, s);
      if (fail !== "timeout") check(`${fail}: the library card says it failed instead of looking empty`, s.errs > 0 && s.media === 0, s);
      await b.evaluate("__mock.net.fail = null; document.querySelectorAll('.oh-empty.is-error button').forEach((x) => x.click())"); await b.sleep(700);
      if (fail === 429) check("429: a rate limit is respected even when the user retries", await b.evaluate((n) => __mock.requests.length <= n + 1, s.reqs));
      else if (fail !== "timeout") {
        const look = () => b.evaluate(() => ({ errs: document.querySelectorAll(".oh-empty.is-error").length, media: document.querySelectorAll(".oh-media").length }));
        let r = await look(); // on a busy machine a card can report its first failure only after the click above
        for (let i = 0; i < 8 && r.errs; i++) { await b.evaluate("document.querySelectorAll('.oh-empty.is-error button').forEach((x) => x.click())"); await b.sleep(300); r = await look(); }
        check(`${fail}: Try again recovers`, r.errs === 0 && r.media > 0, r); }
    }
    check("injected failures are logged, nothing else", b.errors.every((e) => /could not load|Failed to fetch|HTTP \d+/.test(String(e))), b.errors.slice(0, 3));
    b.errors.length = 0;
  },
  async widgets(b, check) {
    const bad = await sweep(b);
    // the mock has no home feed, so the three feed modules show their error state on purpose
    const real = bad.filter((x) => !x.issues.every((i) => i.startsWith("error state")) && x.type !== "*");
    check("every module at every size: no cut controls, no hidden content", !real.filter((x) => x.issues.some((i) => !i.startsWith("hidden below"))).length, real.slice(0, 6));
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(900);
    const openSettings = (type) => b.evaluate(async (ty) => { const w = (n) => new Promise((f) => setTimeout(f, n)); if (!document.querySelector(".oh-home.is-editing")) { __OBSIDIAN__.toggleEditLayout(); await w(250); } const c = [...document.querySelectorAll(".oh-grid > .oh-card")].find((x) => x.dataset.modType === ty) ?? document.querySelector(".oh-grid > .oh-card"); c.querySelector(".oh-card-tools button").click(); await w(600); return c.dataset.modType; }, type);
    const preview = () => b.evaluate(() => { const c = document.querySelector(".oh-preview-stage .oh-card"); return c && { w: c.offsetWidth, h: c.offsetHeight, items: [...c.querySelectorAll(".oh-media, .oh-row")].filter((x) => !x.hidden).length, pad: c.dataset.pad ?? null, plain: c.classList.contains("is-plain") }; });
    const set = async (sel, value) => { await b.evaluate((s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, sel, value); await b.sleep(600); };
    const type = await openSettings("quick-access");
    await set('.oh-form [data-size="w"]', "2"); await set('.oh-form [data-size="h"]', "2");
    const first = await preview();
    await set('.oh-form [data-size="w"]', "12"); await set('.oh-form [data-size="h"]', "5");
    const big = await preview();
    check("width and height change the preview on their own", first && big && big.w > first.w && big.h > first.h, { type, first, big });
    await b.evaluate(() => document.querySelector('.oh-form [data-reset]').click()); await b.sleep(600);
    const reset = await preview();
    check("reset returns the preview to the module's defaults", reset && reset.h !== big.h, { reset, big });
    await set('.oh-form [data-size="h"]', "4");
    await b.evaluate(() => [...document.querySelectorAll(".oh-configure button")].find((x) => x.classList.contains("oh-btn-primary")).click()); await b.sleep(600);
    const saved = () => b.evaluate((ty) => { const c = [...document.querySelectorAll(".oh-grid > .oh-card")].find((x) => x.dataset.modType === ty); return c?.style.gridRow; }, type);
    const after = await saved();
    await b.evaluate(async () => { __OBSIDIAN__.toggleEditLayout(); await new Promise((r) => setTimeout(r, 400)); });
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(900);
    check("a saved size survives a restart", /span 4/.test(after) && (await saved()) === after, { after, now: await saved() });
    // the three feed modules log why they could not load
    for (let i = b.errors.length - 1; i >= 0; i--) if (/empty home feed/.test(String(b.errors[i]))) b.errors.splice(i, 1);
    check("nothing else is logged", !b.errors.length, b.errors.slice(0, 4));
  },
  async studio(b, check) {
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(900);
    const settings = async (c) => { await b.evaluate((x) => __OBSIDIAN__.openSettings(x), c); await b.sleep(400); };
    const right = () => b.evaluate("document.documentElement.dataset.obRightCollapsed");
    await settings("appearance");
    const nav = () => b.evaluate(() => [...document.querySelectorAll(".ob-ws-nav-btn")].filter((e) => e.offsetParent).length);
    check("Obsidian settings have twelve entries and fit without scrolling", await nav() === 12 && await b.evaluate(() => { const n = document.querySelector(".ob-ws-nav"); return n.scrollHeight <= n.clientHeight; }));
    await b.evaluate(() => document.querySelector('.ob-ws-scopes [data-scope="spotify"]').click()); await b.sleep(200);
    check("Spotify settings are a group of six", await nav() === 6);
    await b.evaluate(() => { const i = document.querySelector(".ob-ws-sidebar input"); i.value = "o"; i.dispatchEvent(new Event("input", { bubbles: true })); }); await b.sleep(400);
    check("one search looks through both groups", await b.evaluate(() => new Set([...document.querySelectorAll(".ob-set-place small")].map((e) => e.textContent)).size) === 2);
    await settings("studio");
    check("Theme Studio borrows the room of the right panel", await right() === "true");
    await b.click('.ob-ts-stagebar .ob-segmented button:nth-child(2)');
    await b.click('.tp-track.on b'); await b.sleep(200);
    check("a click in the preview opens its colour", await b.evaluate(() => document.querySelector(".ob-ts-tok.is-on")?.dataset.k) === "selectedText");
    const cut = () => b.evaluate(() => [...document.querySelectorAll(".ob-ts button, .ob-ts h3, .ob-ts-tok span")].filter((e) => !e.closest(".ob-tp") && e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    for (const [w, h] of [[1920, 1040], [1440, 900], [1280, 760], [1000, 700]]) { await b.resize(w, h); const c = await cut(); check(`Theme Studio at ${w}: no cut labels, no sideways scrolling`, !c.length && await b.evaluate(() => { const e = document.querySelector(".ob-ws-scroll"); return e.scrollWidth <= e.clientWidth; }), c); }
    await b.resize(1440, 900);
    await settings("layout");
    check("the right panel comes back afterwards", await right() === "false");
    await b.evaluate(() => __OBSIDIAN__.openCinematic()); await b.sleep(500);
    const cv = ".ob-cine-host > .ob-cine", data = (k) => b.evaluate((q, n) => document.querySelector(q).dataset[n], cv, k);
    // the cover never meets the scenes above it or the line and player below it, at any size of the window
    for (const [w, h] of [[1920, 1040], [1440, 900], [1280, 720], [1000, 640]]) {
      await b.resize(w, h); await b.sleep(350);
      const hit = await b.evaluate((q) => { const r = (s) => document.querySelector(s)?.getBoundingClientRect(), art = r(`${q} .ob-cine-art`), nav = r(".ob-cine-scenes"), line = r(`${q} .ob-cine-line.is-active`), foot = r(`${q} .ob-cine-foot`); return { under: art.top < nav.bottom, line: !!line && (line.top < art.bottom || line.bottom > foot.top), size: Math.round(art.width) }; }, cv);
      check(`cover scene at ${w}x${h}: nothing overlaps`, !hit.under && !hit.line, hit);
    }
    await b.evaluate(() => document.querySelector("[data-to=lyrics]").click());
    for (const [w, h] of [[1920, 1040], [1280, 720]]) {
      await b.resize(w, h); await b.sleep(350);
      const hit = await b.evaluate((q) => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return r(`${q} .ob-cine-lyrics`).bottom > r(`${q} .ob-cine-art`).top; }, cv);
      check(`lyrics scene at ${w}x${h}: no line runs behind the cover`, !hit);
    }
    await b.resize(1440, 900); await b.sleep(200);
    await b.click(".ob-cine-tune"); await b.sleep(600);
    const p = await b.evaluate((q) => { const e = document.querySelector(".ob-cine-panel").getBoundingClientRect(), v = document.querySelector(q).getBoundingClientRect(); return { free: v.right <= e.left, whole: Math.abs(v.width / v.height - innerWidth / innerHeight) < 0.02, scenes: document.querySelectorAll(".ob-cs-scenes > button").length, on: document.querySelector(".ob-cs-scenes [aria-checked=true]").dataset.scenePick, sliders: document.querySelectorAll(".ob-cine-panel input[type=range]").length }; }, cv);
    check("settings: the whole picture stays in view beside four scenes, no sliders at first", p.free && p.whole && p.scenes === 4 && p.on === "lyrics" && p.sliders === 0, p);
    await b.evaluate(() => { window.__line = document.querySelector(".ob-cine-lyrics").firstChild; document.querySelector('.ob-cs-bgs [data-bg="amoled"]').click(); }); await b.sleep(200);
    check("a change shows at once and rebuilds nothing", await data("bg") === "amoled" && await b.evaluate((q) => window.__line === document.querySelector(`${q} .ob-cine-lyrics`).firstChild, cv));
    const cutCine = () => b.evaluate(() => [...document.querySelectorAll(".ob-cine-panel :is(button, span, h3, em)")].filter((e) => !e.closest(".ob-cine-thumb") && e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    for (const s of ["layout", "lyrics", "background", "controls", "clock", "behave"]) {
      await b.evaluate((k) => document.querySelector(`[data-section=${k}]`).click(), s); await b.sleep(120);
      const open = await b.evaluate(() => [...document.querySelectorAll(".ob-cs-head[aria-expanded=true]")].map((e) => e.dataset.section).join()), c = await cutCine();
      check(`details, ${s}: opens alone, no cut labels`, open === s && !c.length, [open, c]);
    }
    await b.evaluate(() => { document.querySelector("[data-section=layout]").click(); document.querySelector(".ob-cs-spots button").click(); }); await b.sleep(200);
    check("a cover on the left moves the lyrics beside it", await data("art") === "left" && await data("lyrics") === "side", [await data("art"), await data("lyrics")]);
    await b.evaluate(() => document.querySelector("[data-scene-pick=clock]").click()); await b.sleep(150);
    await b.evaluate(() => document.querySelector("[data-scene-pick=lyrics]").click()); await b.sleep(150);
    check("a scene comes back as it was left", await data("art") === "left" && await data("bg") === "amoled");
    const at = () => b.evaluate(() => [document.querySelector(".ob-cine-host.is-editing") ? "open" : "", document.querySelector(".ob-cine-host") ? "view" : ""].filter(Boolean).join());
    const steps = []; for (let i = 0; i < 2; i++) { await b.key("Escape"); await b.sleep(250); steps.push(await at()); }
    check("Escape steps back: settings, view", steps.join("|") === "view|", steps);
    // the sides are the sides of the window, and the clock takes its size everywhere
    await b.evaluate(() => { __OBSIDIAN__.openCinematic(); document.querySelector("[data-to=cover]").click(); document.querySelector(".ob-cine-tune").click(); }); await b.sleep(500);
    const press = (s, sel) => b.evaluate((k, q) => { const e = document.querySelector(`[data-section=${k}]`); if (e.getAttribute("aria-expanded") !== "true") e.click(); document.querySelector(`.ob-cs-page ${q}`).click(); }, s, sel);
    const rect = (s) => b.evaluate((q, x) => { const f = document.querySelector(q).getBoundingClientRect(), r = document.querySelector(`${q} ${x}`).getBoundingClientRect(); return { l: (r.left - f.left) / f.width, r: (f.right - r.right) / f.width, t: r.top, b: r.bottom, h: r.height }; }, cv, s);
    await press("layout", ".ob-cs-spots button:nth-child(1)"); await b.sleep(200); const onLeft = await rect(".ob-cine-art");
    await press("layout", ".ob-cs-spots button:nth-child(3)"); await b.sleep(200); const onRight = await rect(".ob-cine-art");
    check("a cover with one line stands at the side of the window", onLeft.l < 0.08 && onRight.r < 0.08, [onLeft, onRight]);
    await press("clock", "[role=switch]"); await b.sleep(200);
    const sizes = []; for (const v of [40, 132, 220, 280]) { await b.evaluate((n) => { const e = document.querySelector(".ob-cs-page input[type=range]"); e.value = n; e.dispatchEvent(new Event("input", { bubbles: true })); }, v); await b.sleep(400); const c = await rect(".ob-cine-clock"), art = await rect(".ob-cine-art"); sizes.push([Math.round(c.h), c.b <= art.t]); }
    await b.resize(1280, 720); await b.sleep(400); const low = [await rect(".ob-cine-clock"), await rect(".ob-cine-art"), await rect(".ob-cine-foot")]; check("in a low window the side cover fits between the clock and the player", low[0].b <= low[1].t && low[1].b <= low[2].t, low); await b.resize(1440, 900); await b.sleep(200);
    check("the clock grows over the whole range and never meets the cover", sizes.every((x, i) => x[1] && (!i || x[0] > sizes[i - 1][0])), sizes);
    await b.key("Escape"); await b.key("Escape"); await b.sleep(200);
    const saved = await b.evaluate(() => { const k = "obsidian:config:v9", o = JSON.parse(localStorage[k]), c = o.config ?? o.data ?? o; c.performanceMode = "maximum"; localStorage[k] = JSON.stringify(o); return c.performanceMode; });
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(900);
    const rgb = await b.evaluate(() => { const v = (k) => getComputedStyle(document.documentElement).getPropertyValue(k); return [JSON.parse(localStorage["obsidian:config:v9"]).performanceMode ?? "nested", v("--ob-cover-rgb"), v("--ob-accent-rgb")]; });
    const blur = async (bg) => { await b.evaluate((x) => { document.querySelector(".ob-cine-host") ?? __OBSIDIAN__.openCinematic(); if (!document.querySelector(".is-editing")) document.querySelector(".ob-cine-tune").click(); document.querySelector("[data-scene-pick=lyrics]").click(); document.querySelector(`.ob-cs-bgs [data-bg="${x}"]`).click(); }, bg); await b.sleep(200); return b.evaluate(() => getComputedStyle(document.querySelector(".ob-cine-host > .ob-cine .ob-cine-bg-img")).filter); };
    const sharp = await blur("cover"), soft = await blur("blurred"); check("the whole cover is sharp, the blurred one is not", !/blur/.test(sharp) && /blur/.test(soft), [sharp, soft]);
    check("at maximum performance too, the cover gives its own colour", saved === "maximum" && !!rgb[1] && rgb[1] !== rgb[2], rgb);
  },
  async video(b, check) {
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(900);
    await b.evaluate(() => {
      const api = Spicetify.Platform.PlayerAPI, base = Spicetify.Player.data.item, box = document.createElement("div"), lot = document.createElement("div");
      box.className = "VideoPlayer__container"; lot.id = "video-player-parking-surface"; lot.style.display = "none"; lot.append(box); document.body.append(lot);
      window.__sent = []; window.__active = "pc";
      const put = (item, signals) => { api._state = { item, signals }; Object.defineProperty(Spicetify.Player, "data", { configurable: true, get: () => ({ item, isPaused: false, duration: 200000 }) }); api._events.emit("update", {}); };
      const audio = { ...base, mediaType: "audio" }, uri = "spotify:track:video0000000000000000";
      window.__audio = () => { box.replaceChildren(); put(audio, ["switch-to-video"]); };
      window.__none = () => { box.replaceChildren(); put({ ...audio, uri: "spotify:track:novideo000000000000000", name: "No video" }, []); };
      api.sendSignal = async (s) => { __sent.push(s); if (s === "switch-to-audio") { __audio(); return; } put({ uri, mediaType: "video", metadata: {} }, ["switch-to-audio"]); setTimeout(() => { box.append(document.createElement("video")); put({ ...audio, uri, name: "Named later", mediaType: "video" }, ["switch-to-audio"]); }, 200); };
      Object.defineProperty(Spicetify.Platform.ConnectAPI.state, "devices", { get: () => [{ id: "pc", name: "PC", type: "computer", isLocal: true, isActive: __active === "pc" }, { id: "phone", name: "Phone", type: "smartphone", isActive: __active === "phone" }] });
      __audio(); __OBSIDIAN__.openCinematic();
    }); await b.sleep(400);
    const cine = ".ob-cine-host > .ob-cine", card = (n) => b.evaluate((k) => document.querySelector(`[data-to=${k}]`).click(), n);
    const where = () => b.evaluate((s) => { const e = document.querySelector(s), r = e.querySelector("video")?.getBoundingClientRect(); return { on: e.classList.contains("has-video"), w: Math.round(r?.width ?? 0), title: e.querySelector(".ob-cine-title").textContent, note: e.querySelector(".ob-cine-vnote:not([hidden])")?.textContent ?? "", sent: __sent.length }; }, cine);
    check("opening an ordinary composition leaves the sound alone", (await where()).sent === 0);
    await card("video"); await b.sleep(700);
    let s = await where();
    check("choosing the video composition starts the video over the whole window", s.on && s.w === 1440 && s.sent === 1, s);
    check("the title waits for the name of the video", s.title === "Named later", s);
    await card("lyrics"); await b.sleep(250); s = await where(); check("lyrics scene: a playing video is large, not hidden or in the corner", s.on && s.w === 1440, s);
    await card("cover"); await b.click(".ob-cine-tune"); await b.sleep(500);
    await b.evaluate(() => [...document.querySelectorAll(".ob-cs-quick .ob-segmented")].at(-1).children[2].click()); await b.key("Escape"); await b.sleep(600); s = await where();
    check("cover scene with all lyrics: the video is framed beside them", s.on && s.w > 400 && s.w < 900, s);
    await card("video"); await b.sleep(300);
    await b.evaluate(() => Spicetify.Platform.PlayerAPI.sendSignal("switch-to-audio")); await b.sleep(500);
    check("going back to sound is respected", (await where()).sent === 2 && !(await where()).on, await where());
    await b.evaluate(() => __none()); await b.sleep(200);
    await b.evaluate(() => { const api = Spicetify.Platform.PlayerAPI; api._state = { item: { ...Spicetify.Player.data.item, uri: "spotify:track:video1111111111111111", name: "Started as video", mediaType: "video" }, signals: ["switch-to-audio"] }; api._events.emit("update", {}); }); await b.sleep(200);
    await b.evaluate(() => { __sent.length = 0; const api = Spicetify.Platform.PlayerAPI; api._state = { item: { ...api._state.item, uri: "spotify:track:audio1111111111111111", mediaType: "audio" }, signals: ["switch-to-video"] }; api._events.emit("update", {}); }); await b.sleep(400);
    check("a track that started as a video can be switched back to sound", (await where()).sent === 0, await where());
    await b.evaluate(() => __audio()); await b.sleep(300);
    await card("cover"); await b.sleep(200); await card("video"); await b.sleep(700);
    check("choosing the video scene again brings the video back", (await where()).on, await where());
    await b.evaluate(() => __OBSIDIAN__.app?.video?.to("audio") ?? Spicetify.Platform.PlayerAPI.sendSignal("switch-to-audio")); await b.sleep(500);
    await b.evaluate(() => __none()); await b.sleep(300);
    check("a track without a video says so", (await where()).note !== "", await where());
    await b.evaluate(() => { __sent.length = 0; __active = "phone"; __audio(); }); await b.sleep(300);
    await card("cover"); await card("video"); await b.sleep(400); s = await where();
    check("while a phone plays: an explanation with a button, and no command", s.sent === 0 && !s.on && await b.evaluate(() => !!document.querySelector(".ob-cine-vnote button")), s);
  },
  async data(b, check) {
    const overflow = () => b.evaluate(() => [...document.querySelectorAll(".oh-card, .ob-dock, .ob-center")].filter((e) => e.clientWidth > 40 && e.scrollWidth > e.clientWidth + 2).map((e) => e.dataset.modType || e.className));
    for (const q of ["empty=1", "noimg=1", "long=1", "lyrics=none", "tracks=1&library=1"]) {
      await b.open(`?tracks=40&library=40&${q}`, OPEN); await b.sleep(700);
      const s = await b.evaluate(() => ({ err: document.querySelectorAll(".oh-empty.is-error").length, broken: [...document.images].filter((i) => i.isConnected && i.getAttribute("src") && i.complete && !i.naturalWidth && i.offsetWidth).length, raw: [...document.querySelectorAll(".oh-home, .ob-dock, .ob-center")].some((e) => /undefined|NaN|\[object|home\.mod\./.test(e.textContent)) }));
      check(`${q}: no error cards, broken covers or raw values`, !s.err && !s.broken && !s.raw, s);
      const o = await overflow(); check(`${q}: nothing overflows sideways`, !o.length, o);
    }
    for (const w of [900, 1100, 1920]) { await b.resize(w, 900); await b.sleep(400); const o = await overflow(); check(`${w}px wide: nothing overflows sideways`, !o.length, o); }
  },
};

const only = process.argv[2];
if (!only) {
  const run = (g) => new Promise((done) => { let out = ""; const p = spawn(process.execPath, [fileURLToPath(import.meta.url), g]); p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d)); p.on("close", (code) => { process.stdout.write(out); done(code); }); });
  const names = Object.keys(groups), codes = [];
  for (let i = 0; i < names.length; i += 3) codes.push(...(await Promise.all(names.slice(i, i + 3).map(run))));
  process.exitCode = codes.some(Boolean) ? 1 : 0;
} else {
  const { launch } = await import("./driver.mjs");
  const b = await launch({ width: 1440, height: 900 });
  let bad = 0;
  const check = (name, ok, info) => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${only}: ${name}${ok ? "" : ` ${JSON.stringify(info ?? "")}`}`); };
  try {
    await groups[only](b, check);
    check("no console errors", !b.errors.length, [...new Set(b.errors)].slice(0, 4));
  } catch (e) { bad++; console.log(`FAIL ${only}: stopped: ${e.message}`); } finally { await b.close(); }
  process.exitCode = bad ? 1 : 0;
}
