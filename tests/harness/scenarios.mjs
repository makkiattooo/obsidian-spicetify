/**
 * End-to-end scenarios in a real (headless) browser against the mocked Spotify client. Nothing here can reach a real account.
 * node tests/harness/scenarios.mjs            all groups, in parallel browsers
 * node tests/harness/scenarios.mjs network    one group
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const OPEN = "document.querySelectorAll('.oh-card').length > 3";
const groups = {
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
  },
  async studio(b, check) {
    await b.open("?tracks=80&library=60", OPEN); await b.sleep(900);
    const settings = async (c) => { await b.evaluate((x) => __OBSIDIAN__.openSettings(x), c); await b.sleep(400); };
    const right = () => b.evaluate("document.documentElement.dataset.obRightCollapsed");
    await settings("appearance");
    const nav = () => b.evaluate(() => [...document.querySelectorAll(".ob-ws-nav-btn")].filter((e) => e.offsetParent).length);
    check("Obsidian settings have eleven entries and fit without scrolling", await nav() === 11 && await b.evaluate(() => { const n = document.querySelector(".ob-ws-nav"); return n.scrollHeight <= n.clientHeight; }));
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
    const box = () => b.evaluate(() => { const r = document.querySelector(".ob-cine-art").getBoundingClientRect(); return [r.x, r.y, r.width].map(Math.round).join(); }), before = await box();
    await b.click(".ob-cine-top.is-start button"); await b.sleep(400);
    const p = await b.evaluate(() => { const e = document.querySelector(".ob-cine-panel"), r = e.getBoundingClientRect(); return { left: r.left, open: e.classList.contains("is-open"), sliders: e.querySelectorAll('input[type="range"]').length, cards: e.querySelectorAll(".ob-cine-thumb").length }; });
    check("quick settings open on the left, with no detailed controls", p.open && p.left < 60 && p.sliders === 0 && p.cards === 10, p);
    check("the composition keeps its place under the panel", await box() === before, [before, await box()]);
    await b.evaluate(() => { window.__line = document.querySelector(".ob-cine-lyrics").firstChild; document.querySelectorAll(".is-cine-quick .ob-cq-row [role=switch], .is-cine-quick .ob-cq-row button")[1].click(); }); await b.sleep(200);
    check("a change shows at once and rebuilds nothing", await b.evaluate(() => document.querySelector(".ob-cine-host > .ob-cine").dataset.art === "hidden" && window.__line === document.querySelector(".ob-cine-host > .ob-cine .ob-cine-lyrics").firstChild));
    await b.evaluate(() => document.querySelector(".is-cine-quick > .ob-btn").click()); await b.sleep(200);
    check("Advanced opens the full editor", await b.evaluate(() => document.querySelectorAll(".ob-cine-panel.is-full [role=tab]").length) === 6);
    const at = () => b.evaluate(() => [document.querySelector(".ob-cine-panel.is-full") ? "full" : "", document.querySelector(".ob-cine-panel.is-open") ? "open" : "", document.querySelector(".ob-cine-host") ? "view" : ""].filter(Boolean).join());
    const steps = []; for (let i = 0; i < 3; i++) { await b.key("Escape"); await b.sleep(250); steps.push(await at()); }
    check("Escape steps back: editor, quick settings, view", steps.join("|") === "open,view|view|", steps);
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
