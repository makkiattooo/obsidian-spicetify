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
