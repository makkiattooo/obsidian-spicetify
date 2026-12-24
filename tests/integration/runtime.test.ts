/**
 * Integration tests for ObsidianApp lifecycle, workspace dismissal on
 * route/search, Playback Dock, Playback Center, Cinematic, Command Palette,
 * preset/language switching, and zero-leak disposal.
 *
 * Uses a minimal DOM harness + realistic mocked Spicetify global.
 * Note: These tests verify Obsidian's logic & DOM integration against
 * mocked interfaces; live Spotify Desktop runtime verification is separate.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { counters } from "../../src/core/lifecycle.ts";
import { ObsidianApp } from "../../src/main.ts";
import { HistoryDB } from "../../src/history/db.ts";
import type { KV } from "../../src/state/store.ts";

/* ---- Minimal DOM implementation for Node integration tests ---- */
class FakeElement {
  tagName: string;
  children: FakeElement[] = [];
  parentNode: FakeElement | null = null;
  attributes = new Map<string, string>();
  listeners = new Map<string, Set<(e: any) => void>>();
  styleMap = new Map<string, string>();
  style: any;
  textContent = "";
  value = "";
  src = "";
  alt = "";
  disabled = false;
  selected = false;
  type = "";
  onwheel: any = null;
  onchange: any = null;
  classList: {
    set: Set<string>;
    add: (...c: string[]) => void;
    remove: (...c: string[]) => void;
    toggle: (c: string, force?: boolean) => boolean;
    contains: (c: string) => boolean;
  };

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
    const set = new Set<string>();
    this.classList = {
      set,
      add: (...cs) => cs.forEach((c) => c && set.add(c)),
      remove: (...cs) => cs.forEach((c) => set.delete(c)),
      toggle: (c, f) => {
        const next = f === undefined ? !set.has(c) : f;
        if (next) set.add(c);
        else set.delete(c);
        return next;
      },
      contains: (c) => set.has(c),
    };
    this.style = new Proxy(this.styleMap, {
      get: (t, p: string) => {
        if (p === "setProperty") return (k: string, v: string) => t.set(k, v);
        if (p === "removeProperty") return (k: string) => t.delete(k);
        if (p === "getPropertyValue") return (k: string) => t.get(k) ?? "";
        return t.get(p) ?? "";
      },
      set: (t, p: string, v: string) => { t.set(p, String(v)); return true; },
    });
  }

  get className() { return [...this.classList.set].join(" "); }
  set className(v: string) { this.classList.set.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.set.add(c)); }
  get isConnected(): boolean { return this.parentNode ? this.parentNode.isConnected : this.tagName === "HTML" || this.tagName === "DOCUMENT"; }
  get childNodes() { return this.children; }
  contains(n: unknown): boolean { return n === this || this.children.some((c) => c.contains?.(n)); }
  insertBefore(n: FakeElement, ref: FakeElement | null) {
    n.remove();
    const i = ref ? this.children.indexOf(ref) : -1;
    n.parentNode = this;
    if (i < 0) this.children.push(n); else this.children.splice(i, 0, n);
    return n;
  }
  replaceChildren(...nodes: any[]) { while (this.children.length) this.removeChild(this.children[0]); this.append(...nodes); }
  get firstChild() { return this.children[0] ?? null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { return this.children[this.children.length - 1] ?? null; }

  setAttribute(k: string, v: string) {
    if (k === "class") this.className = v;
    else this.attributes.set(k, String(v));
  }
  getAttribute(k: string) { return k === "class" ? this.className : (this.attributes.get(k) ?? null); }
  hasAttribute(k: string) { return this.attributes.has(k); }
  removeAttribute(k: string) { this.attributes.delete(k); }

  append(...nodes: any[]) {
    for (const n of nodes) {
      if (n instanceof FakeElement) {
        n.remove();
        n.parentNode = this;
        this.children.push(n);
      } else if (typeof n === "string") {
        this.textContent += n;
      }
    }
  }
  prepend(...nodes: any[]) {
    for (const n of [...nodes].reverse()) {
      if (n instanceof FakeElement) {
        n.remove();
        n.parentNode = this;
        this.children.unshift(n);
      }
    }
  }
  removeChild(c: FakeElement) {
    const i = this.children.indexOf(c);
    if (i >= 0) { this.children.splice(i, 1); c.parentNode = null; }
  }
  remove() { this.parentNode?.removeChild(this); }
  focus() { (globalThis as any).document.activeElement = this; }
  click() { this.dispatchEvent({ type: "click", target: this, preventDefault() {}, stopPropagation() {} }); }
  getBoundingClientRect() { return { width: 360, height: 600 }; }

  addEventListener(type: string, fn: (e: any) => void) {
    let s = this.listeners.get(type);
    if (!s) this.listeners.set(type, (s = new Set()));
    s.add(fn);
  }
  removeEventListener(type: string, fn: (e: any) => void) { this.listeners.get(type)?.delete(fn); }
  dispatchEvent(ev: any) {
    if (!(ev instanceof Event)) ev.target = ev.target ?? this;
    for (const fn of [...(this.listeners.get(ev.type) ?? [])]) fn(ev);
    if (this.parentNode && ev.bubbles !== false) this.parentNode.dispatchEvent(ev);
  }

  matches(sel: string): boolean {
    return sel.split(",").some((part) => {
      const s = part.trim();
      if (s.startsWith(".")) return this.classList.contains(s.slice(1));
      if (s.startsWith("#")) return this.attributes.get("id") === s.slice(1);
      const m = /^\[([a-z0-9-]+)=["']([^"']+)["']\]$/i.exec(s);
      if (m) return this.attributes.get(m[1]) === m[2];
      return this.tagName === s.toUpperCase();
    });
  }
  closest(sel: string): FakeElement | null {
    let cur: FakeElement | null = this;
    while (cur) { if (cur.matches(sel)) return cur; cur = cur.parentNode; }
    return null;
  }
  querySelector(sel: string): FakeElement | null {
    for (const c of this.children) {
      if (c.matches(sel)) return c;
      const deep = c.querySelector(sel);
      if (deep) return deep;
    }
    return null;
  }
  querySelectorAll(sel: string): FakeElement[] {
    const out: FakeElement[] = [];
    for (const c of this.children) {
      if (c.matches(sel)) out.push(c);
      out.push(...c.querySelectorAll(sel));
    }
    return out;
  }
}

function installHarness() {
  const docEl = new FakeElement("html");
  const body = new FakeElement("body");
  docEl.append(body);

  // Representative Spotify Desktop shell
  const nav = new FakeElement("div"); nav.className = "Root__globalNav";
  const homeBtn = new FakeElement("button"); homeBtn.setAttribute("data-testid", "home-button");
  const topRight = new FakeElement("div"); topRight.className = "main-globalNav-rightSection";
  const searchInp = new FakeElement("input"); searchInp.setAttribute("data-testid", "search-input");
  const searchBox = new FakeElement("div"); searchBox.className = "main-globalNav-searchContainer";
  searchBox.append(searchInp);
  nav.append(homeBtn, searchBox, topRight);

  const left = new FakeElement("div"); left.className = "Root__nav-bar";
  const main = new FakeElement("div"); main.className = "Root__main-view";
  const right = new FakeElement("div"); right.className = "Root__right-sidebar";
  const footer = new FakeElement("div"); footer.className = "Root__now-playing-bar";
  body.append(nav, left, main, right, footer);

  const doc: any = new FakeElement("document");
  doc.append(docEl);
  doc.documentElement = docEl;
  doc.body = body;
  doc.activeElement = body;
  doc.visibilityState = "visible";
  doc.fullscreenElement = null;
  doc.createElement = (tag: string) => new FakeElement(tag);
  doc.createElementNS = (_ns: string, tag: string) => new FakeElement(tag);
  doc.createTextNode = (s: string) => s;
  doc.querySelector = (s: string) => docEl.querySelector(s);
  doc.querySelectorAll = (s: string) => docEl.querySelectorAll(s);

  const win: any = new FakeElement("window");
  win.document = doc;
  (globalThis as any).Node = FakeElement;
  (globalThis as any).document = doc;
  (globalThis as any).window = win;

  // Mock Spicetify
  const playerListeners = new Map<string, Set<(e?: any) => void>>();
  const routeListeners = new Set<(loc: { pathname: string }) => void>();
  let currentTrack = {
    uri: "spotify:track:1111111111111111111111",
    name: "Nightcall",
    artists: [{ name: "Kavinsky", uri: "spotify:artist:1" }],
    album: { name: "OutRun", uri: "spotify:album:1" },
    duration: { milliseconds: 258_000 },
    metadata: { image_url: "https://i.scdn.co/image/abc" },
  };
  let isPaused = false;
  let route = "/";

  (globalThis as any).Spicetify = {
    Config: { version: "2.46.7" },
    Locale: { getLocale: () => "en" },
    LocalStorage: { get: () => null, set: () => {} },
    showNotification: () => {},
    Player: {
      data: { item: currentTrack, isPaused, context: { uri: "spotify:playlist:1" } },
      addEventListener: (k: string, fn: any) => (playerListeners.get(k) ?? playerListeners.set(k, new Set()).get(k)!).add(fn),
      removeEventListener: (k: string, fn: any) => playerListeners.get(k)?.delete(fn),
      getProgress: () => 45_000,
      getDuration: () => 258_000,
      getShuffle: () => false,
      getRepeat: () => 0,
      getVolume: () => 0.8,
      getMute: () => false,
      getHeart: () => true,
      togglePlay: () => { isPaused = !isPaused; (globalThis as any).Spicetify.Player.data.isPaused = isPaused; },
      next: () => {},
      back: () => {},
      seek: () => {},
      setShuffle: () => {},
      toggleShuffle: () => {},
      setRepeat: () => {},
      setVolume: () => {},
      toggleMute: () => {},
      toggleHeart: () => {},
    },
    Queue: {
      track: { contextTrack: currentTrack },
      nextTracks: [{ provider: "queue", contextTrack: { uri: "spotify:track:2222222222222222222222", name: "Resonance", artists: [{ name: "HOME", uri: "spotify:artist:2" }], duration: { milliseconds: 212_000 } } }],
      prevTracks: [],
    },
    CosmosAsync: {
      get: async () => ({
        lyrics: { syncType: "LINE_SYNCED", provider: "Musixmatch", lines: [{ startTimeMs: "10000", words: "I'm giving you a night call" }] },
      }),
    },
    Platform: {
      version: "1.2.50",
      History: {
        location: { pathname: route },
        push: (p: string) => { route = p; (globalThis as any).Spicetify.Platform.History.location.pathname = p; routeListeners.forEach((fn) => fn({ pathname: p })); },
        listen: (fn: any) => { routeListeners.add(fn); return () => routeListeners.delete(fn); },
      },
    },
  };

  return { doc, main, homeBtn, searchInp, right, footer, emitRoute: (p: string) => (globalThis as any).Spicetify.Platform.History.push(p) };
}

function memKV(): KV {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); }, remove: (k) => { m.delete(k); } };
}

describe("ObsidianApp integration", () => {
  let harness: ReturnType<typeof installHarness>;
  let app: ObsidianApp;

  beforeEach(() => {
    harness = installHarness();
    app = new ObsidianApp({ kv: memKV(), db: new HistoryDB(undefined) });
    app.start();
  });

  afterEach(() => {
    app.dispose();
  });

  it("mounts Chrome, Playback Dock, and Playback Center with real track & queue data", async () => {
    assert.ok(harness.doc.querySelector(".ob-chrome-actions"));
    assert.ok(harness.footer.querySelector(".ob-dock"));
    assert.equal(harness.footer.querySelector(".ob-dock-title")?.textContent, "Nightcall");
    assert.ok(harness.right.querySelector(".ob-center"));
    assert.ok(harness.right.querySelector(".ob-np-title")?.textContent === "Nightcall");

    // Switch to Queue tab and verify real queue item renders (never empty)
    app.openCenterTab("queue");
    await new Promise((r) => setTimeout(r, 10));
    const qTitles = harness.right.querySelectorAll(".ob-queue-title").map((e: any) => e.textContent);
    assert.ok(qTitles.includes("Resonance"));

    // Switch to Lyrics tab and verify real synced lyrics render
    app.openCenterTab("lyrics");
    await new Promise((r) => setTimeout(r, 10));
    const lyricLines = harness.right.querySelectorAll(".ob-lyric-line").map((e: any) => e.textContent);
    assert.ok(lyricLines.some((l: string) => l.includes("night call")));
  });

  it("dismisses Settings immediately on Home click (even on '/'), route change, and Search input", () => {
    app.openWorkspace("settings");
    assert.ok(harness.main.querySelector(".ob-workspace"));

    // Clicking Home while already on '/' closes Settings immediately via capture pointerdown
    harness.homeBtn.dispatchEvent({ type: "pointerdown", target: harness.homeBtn });
    assert.equal(harness.main.querySelector(".ob-workspace"), null);

    // Navigating to a playlist/search route dismisses settings
    app.openWorkspace("settings");
    harness.emitRoute("/search/daft%20punk");
    assert.equal(harness.main.querySelector(".ob-workspace"), null);

    // Typing into Spotify search input also dismisses settings immediately
    app.openWorkspace("settings");
    assert.ok(harness.main.querySelector(".ob-workspace"));
    harness.searchInp.dispatchEvent({ type: "input", target: harness.searchInp });
    assert.equal(harness.main.querySelector(".ob-workspace"), null);
  });

  it("supports sidebar resizing, collapsing, maximizing, swapping, native CSS var sync, and layout reset", () => {
    assert.equal(harness.doc.documentElement.getAttribute("data-ob-swap"), "false");
    assert.equal(harness.doc.documentElement.style.getPropertyValue("--left-sidebar-width"), "280px");
    assert.equal(harness.doc.documentElement.style.getPropertyValue("--right-sidebar-width"), "340px");

    app.layout.swapSidebars();
    assert.equal(harness.doc.documentElement.getAttribute("data-ob-swap"), "true");

    app.layout.toggleMaximize("right");
    assert.equal(harness.doc.documentElement.getAttribute("data-ob-right-max"), "true");

    app.layout.toggleLeft();
    assert.equal(harness.doc.documentElement.getAttribute("data-ob-left-collapsed"), "true");
    assert.equal(harness.doc.documentElement.style.getPropertyValue("--ob-left-w"), "0px");
    assert.equal(harness.doc.documentElement.style.getPropertyValue("--left-sidebar-width"), "0px");
    assert.equal(harness.doc.documentElement.style.getPropertyValue("--ob-left-gap"), "0px");

    // Expanding restores previous width
    app.layout.toggleLeft();
    assert.equal(harness.doc.documentElement.style.getPropertyValue("--left-sidebar-width"), "280px");

    app.layout.resetLayout();
    assert.equal(harness.doc.documentElement.getAttribute("data-ob-swap"), "false");
    assert.equal(harness.doc.documentElement.getAttribute("data-ob-left-collapsed"), "false");
    assert.equal(harness.doc.documentElement.getAttribute("data-ob-right-max"), "false");
  });

  it("opens and closes Cinematic 3.0 and Command Palette cleanly", () => {
    app.cinematic.open();
    assert.equal(app.cinematic.isOpen, true);
    assert.ok(harness.doc.querySelector(".ob-cine"));
    app.cinematic.close();
    assert.equal(app.cinematic.isOpen, false);

    app.palette.open();
    assert.equal(app.palette.isOpen, true);
    app.palette.close();
    assert.equal(app.palette.isOpen, false);
  });

  it("switches presets and language live without restarting", () => {
    const errs: unknown[][] = [];
    const origErr = console.error;
    console.error = (...args: unknown[]) => errs.push(args);
    try {
      app.store.update({ preset: "AMOLED" });
      app.theme.applyNow(app.store.get());
      assert.equal(harness.doc.documentElement.getAttribute("data-ob-amoled"), "true");
      assert.equal(harness.doc.documentElement.style.getPropertyValue("--ob-bg"), "#000000");

      app.store.update({ language: "pl-PL" });
      assert.equal(harness.doc.querySelector('[data-item="settings"]')?.getAttribute("aria-label"), "Ustawienia Obsidian");
      assert.equal(errs.length, 0, `Unexpected runtime errors: ${JSON.stringify(errs)}`);
    } finally {
      console.error = origErr;
    }
  });

  it("cleans up all listeners, timers, and observers on repeated init/dispose cycles (zero leaks)", () => {
    app.dispose();
    assert.equal(counters.listeners, 0, "listeners leaked");
    assert.equal(counters.timers, 0, "timers leaked");
    assert.equal(counters.observers, 0, "observers leaked");

    // Second cycle
    const app2 = new ObsidianApp({ kv: memKV(), db: new HistoryDB(undefined) });
    app2.start();
    app2.openWorkspace("settings");
    app2.dispose();
    assert.equal(counters.listeners, 0);
    assert.equal(counters.timers, 0);
    assert.equal(counters.observers, 0);
  });

  it("degrades gracefully when Spicetify APIs are missing", () => {
    (globalThis as any).Spicetify = undefined;
    const degraded = new ObsidianApp({ kv: memKV(), db: new HistoryDB(undefined) });
    assert.doesNotThrow(() => degraded.start());
    assert.equal(degraded.platform.capabilities().player, false);
    degraded.dispose();
  });
});
