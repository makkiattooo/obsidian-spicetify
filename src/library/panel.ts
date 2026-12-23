/**
 * Obsidian's library panel. Spotify's own list re-renders its whole React tree when it is collapsed, filtered or sorted; this one
 * reads the library once through the client's API and draws only the entries on screen, so those actions cost a few milliseconds.
 */
import { h, nextFrame, replace, setAttr } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import { Button, IconButton, confirmDialog, openContextMenu, openPopoverMenu, type MenuItem } from "../components/ui.ts";
import { entityMenuItems } from "../components/entityMenu.ts";
import { q } from "../platform/selectors.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import { change, editDetails } from "../pages/actions.ts";
import { LIKED } from "../pages/source.ts";
import { LIB_SORTS, arrange, tabsFor, toLibItem, type LibItem, type LibTab } from "./model.ts";

const P = (): any => (globalThis as any).Spicetify?.Platform;
const FALLBACK: Record<string, IconName> = { artist: "artist", album: "album", playlist: "playlist", folder: "storage", collection: "favorite", show: "audio", "your-episodes": "audio", audiobook: "audio" };
const OVERSCAN = 300;

export class LibraryPanel {
  private el: HTMLElement | null = null;
  private view: Scope | null = null;
  private items: LibItem[] | null = null;
  private shown: LibItem[] = [];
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
  private deps: { platform: SpotifyPlatform; store: ConfigStore };

  // Last field: if building the elements above fails, no scope is left open.
  private scope = new Scope("library");

  constructor(deps: { platform: SpotifyPlatform; store: ConfigStore }) { this.deps = deps; }

  init(): void {
    this.sync();
    this.scope.add(this.deps.store.events.on("change", ({ keys }) => {
      if (keys.includes("libraryOwn")) this.sync();
      else if (keys.includes("language")) { this.unmount(); this.sync(); }
      else if (keys.some((k) => ["libraryRail", "libraryMode", "libraryArtwork", "librarySort", "hidePodcasts", "density"].includes(k))) { this.paintHead(); this.arrange(keys.some((k) => k === "librarySort" || k === "hidePodcasts")); }
    }));
    // the shell can be rebuilt by Spotify; the panel only has to be put back
    this.scope.interval(() => { if (this.deps.store.get().libraryOwn && !this.el?.isConnected) this.sync(); }, 2000);
  }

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
    this.view?.dispose();
    this.view = null;
    this.el?.remove();
    this.el = null;
    this.nodes.clear();
  }

  private mount(host: HTMLElement): void {
    const s = this.view = new Scope("library-view");
    const { platform } = this.deps;
    this.el = h("section", { class: "ob-lib", "aria-label": t("lib.title") }, this.head, this.input, this.tabs, this.list);
    setAttr(this.input, "placeholder", t("lib.find"));
    setAttr(this.input, "aria-label", t("lib.find"));
    this.input.value = this.text;
    host.append(this.el);
    s.on(this.input, "input", () => { this.text = this.input.value; this.arrange(true); });
    s.on(this.input, "keydown", (e) => {
      if (e.key === "Escape" && this.text) { e.stopPropagation(); this.input.value = this.text = ""; this.arrange(true); }
      else if (e.key === "ArrowDown") { e.preventDefault(); this.focus(0); }
      else if (e.key === "Enter" && this.shown[0]) this.open(this.shown[0]);
    });
    s.on(this.list, "scroll", () => this.schedule(), { passive: true });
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
    } catch (e) {
      if (n !== this.seq || this.items) return; // keep what is there
      console.info("[Obsidian] library not available", e);
      replace(this.body, h("div", { class: "ob-lib-note" }, t("lib.failed"), Button(t("retry"), () => { this.deps.platform.remote.allowRetry("library"); void this.load(); })));
    }
  }

  /* ---- header and tabs ---- */
  private paintHead(): void {
    const { store } = this.deps, c = store.get(), rail = c.libraryRail;
    const toggle = IconButton(rail ? "leftOpen" : "leftClose", t(rail ? "lib.expand" : "lib.collapse"), () => store.update({ libraryRail: !store.get().libraryRail }), { size: 20 });
    const folder = this.folders.at(-1);
    replace(this.head,
      toggle,
      rail ? null : folder ? h("button", { type: "button", class: "ob-lib-name", onClick: () => this.leaveFolder() }, icon("back", { size: 20 }), folder.name) : h("h2", { class: "ob-lib-name" }, t("lib.title")),
      rail ? null : IconButton("sort", t("lib.view"), () => {}, { size: 20, className: "ob-lib-view" }),
      IconButton("add", t("lib.create"), () => {}, { size: 20, className: "ob-lib-add" }));
    this.head.querySelector(".ob-lib-view")?.addEventListener("click", (e) => openPopoverMenu(e.currentTarget as HTMLElement, this.viewItems(), "right"));
    this.head.querySelector(".ob-lib-add")?.addEventListener("click", (e) => openPopoverMenu(e.currentTarget as HTMLElement, [
      { label: t("page.newPlaylist"), iconName: "playlist", onSelect: () => void this.create(false) },
      { label: t("lib.newFolder"), iconName: "storage", onSelect: () => void this.create(true) },
    ]));
    this.input.hidden = this.tabs.hidden = rail;
  }
  private viewItems(): MenuItem[] {
    const { store } = this.deps, c = store.get();
    return [
      { label: t("sort.by"), header: true, onSelect: () => {} },
      ...LIB_SORTS.map((s): MenuItem => ({ label: t(`lib.sort.${s}`), iconName: c.librarySort === s ? "check" : undefined, active: c.librarySort === s, onSelect: () => store.update({ librarySort: s }) } as MenuItem)),
      { label: t("layout.title"), header: true, onSelect: () => {} },
      ...(["expanded", "compact", "artwork"] as const).map((m): MenuItem => ({ label: t(`lib.mode.${m}`), iconName: c.libraryMode === m ? "check" : undefined, active: c.libraryMode === m, onSelect: () => store.update({ libraryMode: m }) } as MenuItem)),
      { label: t("page.native"), iconName: "swap", onSelect: () => store.update({ libraryOwn: false }) },
    ];
  }
  private paintTabs(): void {
    const tabs = tabsFor(this.items ?? []);
    if (!tabs.includes(this.tab)) this.tab = "all";
    replace(this.tabs, ...tabs.map((k) => h("button", { type: "button", role: "tab", "aria-selected": String(k === this.tab), class: `ob-lib-chip${k === this.tab ? " is-on" : ""}`, onClick: () => { this.keepScroll(); this.tab = k; this.paintTabs(); this.arrange(false); this.list.scrollTop = this.scrolls.get(this.scrollKey) ?? 0; } }, t(`lib.tab.${k}`))));
  }
  private get scrollKey(): string { return `${this.folder}|${this.tab}`; }
  private keepScroll(): void { this.scrolls.set(this.scrollKey, this.list.scrollTop); }

  /* ---- list ---- */
  private arrange(top: boolean): void {
    if (!this.el || !this.items) return;
    const c = this.deps.store.get(), rail = c.libraryRail, mode = rail ? "rail" : c.libraryMode;
    const held = this.shown[Math.round(this.list.scrollTop / this.geo.row) * this.geo.cols]?.uri; // the entry at the top stays at the top
    this.shown = arrange(this.items, { tab: rail ? "all" : this.tab, text: rail ? "" : this.text, sort: c.librarySort, hidePodcasts: c.hidePodcasts });
    const w = this.width || 260, art = c.libraryArtwork, pad = c.density === "compact" ? 8 : c.density === "spacious" ? 20 : 14;
    if (mode === "artwork") {
      const cols = Math.max(2, Math.floor((w + 10) / 118)), cw = (w - (cols - 1) * 10) / cols;
      this.geo = { row: Math.floor(cw) + 52, cols, gap: 10 };
    } else this.geo = { row: mode === "rail" ? 58 : mode === "compact" ? 34 : art + pad, cols: 1, gap: 0 };
    this.el.className = `ob-lib is-${mode}`;
    this.el.style.setProperty("--lib-art", `${art}px`);
    this.el.style.setProperty("--lib-cols", String(this.geo.cols));
    this.nodes.clear();
    replace(this.body, this.shown.length ? null : h("div", { class: "ob-lib-note" }, t(this.text ? "lib.noMatch" : "lib.empty")));
    this.body.style.height = `${Math.ceil(this.shown.length / this.geo.cols) * this.geo.row}px`;
    this.list.scrollTop = top ? 0 : Math.floor(Math.max(0, this.shown.findIndex((x) => x.uri === held)) / this.geo.cols) * this.geo.row;
    this.paint();
  }
  private schedule(): void { if (!this.cancel) this.cancel = nextFrame(() => { this.cancel = null; this.paint(); }); }
  private paint(): void {
    if (!this.el) return;
    const { row, cols } = this.geo, y = this.list.scrollTop, view = this.list.clientHeight || 900;
    const from = Math.max(0, Math.floor((y - OVERSCAN) / row)) * cols, to = Math.min(this.shown.length, Math.ceil((y + view + OVERSCAN) / row) * cols);
    for (const [i, n] of this.nodes) if ((i < from || i >= to) && !n.contains(document.activeElement)) { n.remove(); this.nodes.delete(i); }
    const fresh: HTMLElement[] = [];
    for (let i = from; i < to; i++) if (!this.nodes.has(i)) { const n = this.entry(this.shown[i], i); this.nodes.set(i, n); fresh.push(n); }
    if (fresh.length) { this.body.append(...fresh); this.paintStates(); }
  }
  private entry(x: LibItem, i: number): HTMLElement {
    const { row, cols } = this.geo, col = i % cols;
    const kind = x.type === "collection" ? t("lib.type.playlist") : t(`lib.type.${x.type}`);
    const sub = x.type === "artist" || !x.by ? kind : `${kind} · ${x.by}`;
    return h("div", {
      class: `ob-lib-item is-${x.type}`, role: "listitem", tabindex: i === 0 ? "0" : "-1", "data-i": i, "aria-label": `${x.name}, ${sub}`, title: this.deps.store.get().libraryRail ? x.name : null, draggable: "true",
      style: `top:${Math.floor(i / cols) * row}px;height:${row - this.geo.gap}px;${cols > 1 ? `left:calc((100% + 10px) / ${cols} * ${col});width:calc((100% - ${(cols - 1) * 10}px) / ${cols})` : "left:0;right:0"}`,
    },
      h("span", { class: "ob-lib-art" }, x.image ? h("img", { src: x.image, alt: "", loading: "lazy", decoding: "async", draggable: "false" }) : icon(FALLBACK[x.type] ?? "library", { size: 20, fill: x.type === "collection" })),
      h("span", { class: "ob-lib-txt" }, h("strong", { title: x.name }, x.name), h("small", null, x.pinned && x.type !== "collection" ? icon("pin", { size: 16, fill: true }) : null, sub)),
      x.type === "folder" ? icon("chevronRight", { size: 20 }) : h("button", { type: "button", class: "ob-lib-play", tabindex: "-1", "aria-label": `${t("home.action.play")}: ${x.name}` }, icon("play", { size: 20, fill: true })));
  }
  private path(x: LibItem): string | null { return x.type === "your-episodes" ? "/collection/your-episodes" : this.deps.platform.uriToPath(x.uri); }
  private paintStates(): void {
    const { platform } = this.deps, route = platform.route().replace(/^\/intl-[^/]+/, ""), s = platform.snapshot();
    for (const [i, n] of this.nodes) {
      const x = this.shown[i];
      if (!x) continue;
      const here = this.path(x) === route, on = s.contextUri === x.uri || (x.type === "collection" && /:collection(:tracks)?$/.test(s.contextUri));
      n.classList.toggle("is-here", here);
      setAttr(n, "aria-current", here ? "page" : null);
      n.classList.toggle("is-playing", on);
      n.classList.toggle("is-paused", on && s.isPaused);
    }
  }
  private focus(i: number): void {
    const n = Math.max(0, Math.min(this.shown.length - 1, i)), y = Math.floor(n / this.geo.cols) * this.geo.row;
    if (y < this.list.scrollTop) this.list.scrollTop = y;
    else if (y + this.geo.row > this.list.scrollTop + this.list.clientHeight) this.list.scrollTop = y + this.geo.row - this.list.clientHeight;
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
  private async create(folder: boolean): Promise<void> {
    await change(this.deps, async () => {
      const R = P().RootlistAPI;
      const uri = folder ? (await R.createFolder(t("lib.newFolder"), { before: "start" }))?.uri : await R.createPlaylist(t("page.newPlaylist"), { before: "start" });
      if (!uri) throw new Error("not created");
      if (!folder) this.deps.platform.navigate(`/playlist/${uri.split(":")[2]}`);
    }, folder ? t("lib.folderCreated") : "");
  }
  private menu(x: LibItem, e: MouseEvent): void {
    const d = this.deps, collection = x.type === "collection" || x.type === "your-episodes";
    const items: MenuItem[] = x.type === "folder" ? [{ label: t("menu.open"), iconName: "openNew", onSelect: () => this.open(x) }] : entityMenuItems(d, x.uri, undefined, { name: x.name, subtitle: x.by, image: x.image });
    if (!collection && x.type !== "folder") items.push({ label: t(x.pinned ? "lib.unpin" : "lib.pin"), iconName: "pin", onSelect: () => void change(d, () => P().LibraryAPI[x.pinned ? "unpin" : "pin"](x.uri), "").then(() => { d.platform.remote.invalidate("library:panel"); void this.load(); }) });
    if (x.type === "playlist" && x.own) items.push({ label: t("page.edit"), iconName: "edit", onSelect: () => void P().PlaylistAPI.getMetadata(x.uri).then((m: any) => editDetails(d, x.uri, { name: x.name, description: String(m?.description ?? "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'") }, () => {})) });
    if (!collection) items.push({ label: t(x.own ? (x.type === "folder" ? "lib.deleteFolder" : "page.delete") : "page.unsave"), iconName: "delete", onSelect: () => void this.remove(x) });
    openContextMenu(e, items);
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
      if (e.key === "ArrowUp" && i < c && !this.input.hidden) this.input.focus();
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

  dispose(): void { this.unmount(); this.scope.dispose(); this.cancel?.(); document.documentElement.removeAttribute("data-ob-lib-own"); }
}
