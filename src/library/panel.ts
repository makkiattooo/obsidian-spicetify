/**
 * Obsidian's library panel. Spotify's own list re-renders its whole React tree when it is collapsed, filtered or sorted; this one
 * reads the library once through the client's API and draws only the entries on screen, so those actions cost a few milliseconds.
 */
import { openBlend, openPeople } from "../playlists/editor.ts";
import { h, nextFrame, replace, setAttr } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import { Button, IconButton, askText, confirmDialog, menuLine, openContextMenu, openPopoverMenu, type MenuItem } from "../components/ui.ts";
import { scroller, topLayer } from "../components/layer.ts";
import { entityMenuItems } from "../components/entityMenu.ts";
import { renameFolderItem } from "../components/trackExtras.ts";
import { q } from "../platform/selectors.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { change } from "../pages/actions.ts";
import { LIKED } from "../pages/source.ts";
import { LIB_SORTS, arrange, sectioned, smart, tabsFor, toLibItem, type LibFacts, type LibItem, type LibRow, type LibTab } from "./model.ts";
import { fold } from "../pages/model.ts";
import type { ClientServices } from "../platform/client.ts";
import type { HistoryService } from "../history/service.ts";
import { LIB_SMART, type LibCfg } from "../state/studio.ts";

const P = (): any => (globalThis as any).Spicetify?.Platform;
const FALLBACK: Record<string, IconName> = { artist: "artist", album: "album", playlist: "playlist", folder: "storage", collection: "favorite", show: "audio", "your-episodes": "audio", audiobook: "audio" };
const OVERSCAN = 300, HEAD_H = 34, VIEW_KEY = "obsidian:library-view";
export interface LibraryDeps { platform: SpotifyPlatform; store: ConfigStore; client: ClientServices; history: HistoryService; /** The panel is shown as a narrow strip (chosen, or because the window is narrow). */ rail: () => boolean }

export class LibraryPanel {
  private el: HTMLElement | null = null;
  private view: Scope | null = null;
  private items: LibItem[] | null = null;
  private shown: LibItem[] = [];
  /** Rows as drawn: section headings and entries, with their place. */
  private rows: LibRow[] = [];
  private tops: { y: number; col: number; h: number }[] = [];
  private smart = "";
  private topArtists: string[] = [];
  /** Opened over the content while the panel itself stays narrow. */
  private peek = false;
  private held = false;
  private tab: LibTab = "all";
  private text = "";
  private folders: { uri: string; name: string }[] = [];
  private scrolls = new Map<string, number>();
  private nodes = new Map<number, HTMLElement>();
  private body = h("div", { class: "ob-lib-body", role: "list" });
  private list = h("div", { class: "ob-lib-list" }, this.body);
  private head = h("header", { class: "ob-lib-head" });
  private tabs = h("div", { class: "ob-lib-chips", role: "tablist" });
  private input = h("input", { type: "search", class: "ob-input ob-lib-find" });
  private width = 0;
  private cancel: (() => void) | null = null;
  private seq = 0;
  private geo = { row: 56, cols: 1, gap: 0 };
  private deps: LibraryDeps;

  // Last field: if building the elements above fails, no scope is left open.
  private scope = new Scope("library");

  constructor(deps: LibraryDeps) { this.deps = deps; }

  init(): void {
    this.restoreView();
    this.sync();
    this.scope.add(this.deps.store.events.on("change", ({ keys }) => {
      if (keys.includes("libraryOwn")) this.sync();
      else if (keys.includes("language")) { this.unmount(); this.sync(); }
      else if (keys.some((k) => ["libraryRail", "libraryMode", "libraryArtwork", "librarySort", "hidePodcasts", "density", "lib"].includes(k))) { if (keys.includes("libraryRail")) this.setPeek(false); this.paintHead(); this.paintTabs(); this.arrange(keys.some((k) => k === "librarySort" || k === "hidePodcasts")); }
    }));
    // the shell can be rebuilt by Spotify; the panel only has to be put back
    this.scope.interval(() => { if (this.deps.store.get().libraryOwn && !this.el?.isConnected) this.sync(); }, 2000);
  }

  private get lib(): LibCfg { return this.deps.store.get().lib; }
  private get rail(): boolean { return this.deps.rail() && !this.peek; }
  private restoreView(): void {
    if (!this.lib.remember) return;
    try { const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}"); if (typeof v.tab === "string") this.tab = v.tab as LibTab; if ((LIB_SMART as readonly string[]).includes(v.smart)) this.smart = v.smart; if (Number.isFinite(v.y)) this.scrolls.set(this.scrollKey, v.y); } catch { /* nothing kept */ }
  }
  private saveView(): void { if (this.lib.remember) try { localStorage.setItem(VIEW_KEY, JSON.stringify({ tab: this.tab, smart: this.smart, y: Math.round(this.folder ? 0 : this.list.scrollTop) })); } catch { /* full */ } }
  /** Shows the whole library above the content without moving it. */
  private setPeek(on: boolean, held = false): void {
    this.held = on && held;
    if (this.peek === on) return;
    this.peek = on;
    document.documentElement.toggleAttribute("data-ob-lib-peek", on);
    this.paintHead();
    this.arrange(false);
  }
  private toggleRail(): void {
    const { store } = this.deps, narrow = this.deps.rail();
    if (narrow && (this.lib.overlay || !store.get().libraryRail)) this.setPeek(!this.peek, true);
    else { this.setPeek(false); store.update({ libraryRail: !store.get().libraryRail }); }
  }
  private facts(): LibFacts { return { downloaded: (u) => this.deps.client.offline(u) === "yes", top: this.topArtists, now: Date.now() }; }

  private sync(): void {
    const on = this.deps.store.get().libraryOwn;
    document.documentElement.toggleAttribute("data-ob-lib-own", on);
    if (!on) { this.unmount(); return; }
    const host = q("leftSidebar");
    if (!host) return;
    if (this.el) { host.append(this.el); return; }
    this.mount(host);
  }

  private unmount(): void {
    if (this.el) { this.saveView(); this.setPeek(false); }
    this.view?.dispose();
    this.view = null;
    this.el?.remove();
    this.el = null;
    this.nodes.clear();
  }

  private mount(host: HTMLElement): void {
    const s = this.view = new Scope("library-view");
    const { platform } = this.deps;
    this.el = h("section", { class: "ob-lib", "aria-label": t("lib.title") }, this.head, this.input, scroller(this.tabs, t("lib.kinds")), this.list);
    this.tabs.parentElement!.className += " is-small ob-lib-chipwrap";
    setAttr(this.input, "placeholder", t("lib.find"));
    setAttr(this.input, "aria-label", t("lib.find"));
    this.input.value = this.text;
    host.append(this.el);
    s.on(this.input, "input", () => { this.text = this.input.value; this.arrange(true); });
    s.on(this.input, "keydown", (e) => {
      if (e.key === "Escape" && this.text) { e.stopPropagation(); this.input.value = this.text = ""; this.arrange(true); }
      else if (e.key === "ArrowDown") { e.preventDefault(); this.focus(0); }
      else if (e.key === "Enter") { const x = this.shown.find(Boolean); if (x) this.open(x); }
    });
    s.on(this.list, "scroll", () => this.schedule(), { passive: true });
    let timer = 0, wasRail = this.deps.rail();
    const later = (fn: () => void, ms: number) => { if (timer) clearTimeout(timer); timer = s.timeout(fn, ms) as unknown as number; };
    s.on(this.el, "pointerenter", (e) => { if ((e as PointerEvent).pointerType !== "touch" && this.lib.hover && this.deps.rail()) later(() => this.setPeek(true), 180); });
    s.on(this.el, "pointerleave", () => { if (this.lib.hover && this.peek && !this.held) later(() => { if (!topLayer()) this.setPeek(false); }, 260); else if (timer) { clearTimeout(timer); timer = 0; } });
    s.on(document, "pointerdown", (e) => { if (this.held && !topLayer() && !(e.target as Element | null)?.closest?.(".ob-lib, [data-item=library]")) this.setPeek(false); });
    s.on(this.el, "keydown", (e) => { if ((e as KeyboardEvent).key === "Escape" && this.held) { e.stopPropagation(); this.setPeek(false); } });
    s.on(window, "resize", () => { const now = this.deps.rail(); if (now !== wasRail) { wasRail = now; this.setPeek(false); this.paintHead(); this.arrange(false); } });
    s.on(window, "pagehide", () => this.saveView());
    s.add(this.deps.client.events.on("downloads", () => { this.paintStates(); if (this.smart === "downloaded" || this.lib.grouped) this.arrange(false); }));
    s.resize(this.list, (e) => { const w = Math.round(e[0].contentRect.width); if (w !== this.width) { this.width = w; this.arrange(false); } else this.schedule(); });
    this.wire(s);
    s.add(platform.events.on("library", () => void this.load()));
    s.add(platform.events.on("route", () => this.paintStates()));
    s.add(platform.events.on("playpause", () => this.paintStates()));
    s.add(platform.events.on("song", () => {
      this.paintStates();
      // Spotify writes "last played" a moment after the change
      if (this.deps.store.get().librarySort === "recent") s.timeout(() => { platform.remote.invalidate("library:panel"); void this.load(); }, 4000);
    }));
    s.add(platform.events.on("online", (up) => { if (up) void this.load(); }));
    this.paintHead();
    void this.load();
    if (this.deps.store.get().historyEnabled) void this.deps.history.getRankings("30d", "artist", "listenedMs", 40).then((l) => { this.topArtists = l.map((x) => fold(x.name)); if (this.smart === "top") this.arrange(false); }, () => undefined);
  }

  private get folder(): string { return this.folders.at(-1)?.uri ?? ""; }

  private async load(): Promise<void> {
    const n = ++this.seq, folder = this.folder, { platform } = this.deps;
    try {
      const items = await platform.remote.get(`library:panel:${folder}`, 5 * 60_000, async () => {
        const L = P()?.LibraryAPI;
        if (typeof L?.getContents !== "function") throw new Error("no library API");
        const r = await L.getContents({ limit: 1e5, offset: 0, ...(folder ? { folderUri: folder } : {}) });
        return (r?.items ?? []).map(toLibItem).filter((x: LibItem | null): x is LibItem => !!x) as LibItem[];
      });
      if (n !== this.seq || !this.el || items === this.items) return;
      const first = !this.items;
      this.items = folder || items.some((i) => i.type === "collection") ? items : [{ uri: LIKED, type: "collection", name: t("page.liked"), by: "", image: "", pinned: true, own: true, canAdd: false, rowId: "", added: 0, played: 0 }, ...items];
      this.paintTabs();
      this.arrange(first);
      if (first) this.list.scrollTop = this.scrolls.get(this.scrollKey) ?? 0;
    } catch (e) {
      if (n !== this.seq || this.items) return; // keep what is there
      console.info("[Obsidian] library not available", e);
      replace(this.body, h("div", { class: "ob-lib-note" }, t("lib.failed"), Button(t("retry"), () => { this.deps.platform.remote.allowRetry("library"); void this.load(); })));
    }
  }

  /* ---- header and tabs ---- */
  private paintHead(): void {
    const { store } = this.deps, rail = this.rail, l = store.get().lib;
    const toggle = IconButton(rail ? "leftOpen" : "leftClose", t(rail ? "lib.expand" : "lib.collapse"), () => this.toggleRail(), { size: 20 });
    const folder = this.folders.at(-1);
    replace(this.head,
      toggle,
      rail ? null : folder ? h("button", { type: "button", class: "ob-lib-name", onClick: () => this.leaveFolder() }, icon("back", { size: 20 }), folder.name) : h("h2", { class: "ob-lib-name" }, t("lib.title")),
      rail ? null : IconButton("sort", t("lib.view"), () => {}, { size: 20, className: "ob-lib-view" }),
      IconButton("add", t("lib.create"), () => {}, { size: 20, className: "ob-lib-add" }));
    this.head.querySelector(".ob-lib-view")?.addEventListener("click", (e) => openPopoverMenu(e.currentTarget as HTMLElement, this.viewItems(), "right"));
    this.head.querySelector(".ob-lib-add")?.addEventListener("click", (e) => openPopoverMenu(e.currentTarget as HTMLElement, [
      { label: t("page.newPlaylist"), iconName: "playlist", onSelect: () => void this.create(false) },
      { label: t("create.collab"), iconName: "friends", onSelect: () => void this.create(false, true) },
      { label: "Blend", iconName: "swap", onSelect: () => openBlend(this.deps.platform) },
      { label: t("lib.newFolder"), iconName: "storage", onSelect: () => void this.create(true) },
    ]));
    this.head.hidden = !rail && !l.header && !folder;
    if (this.el) { if (l.foot && !rail) this.el.append(this.head); else this.el.prepend(this.head); }
    this.input.hidden = rail || !l.search;
    if (this.tabs.parentElement) this.tabs.parentElement.hidden = rail || !l.filters;
  }
  private viewItems(): MenuItem[] {
    const { store } = this.deps, c = store.get();
    return [
      { label: t("sort.by"), header: true, onSelect: () => {} },
      ...LIB_SORTS.map((s): MenuItem => ({ label: t(`lib.sort.${s}`), iconName: c.librarySort === s ? "check" : undefined, active: c.librarySort === s, onSelect: () => store.update({ librarySort: s }) } as MenuItem)),
      { label: t("layout.title"), header: true, onSelect: () => {} },
      ...(["expanded", "compact", "artwork"] as const).map((m): MenuItem => ({ label: t(`lib.mode.${m}`), iconName: c.libraryMode === m ? "check" : undefined, active: c.libraryMode === m, onSelect: () => store.update({ libraryMode: m }) } as MenuItem)),
      menuLine,
      { label: t("lib.smart"), iconName: "tune", children: () => LIB_SMART.filter((x) => x !== "top" || this.topArtists.length > 0).map((x): MenuItem => ({ label: t(`lib.smart.${x || "all"}`), active: this.smart === x, onSelect: () => this.setFilter({ smart: x }) })) },
      { label: t("libc.grouped"), iconName: "grid", active: c.lib.grouped, onSelect: () => store.update({ lib: { ...store.get().lib, grouped: !c.lib.grouped, variant: "custom" } }) },
      ...(this.tab !== "all" || this.text || this.smart ? [{ label: t("lib.saveFilter"), iconName: "add", onSelect: () => askText(t("lib.saveFilter"), "", (name) => store.update({ lib: { ...store.get().lib, saved: [...store.get().lib.saved.filter((x) => x.name !== name), { name, tab: this.tab, text: this.text, smart: this.smart }] } })) } as MenuItem] : []),
      ...c.lib.saved.map((f): MenuItem => ({ label: `${t("lib.dropFilter")}: ${f.name}`, iconName: "delete", onSelect: () => store.update({ lib: { ...store.get().lib, saved: store.get().lib.saved.filter((x) => x.name !== f.name) } }) })),
      menuLine,
      { label: t("page.native"), iconName: "swap", onSelect: () => store.update({ libraryOwn: false }) },
    ];
  }
  private setFilter(f: { tab?: string; text?: string; smart?: string }): void {
    this.keepScroll();
    if (f.tab !== undefined) this.tab = f.tab as LibTab;
    if (f.text !== undefined) this.input.value = this.text = f.text;
    if (f.smart !== undefined) this.smart = f.smart;
    this.paintTabs();
    this.arrange(false);
    this.list.scrollTop = this.scrolls.get(this.scrollKey) ?? 0;
    this.saveView();
  }
  private paintTabs(): void {
    const tabs = tabsFor(this.items ?? []);
    if (this.items && !tabs.includes(this.tab)) this.tab = "all";
    const chip = (label: string, on: boolean, act: () => void, cls = "") => h("button", { type: "button", role: "tab", "aria-selected": String(on), class: `ob-lib-chip${on ? " is-on" : ""}${cls}`, onClick: act }, label);
    replace(this.tabs,
      this.smart ? h("button", { type: "button", class: "ob-lib-chip is-on is-smart", "aria-label": `${t("lib.smart")}: ${t(`lib.smart.${this.smart}`)}. ${t("remove")}`, onClick: () => this.setFilter({ smart: "" }) }, t(`lib.smart.${this.smart}`), icon("close", { size: 16 })) : null,
      ...tabs.map((k) => chip(t(`lib.tab.${k}`), k === this.tab, () => this.setFilter({ tab: k }))),
      ...this.lib.saved.map((f) => chip(f.name, f.tab === this.tab && f.text === this.text && f.smart === this.smart, () => this.setFilter(f), " is-saved")));
  }
  private get scrollKey(): string { return `${this.folder}|${this.tab}|${this.smart}`; }
  private keepScroll(): void { this.scrolls.set(this.scrollKey, this.list.scrollTop); }

  /* ---- list ---- */
  private arrange(top: boolean): void {
    if (!this.el || !this.items) return;
    const c = this.deps.store.get(), l = c.lib, rail = this.rail, mode = rail ? "rail" : c.libraryMode, y0 = this.list.scrollTop;
    const at = this.rows.findIndex((r, i) => r.kind === "item" && this.tops[i].y + this.tops[i].h / 2 > y0), kept = this.rows[at], held = kept?.kind === "item" ? kept.item.uri : ""; // the entry at the top stays at the top
    const f = this.facts();
    let list = arrange(this.items, { tab: rail ? "all" : this.tab, text: rail ? "" : this.text, sort: c.librarySort, hidePodcasts: c.hidePodcasts });
    if (!rail && this.smart) list = smart(list, this.smart, f);
    const grouped = l.grouped && !rail && !this.text && !this.smart && this.tab === "all" && !this.folder;
    this.rows = grouped ? sectioned(list, l.sections, l.collections, f, (id) => t(`lib.sec.${id}`)) : list.map((item) => ({ kind: "item", item }));
    this.shown = this.rows.map((r) => (r.kind === "item" ? r.item : null)) as LibItem[];
    const w = this.width || 260, pad = c.density === "compact" ? 8 : c.density === "spacious" ? 20 : 14, art = l.row ? Math.min(c.libraryArtwork, l.row - 6) : c.libraryArtwork;
    if (mode === "artwork") {
      const cols = Math.max(l.cover > 160 ? 1 : 2, Math.floor((w + 10) / l.cover)), cw = (w - (cols - 1) * 10) / cols;
      this.geo = { row: Math.floor(cw) + Math.round((l.owner || l.type ? 52 : 34) * Math.max(1, l.font / 100)), cols, gap: 10 };
    } else this.geo = { row: mode === "rail" ? 58 : l.row || (mode === "compact" ? 34 : art + pad), cols: 1, gap: 0 };
    let y = 0, col = 0;
    this.tops = this.rows.map((r) => {
      if (r.kind === "head") { if (col) { y += this.geo.row; col = 0; } const p = { y, col: -1, h: HEAD_H }; y += HEAD_H; return p; }
      const p = { y, col, h: this.geo.row };
      if (++col >= this.geo.cols) { col = 0; y += this.geo.row; }
      return p;
    });
    if (col) y += this.geo.row;
    this.el.className = `ob-lib is-${mode}${l.play ? "" : " no-play"}${this.peek ? " is-peek" : ""}`;
    this.el.style.setProperty("--lib-art", `${art}px`);
    this.el.style.setProperty("--lib-font", String(l.font / 100));
    this.el.style.setProperty("--lib-cols", String(this.geo.cols));
    this.nodes.clear();
    replace(this.body, this.rows.length ? null : h("div", { class: "ob-lib-note" }, t(this.text || this.smart ? "lib.noMatch" : "lib.empty")));
    this.body.style.height = `${y}px`;
    const i = held ? this.rows.findIndex((r) => r.kind === "item" && r.item.uri === held) : -1;
    this.list.scrollTop = top || i < 0 ? 0 : this.tops[i].y;
    this.paint();
  }
  private schedule(): void { if (!this.cancel) this.cancel = nextFrame(() => { this.cancel = null; this.paint(); }); }
  private paint(): void {
    if (!this.el) return;
    const y = this.list.scrollTop, view = this.list.clientHeight || 900, lo = y - OVERSCAN, hi = y + view + OVERSCAN;
    // rows are in order of their place, so the first visible one is found by halving
    let a = 0, b = this.tops.length;
    while (a < b) { const m = (a + b) >> 1; if (this.tops[m].y + this.tops[m].h < lo) a = m + 1; else b = m; }
    let to = a;
    while (to < this.tops.length && this.tops[to].y < hi) to++;
    for (const [i, n] of this.nodes) if ((i < a || i >= to) && !n.contains(document.activeElement)) { n.remove(); this.nodes.delete(i); }
    const fresh: HTMLElement[] = [];
    for (let i = a; i < to; i++) if (!this.nodes.has(i)) { const row = this.rows[i], n = row.kind === "head" ? this.heading(row, i) : this.entry(row.item, i); this.nodes.set(i, n); fresh.push(n); }
    if (fresh.length) { this.body.append(...fresh); this.paintStates(); }
  }
  private heading(r: Extract<LibRow, { kind: "head" }>, i: number): HTMLElement {
    const flip = () => { const l = this.lib, id = r.id.startsWith("c:") ? "collections" : r.id; this.deps.store.update({ lib: { ...l, sections: l.sections.map((s) => (s.id === id ? { ...s, collapsed: !s.collapsed } : s)) } }); };
    return h("button", { type: "button", class: `ob-lib-sec${r.closed ? " is-closed" : ""}`, "aria-expanded": String(!r.closed), style: `top:${this.tops[i].y}px;height:${HEAD_H}px`, onClick: flip }, icon("chevronRight", { size: 16 }), h("span", null, r.name), h("small", null, String(r.count)));
  }
  private entry(x: LibItem, i: number): HTMLElement {
    const { row, cols } = this.geo, { y, col } = this.tops[i], l = this.lib;
    const kind = l.type || !x.by ? t(`lib.type.${x.type === "collection" ? "playlist" : x.type}`) : "", by = l.owner && x.type !== "artist" ? x.by : "";
    const sub = [l.type || l.owner ? kind : "", by].filter(Boolean).join(" · ");
    return h("div", {
      class: `ob-lib-item is-${x.type}`, role: "listitem", tabindex: this.rows.findIndex((r) => r.kind === "item") === i ? "0" : "-1", "data-i": i, "aria-label": sub ? `${x.name}, ${sub}` : x.name, title: this.rail ? x.name : null, draggable: "true",
      style: `top:${y}px;height:${row - this.geo.gap}px;${cols > 1 ? `left:calc((100% + 10px) / ${cols} * ${col});width:calc((100% - ${(cols - 1) * 10}px) / ${cols})` : "left:0;right:0"}`,
    },
      h("span", { class: "ob-lib-art" }, x.image ? h("img", { src: x.image, alt: "", loading: "lazy", decoding: "async", draggable: "false" }) : icon(FALLBACK[x.type] ?? "library", { size: 20, fill: x.type === "collection" })),
      h("span", { class: "ob-lib-txt" }, h("strong", { title: x.name }, x.name), h("small", null, l.pins && x.pinned && x.type !== "collection" ? icon("pin", { size: 16, fill: true }) : null, l.downloaded ? h("i", { class: "ob-lib-off", hidden: true }) : null, sub)),
      x.type === "folder" ? icon("chevronRight", { size: 20 }) : h("button", { type: "button", class: "ob-lib-play", tabindex: "-1", "aria-label": `${t("home.action.play")}: ${x.name}` }, icon("play", { size: 20, fill: true })));
  }
  private path(x: LibItem): string | null { return x.type === "your-episodes" ? "/collection/your-episodes" : this.deps.platform.uriToPath(x.uri); }
  private paintStates(): void {
    const { platform, client } = this.deps, route = platform.route().replace(/^\/intl-[^/]+/, ""), s = platform.snapshot();
    for (const [i, n] of this.nodes) {
      const x = this.shown[i];
      if (!x) continue;
      const here = this.path(x) === route, on = s.contextUri === x.uri || (x.type === "collection" && /:collection(:tracks)?$/.test(s.contextUri));
      n.classList.toggle("is-here", here);
      setAttr(n, "aria-current", here ? "page" : null);
      n.classList.toggle("is-playing", on);
      n.classList.toggle("is-paused", on && s.isPaused);
      const mark = n.querySelector<HTMLElement>(".ob-lib-off");
      if (mark) {
        const raw = client.canDownload(x.uri) ? client.offline(x.uri) : "no";
        const state = raw === "no" && client.hasFailed(x.uri) ? "failed" : raw;
        if (mark.dataset.state !== state) {
          mark.dataset.state = state;
          mark.hidden = state === "no";
          replace(mark, state === "no" ? null : icon(state === "yes" ? "offlineDone" : state === "failed" ? "error" : state === "waiting" ? "clock" : "download", { size: 16, fill: state === "yes" }));
          mark.title = state === "no" ? "" : t(`dl.${state}`);
        }
      }
    }
  }
  private focus(i: number): void {
    const dir = i >= Number((document.activeElement as HTMLElement | null)?.dataset?.i ?? -1) ? 1 : -1;
    let n = Math.max(0, Math.min(this.rows.length - 1, i));
    while (this.rows[n]?.kind === "head") n += n + dir < 0 || n + dir >= this.rows.length ? -dir : dir;
    const p = this.tops[n];
    if (!p) return;
    if (p.y < this.list.scrollTop) this.list.scrollTop = p.y;
    else if (p.y + p.h > this.list.scrollTop + this.list.clientHeight) this.list.scrollTop = p.y + p.h - this.list.clientHeight;
    this.paint();
    this.body.querySelectorAll('[tabindex="0"]').forEach((x) => x.setAttribute("tabindex", "-1"));
    const el = this.nodes.get(n);
    el?.setAttribute("tabindex", "0");
    el?.focus({ preventScroll: true });
  }

  /* ---- actions ---- */
  private open(x: LibItem): void {
    if (x.type === "folder") { this.keepScroll(); this.folders.push({ uri: x.uri, name: x.name }); this.switchFolder(); return; }
    const p = this.path(x);
    if (p) this.deps.platform.navigate(p);
  }
  private leaveFolder(): void { this.folders.pop(); this.switchFolder(); }
  private switchFolder(): void {
    this.input.value = this.text = "";
    this.items = null;
    this.paintHead();
    void this.load().then(() => { this.list.scrollTop = this.scrolls.get(this.scrollKey) ?? 0; });
  }
  private async create(folder: boolean, shared = false): Promise<void> {
    await change(this.deps, async () => {
      const R = P().RootlistAPI;
      const uri = folder ? (await R.createFolder(t("lib.newFolder"), { before: "start" }))?.uri : await R.createPlaylist(t("page.newPlaylist"), { before: "start" });
      if (!uri) throw new Error("not created");
      if (!folder) this.deps.platform.navigate(`/playlist/${uri.split(":")[2]}`);
      // a collaborative playlist is a playlist plus Spotify's own invitation
      if (shared) openPeople(this.deps.platform, uri);
    }, folder ? t("lib.folderCreated") : "");
  }
  private menu(x: LibItem, e: MouseEvent): void {
    const d = this.deps, collection = x.type === "collection" || x.type === "your-episodes";
    const items: MenuItem[] = x.type === "folder" ? [{ label: t("menu.open"), iconName: "openNew", onSelect: () => this.open(x) }, renameFolderItem(d.platform, { uri: x.uri, uid: x.rowId, name: x.name }, () => { d.platform.remote.invalidate("library"); void this.load(); })] : entityMenuItems(d, x.uri, undefined, { name: x.name, subtitle: x.by, image: x.image });
    if (!collection && x.type !== "folder") items.push({ label: t("lib.collections"), iconName: "grid", children: () => this.collections(x) }, { label: t(x.pinned ? "lib.unpin" : "lib.pin"), iconName: "pin", onSelect: () => void change(d, () => P().LibraryAPI[x.pinned ? "unpin" : "pin"](x.uri), "").then(() => { d.platform.remote.invalidate("library:panel"); void this.load(); }) });
    if (!collection) items.push({ label: t(x.own ? (x.type === "folder" ? "lib.deleteFolder" : "page.delete") : "page.unsave"), iconName: "delete", onSelect: () => void this.remove(x) });
    openContextMenu(e, items);
  }
  /** Obsidian's own groups of entries; Spotify's library is not changed. */
  private collections(x: LibItem): MenuItem[] {
    const { store } = this.deps, all = this.lib.collections, save = (collections: LibCfg["collections"]) => store.update({ lib: { ...store.get().lib, collections, grouped: true, variant: "custom" } });
    return [
      ...all.map((c): MenuItem => { const has = c.uris.includes(x.uri); return { label: c.name, active: has, onSelect: () => save(all.map((k) => (k.id === c.id ? { ...k, uris: has ? k.uris.filter((u) => u !== x.uri) : [...k.uris, x.uri] } : k)).filter((k) => k.uris.length)) }; }),
      { label: t("lib.newCollection"), iconName: "add", onSelect: () => askText(t("lib.newCollection"), "", (name) => save([...all, { id: `c${Date.now().toString(36)}`, name, uris: [x.uri] }])) },
    ];
  }
  private async remove(x: LibItem): Promise<void> {
    if (!(await confirmDialog(t(x.own ? "page.delete" : "page.unsave"), t("lib.removeAsk", { name: x.name }), true))) return;
    const root = x.type === "playlist" || x.type === "folder";
    await change(this.deps, () => (root ? P().RootlistAPI.remove([{ uri: x.uri, ...(x.rowId ? { uid: x.rowId } : {}) }]) : P().LibraryAPI.remove({ uris: [x.uri] })), t("page.unsaved"));
  }

  private wire(s: Scope): void {
    const at = (e: Event): LibItem | null => { const n = (e.target as Element | null)?.closest?.<HTMLElement>("[data-i]"); return n ? this.shown[Number(n.dataset.i)] ?? null : null; };
    const { platform } = this.deps;
    const play = (x: LibItem) => { const c = platform.snapshot().contextUri; if (c === x.uri || (x.type === "collection" && /:collection(:tracks)?$/.test(c))) platform.togglePlay(); else platform.play(x.uri); };
    s.on(this.body, "click", (e) => { const x = at(e); if (!x) return; if ((e.target as Element).closest(".ob-lib-play")) play(x); else this.open(x); });
    s.on(this.body, "contextmenu", (e) => { const x = at(e); if (!x) return; e.preventDefault(); e.stopPropagation(); this.menu(x, e); });
    s.on(this.body, "keydown", (e) => {
      const n = (e.target as Element).closest<HTMLElement>("[data-i]");
      if (!n || (e.target as Element).closest("button")) return;
      const i = Number(n.dataset.i), c = this.geo.cols;
      const step = { ArrowDown: c, ArrowUp: -c, ArrowRight: c > 1 ? 1 : 0, ArrowLeft: c > 1 ? -1 : 0, Home: -1e9, End: 1e9, PageDown: 8 * c, PageUp: -8 * c }[e.key];
      if (e.key === "ArrowUp" && this.tops[i].y <= HEAD_H && !this.input.hidden) this.input.focus();
      else if (step) this.focus(i + step);
      else if (e.key === "Enter") this.open(this.shown[i]);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    // tracks dragged from any list can be dropped on an own playlist or on Liked Songs
    const target = (e: DragEvent): { x: LibItem; el: HTMLElement } | null => { const x = at(e); return x && (x.canAdd || (x.own && x.type === "playlist") || x.type === "collection") && e.dataTransfer?.types.includes("text/x-spotify-tracks") ? { x, el: (e.target as Element).closest<HTMLElement>("[data-i]")! } : null; };
    const mark = (el: HTMLElement | null) => { this.body.querySelectorAll(".is-drop").forEach((n) => { if (n !== el) n.classList.remove("is-drop"); }); el?.classList.add("is-drop"); };
    s.on(this.body, "dragstart", (e) => { const x = at(e); if (x) e.dataTransfer?.setData("text/plain", x.uri.replace(/^spotify:(\w+):/, "https://open.spotify.com/$1/")); });
    s.on(this.body, "dragover", (e) => { const x = target(e); mark(x?.el ?? null); if (x) { e.preventDefault(); e.stopPropagation(); } });
    s.on(this.body, "dragleave", () => mark(null));
    s.on(this.body, "drop", (e) => {
      const x = target(e)?.x;
      mark(null);
      if (!x) return;
      e.preventDefault(); e.stopPropagation();
      const uris = (e.dataTransfer!.getData("text/x-spotify-tracks") || "").split(",").filter((u) => /^spotify:(track|episode):/.test(u));
      if (uris.length) void change(this.deps, () => (x.type === "collection" ? P().LibraryAPI.add({ uris }) : P().PlaylistAPI.add(x.uri, uris, { after: "end" })), t("page.addedTo", { n: uris.length, name: x.name }));
    });
  }

  dispose(): void { this.unmount(); this.scope.dispose(); this.cancel?.(); document.documentElement.removeAttribute("data-ob-lib-own"); document.documentElement.removeAttribute("data-ob-lib-peek"); }
}
