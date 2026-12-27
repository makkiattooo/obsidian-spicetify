/**
 * Obsidian's own track list. Spotify's virtualiser fixes the row height of its list, so another way of showing the same tracks
 * needs another list: this one renders only what is on screen and works for rows, cards and disc headings alike.
 */
import { h, nextFrame, replace, setAttr } from "../core/dom.ts";
import { formatClock } from "../core/format.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon, setIcon } from "../icons/index.ts";
import { locale, t, tp } from "../i18n/index.ts";
import type { ListLayout, TrackColumn } from "../state/config.ts";
import type { Offline } from "../platform/client.ts";
import type { Membership } from "../playlists/membership.ts";
import type { Row, Sort, SortKey, Stats } from "./model.ts";

const COL_WIDTHS_KEY = "obsidian:column-widths";
type ResizableCol = "title" | "artist" | "album" | "added" | "addedBy" | "year" | "playcount" | "plays" | "lastPlayed" | "duration";
const COL_LIMITS: Record<ResizableCol, [number, number]> = {
  title: [140, 720], artist: [100, 480], album: [100, 480], added: [84, 220], addedBy: [80, 260],
  year: [48, 110], playcount: [84, 220], plays: [64, 240], lastPlayed: [84, 220], duration: [48, 120],
};

function loadColWidths(): Partial<Record<ResizableCol, number>> {
  try {
    const raw = JSON.parse(localStorage.getItem(COL_WIDTHS_KEY) ?? "{}");
    if (!raw || typeof raw !== "object") return {};
    const out: Partial<Record<ResizableCol, number>> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k in COL_LIMITS && typeof v === "number" && Number.isFinite(v)) {
        const [min, max] = COL_LIMITS[k as ResizableCol];
        out[k as ResizableCol] = Math.max(min, Math.min(max, Math.round(v)));
      }
    }
    return out;
  } catch { return {}; }
}
function saveColWidths(w: Partial<Record<ResizableCol, number>>): void {
  try {
    if (Object.keys(w).length) localStorage.setItem(COL_WIDTHS_KEY, JSON.stringify(w));
    else localStorage.removeItem(COL_WIDTHS_KEY);
  } catch { /* full */ }
}

export interface ListOptions {
  layout: ListLayout;
  columns: Record<TrackColumn, boolean>;
  density: "dense" | "normal" | "roomy";
  /** Album pages: disc headings, track numbers from the album. */
  album: boolean;
  /** The order of the page may be changed by dragging. */
  reorder: boolean;
  /** Order of the columns; the title stands before the first one that is not the number or the cover. */
  order?: readonly TrackColumn[];
}
export interface ListHost {
  /** Shared playlist membership: with it, the "lists" column shows the add/saved button. */
  membership?: Membership;
  onLists?: (rows: Row[], anchor: HTMLElement) => void;
  /** A header was dropped on another one. */
  onReorderColumns?: (from: TrackColumn, to: TrackColumn) => void;
  stats: () => Stats;
  liked: (uri: string) => boolean | null;
  offline?: (uri: string) => Offline;
  playing: () => { uri: string; uid?: string; paused: boolean } | null;
  sort: () => Sort;
  onSort: (key: SortKey) => void;
  onPlay: (row: Row, at: number) => void;
  onLike: (row: Row) => void;
  onMenu: (rows: Row[], e: MouseEvent) => void;
  onLink: (uri: string) => void;
  onMove: (rows: Row[], before: Row | null) => void;
  onRemove: (rows: Row[]) => void;
  onVisible: (rows: Row[]) => void;
  onSelection: (rows: Row[]) => void;
}

const HEIGHT: Record<ListLayout, number> = { classic: 56, compact: 36, detailed: 84, gallery: 0, analytics: 56 };
const OVERSCAN = 400;
type Entry = { top: number; height: number; from: number; to: number; heading?: string };

export class TrackList {
  readonly el: HTMLElement;
  private head = h("div", { class: "ob-tl-head", role: "row" });
  private body = h("div", { class: "ob-tl-body", role: "rowgroup" });
  private scope = new Scope("track-list");
  private rows: Row[] = [];
  private entries: Entry[] = [];
  private nodes = new Map<number, HTMLElement>();
  private selected = new Set<Row>();
  private anchor = -1;
  private focused = 0;
  private width = 0;
  private cols = 1;
  private opts: ListOptions;
  private host: ListHost;
  private scroller: HTMLElement;
  private maxPlays = 1;
  private cancelFrame: (() => void) | null = null;
  private dragging: Row[] | null = null;
  private bodyTop = 0;
  private colWidths: Partial<Record<ResizableCol, number>> = loadColWidths();

  constructor(scroller: HTMLElement, opts: ListOptions, host: ListHost) {
    this.scroller = scroller;
    this.opts = opts;
    this.host = host;
    this.el = h("div", { class: "ob-tl", role: "grid", "aria-multiselectable": "true", "aria-label": t("page.tracks") }, this.head, this.body);
    this.scope.on(scroller, "scroll", () => this.schedule(), { passive: true });
    this.scope.resize(this.el, (e) => { const w = Math.round(e[0].contentRect.width); if (w && w !== this.width) { this.width = w; this.layout(); } });
    this.wire();
  }

  setRows(rows: Row[]): void {
    this.rows = rows;
    const alive = new Set(rows);
    for (const r of this.selected) if (!alive.has(r)) this.selected.delete(r);
    this.focused = Math.min(this.focused, Math.max(0, rows.length - 1));
    this.layout();
    this.host.onSelection(this.selection());
  }
  setOptions(o: ListOptions): void { this.opts = o; this.layout(); }
  hasCustomWidths(): boolean { return Object.keys(this.colWidths).length > 0; }
  resetColumnWidths(): void {
    this.colWidths = {};
    saveColWidths(this.colWidths);
    this.el.style.setProperty("--tl-cols", this.template());
  }
  selection(): Row[] { return this.rows.filter((r) => this.selected.has(r)); }
  clearSelection(): void { this.selected.clear(); this.paintStates(); this.host.onSelection([]); }
  get visible(): readonly Row[] { return this.rows; }

  /** Height of everything is known from the options alone, so nothing here measures rows. */
  private layout(): void {
    const { layout, density, album } = this.opts;
    const w = this.width || this.el.clientWidth || 900;
    const k = density === "dense" ? 0.86 : density === "roomy" ? 1.16 : 1;
    this.entries = [];
    let top = 0;
    const discs = album && new Set(this.rows.map((r) => r.disc)).size > 1 && this.host.sort().key === "custom" && layout !== "gallery";
    if (layout === "gallery") {
      const min = density === "dense" ? 132 : density === "roomy" ? 208 : 164;
      this.cols = Math.max(2, Math.floor((w + 16) / (min + 16)));
      const height = Math.floor((w - (this.cols - 1) * 16) / this.cols) + 66;
      for (let i = 0; i < this.rows.length; i += this.cols) { this.entries.push({ top, height, from: i, to: Math.min(this.rows.length, i + this.cols) }); top += height + 12; }
    } else {
      this.cols = 1;
      const height = Math.round(HEIGHT[layout] * k / 2) * 2;
      this.rows.forEach((r, i) => {
        if (discs && (i === 0 || this.rows[i - 1].disc !== r.disc)) { this.entries.push({ top, height: 48, from: i, to: i, heading: t("page.disc", { n: r.disc }) }); top += 48; }
        this.entries.push({ top, height, from: i, to: i + 1 });
        top += height;
      });
    }
    this.maxPlays = 1;
    if (layout === "analytics") for (const r of this.rows) this.maxPlays = Math.max(this.maxPlays, this.host.stats().get(r.uri)?.plays ?? 0);
    this.el.className = `ob-tl is-${layout} is-${density}`;
    this.el.style.setProperty("--tl-cols", this.template());
    this.el.style.setProperty("--tl-n", String(this.cols));
    this.body.style.height = `${top}px`;
    setAttr(this.el, "aria-rowcount", String(this.rows.length));
    this.paintHead();
    this.nodes.clear();
    replace(this.body);
    this.bodyTop = -1;
    this.paint();
  }

  /** Columns that still fit: the least important ones give way first, so names never collapse on a narrow page. */
  private shown(): TrackColumn[] {
    const c = this.opts.columns, w = this.width || 900, compact = this.opts.layout === "compact";
    const order: readonly TrackColumn[] = this.opts.order ?? ["index", "cover", "artist", "album", "added", "addedBy", "year", "playcount", "plays", "lastPlayed", "offline", "lists", "like", "duration"];
    // the number and the cover lead the row, wherever they stand in the stored order
    const lead = (k: TrackColumn) => (k === "index" ? 0 : k === "cover" ? 1 : 2);
    const need: Partial<Record<TrackColumn, number>> = { addedBy: 1100, lastPlayed: 1000, year: 900, added: 780, artist: 720, album: 620, playcount: 520, plays: 480 };
    return [...order].sort((a, b) => lead(a) - lead(b)).filter((k) => c[k] && w >= (need[k] ?? 0) && !(k === "lists" && !this.host.membership) && !(k === "offline" && !this.host.offline) && !(this.opts.layout === "detailed" && ["artist", "album", "added", "year"].includes(k)));
  }
  /** Without a second stretching column the title would push everything to the far edge; then a spacer takes the rest instead. */
  private spacerAt(shown: TrackColumn[]): number {
    const stretches = shown.some((k) => k === "artist" || k === "album" || k === "addedBy" || (k === "plays" && this.opts.layout === "analytics"));
    if (stretches || this.opts.layout === "compact") return -1;
    let i = shown.length;
    while (i > 0 && ["like", "lists", "duration"].includes(shown[i - 1])) i--;
    return i;
  }
  private template(): string {
    const cw = this.colWidths;
    const wOf = (k: ResizableCol, def: string) => (cw[k] ? `${cw[k]}px` : def);
    const size: Record<TrackColumn, string> = {
      index: "44px", cover: this.opts.layout === "detailed" ? "76px" : this.opts.layout === "compact" ? "36px" : "56px",
      artist: wOf("artist", "minmax(0, 2.4fr)"), album: wOf("album", "minmax(0, 2.6fr)"), added: wOf("added", "116px"), addedBy: wOf("addedBy", "minmax(0, 1.2fr)"),
      year: wOf("year", "56px"), playcount: wOf("playcount", "124px"), plays: wOf("plays", this.opts.layout === "analytics" ? "minmax(120px, 2fr)" : "84px"),
      lastPlayed: wOf("lastPlayed", "124px"), offline: "44px", lists: "40px", like: "40px", duration: wOf("duration", "60px"),
    };
    const shown = this.shown(), spacer = this.spacerAt(shown);
    const titleTrack = spacer >= 0 ? `minmax(0, ${cw.title ?? 560}px)` : cw.title ? `minmax(${cw.title}px, 1fr)` : "minmax(0, 4fr)";
    const out: string[] = [];
    let named = false;
    shown.forEach((k, i) => {
      if (!named && k !== "index" && k !== "cover") { out.push(titleTrack); named = true; if (i === spacer) out.push("minmax(0, 1fr)"); }
      else if (i === spacer) out.push("minmax(0, 1fr)");
      out.push(size[k]);
    });
    if (!named) out.push(titleTrack);
    if (spacer === shown.length) out.push("minmax(0, 1fr)");
    return `${out.join(" ")} 36px`;
  }

  private resizer(col: ResizableCol, cellEl: HTMLElement): HTMLElement {
    const handle = h("span", { class: "ob-tl-resizer", role: "separator", "aria-orientation": "vertical", "aria-label": t("col.resize"), title: t("col.resizeHint") });
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startW = Math.round(cellEl.getBoundingClientRect().width);
      const [min, max] = COL_LIMITS[col];
      handle.classList.add("is-dragging");
      handle.setPointerCapture?.(e.pointerId);
      const onMove = (ev: PointerEvent) => {
        const next = Math.max(min, Math.min(max, Math.round(startW + (ev.clientX - startX))));
        if (this.colWidths[col] === next) return;
        this.colWidths[col] = next;
        this.el.style.setProperty("--tl-cols", this.template());
      };
      const onUp = () => {
        handle.classList.remove("is-dragging");
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        saveColWidths(this.colWidths);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
    handle.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      delete this.colWidths[col];
      saveColWidths(this.colWidths);
      this.el.style.setProperty("--tl-cols", this.template());
    });
    return handle;
  }

  private paintHead(): void {
    const s = this.host.sort();
    this.head.hidden = this.opts.layout === "gallery" || this.opts.layout === "detailed";
    const cell = (key: SortKey, label: string, cls = "", resizeKey?: ResizableCol) => {
      const on = s.key === key;
      const el = h("div", { class: `ob-tl-c ${cls}`, role: "columnheader", "aria-sort": on ? (s.desc ? "descending" : "ascending") : "none" },
        h("button", { type: "button", class: on ? "is-on" : "", onClick: () => this.host.onSort(key) }, label, on ? icon(s.desc ? "expand" : "collapse", { size: 16 }) : null));
      if (resizeKey) el.append(this.resizer(resizeKey, el));
      return el;
    };
    const plain = (label: string, resizeKey?: ResizableCol) => {
      const el = h("div", { class: "ob-tl-c", role: "columnheader" }, label);
      if (resizeKey) el.append(this.resizer(resizeKey, el));
      return el;
    };
    const by: Partial<Record<TrackColumn, () => HTMLElement>> = {
      index: () => h("div", { class: "ob-tl-c is-index", role: "columnheader" }, "#"), cover: () => h("div", { role: "columnheader", "aria-label": t("col.cover") }),
      artist: () => cell("artist", t("col.artist"), "", "artist"), album: () => cell("album", t("col.album"), "", "album"), added: () => cell("added", t("col.added"), "", "added"), addedBy: () => plain(t("col.addedBy"), "addedBy"),
      year: () => cell("year", t("col.year"), "", "year"), playcount: () => cell("playcount", t("col.playcount"), "is-num", "playcount"), plays: () => cell("plays", t("col.plays"), this.opts.layout === "analytics" ? "" : "is-num", "plays"), lastPlayed: () => cell("lastPlayed", t("col.lastPlayed"), "", "lastPlayed"),
      offline: () => h("div", { class: "ob-tl-c", role: "columnheader", "aria-label": t("col.offline"), title: t("col.offline") }, icon("offline", { size: 16 })),
      lists: () => h("div", { role: "columnheader", "aria-label": t("col.lists"), title: t("col.lists") }),
      like: () => h("div", { role: "columnheader", "aria-label": t("col.like") }), duration: () => cell("duration", t("col.duration"), "is-num", "duration"),
    };
    const out: HTMLElement[] = [];
    let named = false;
    const shown = this.shown(), spacer = this.spacerAt(shown), gap = () => h("div", { role: "presentation" });
    shown.forEach((k, i) => {
      if (!named && k !== "index" && k !== "cover") { out.push(cell("title", t("col.title"), "", "title")); named = true; if (i === spacer) out.push(gap()); }
      else if (i === spacer) out.push(gap());
      const el = by[k]!();
      if (this.host.onReorderColumns && k !== "index" && k !== "cover") this.movable(el, k);
      out.push(el);
    });
    if (!named) out.push(cell("title", t("col.title"), "", "title"));
    if (spacer === shown.length) out.push(gap());
    replace(this.head, ...out, h("div", { role: "columnheader", "aria-label": t("col.menu") }));
  }

  private movable(el: HTMLElement, key: TrackColumn): void {
    const type = "text/x-ob-column";
    el.draggable = true;
    el.addEventListener("dragstart", (e) => { if ((e.target as Element).closest?.(".ob-tl-resizer")) { e.preventDefault(); return; } e.dataTransfer?.setData(type, key); });
    el.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes(type)) e.preventDefault(); });
    el.addEventListener("drop", (e) => {
      const from = e.dataTransfer?.getData(type) as TrackColumn | undefined;
      if (!from || from === key) return;
      e.preventDefault();
      this.host.onReorderColumns!(from, key);
    });
  }

  private schedule(): void {
    if (this.cancelFrame) return;
    this.cancelFrame = nextFrame(() => { this.cancelFrame = null; this.paint(); });
  }
  private find(y: number): number {
    let lo = 0, hi = this.entries.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.entries[m].top + this.entries[m].height < y) lo = m + 1; else hi = m; }
    return lo;
  }

  /** The content above the list can change height, so its offset is read once after a layout and again when that content reports a change. */
  invalidateOffset(): void { this.bodyTop = -1; this.schedule(); }

  private paint(): void {
    if (this.scope.isDisposed) return;
    if (this.bodyTop < 0) this.bodyTop = this.body.isConnected ? this.body.getBoundingClientRect().top - this.scroller.getBoundingClientRect().top + this.scroller.scrollTop : 0;
    const y = this.scroller.scrollTop - this.bodyTop, view = this.scroller.clientHeight || 900;
    const first = this.find(y - OVERSCAN), until = y + view + OVERSCAN;
    const keep = new Set<number>();
    const fresh: HTMLElement[] = [], seen: Row[] = [];
    for (let i = first; i < this.entries.length && this.entries[i].top < until; i++) {
      keep.add(i);
      const e = this.entries[i];
      if (!this.nodes.has(i)) { const el = this.entry(e); this.nodes.set(i, el); fresh.push(el); for (let k = e.from; k < e.to; k++) seen.push(this.rows[k]); }
    }
    for (const [i, el] of this.nodes) if (!keep.has(i)) {
      if (el.contains(document.activeElement)) continue; // keyboard focus must survive scrolling
      el.remove();
      this.nodes.delete(i);
    }
    if (fresh.length) { this.body.append(...fresh); this.paintStates(); this.host.onVisible(seen); }
  }

  private entry(e: Entry): HTMLElement {
    const style = `transform:translateY(${e.top}px);height:${e.height}px`;
    if (e.heading !== undefined) return h("div", { class: "ob-tl-disc", style }, icon("album", { size: 20 }), e.heading);
    if (this.opts.layout === "gallery") return h("div", { class: "ob-tl-cards", role: "presentation", style }, ...this.rows.slice(e.from, e.to).map((r, k) => this.card(r, e.from + k)));
    return this.row(this.rows[e.from], e.from, style);
  }

  private art(r: Row, size: number): HTMLElement {
    return h("span", { class: "ob-tl-art" }, r.image ? h("img", { src: r.image, alt: "", loading: "lazy", decoding: "async", width: size, height: size, draggable: "false" }) : icon(r.isEpisode ? "audio" : "album", { size: 20 }));
  }
  private artists(r: Row): (HTMLElement | string)[] {
    return r.artists.length ? r.artists.flatMap((a, i) => [i ? ", " : "", a.uri ? h("a", { class: "ob-tl-link", "data-uri": a.uri, tabindex: "-1" }, a.name) : a.name]).filter(Boolean) : [t("unknown_artist")];
  }
  private badges(r: Row): (HTMLElement | null)[] {
    return [
      this.host.offline && !this.shown().includes("offline") ? h("span", { class: "ob-tl-off", hidden: true }) : null,
      r.explicit ? h("span", { class: "ob-tl-tag", title: t("page.explicit") }, "E") : null,
      r.video ? h("span", { class: "ob-tl-tag", title: t("page.video") }, t("page.videoShort")) : null,
    ];
  }
  private base(r: Row, i: number, cls: string, style: string | undefined, ...kids: (HTMLElement | null)[]): HTMLElement {
    return h("div", { class: `${cls}${r.playable ? "" : " is-off"}`, role: "row", "data-i": i, "aria-rowindex": i + 1, tabindex: i === this.focused ? "0" : "-1", draggable: "true", style, "aria-label": `${r.title}, ${r.artists.map((a) => a.name).join(", ")}` }, ...kids);
  }
  private like(): HTMLElement { return h("button", { type: "button", class: "ob-tl-like", "data-act": "like", tabindex: "-1" }, icon("favorite", { size: 16 })); }
  private menu(): HTMLElement { return h("button", { type: "button", class: "ob-tl-more", "data-act": "menu", tabindex: "-1", "aria-label": t("dock_overflow") }, icon("more", { size: 20 })); }
  private playBtn(r: Row): HTMLElement { return h("button", { type: "button", class: "ob-tl-play", "data-act": "play", tabindex: "-1", "aria-label": `${t("home.action.play")}: ${r.title}` }, icon("play", { size: 20, fill: true })); }

  private card(r: Row, i: number): HTMLElement {
    const art = this.art(r, 300);
    art.append(this.playBtn(r));
    return this.base(r, i, "ob-tl-card", undefined, art,
      h("div", { class: "ob-tl-card-txt" }, h("strong", { title: r.title }, r.title), h("span", null, ...this.artists(r))));
  }

  private row(r: Row, i: number, style: string): HTMLElement {
    const L = this.opts.layout, st = this.host.stats().get(r.uri), nf = new Intl.NumberFormat(locale());
    const c = (cls: string, ...x: (Node | string | null)[]) => h("div", { class: `ob-tl-c ${cls}`, role: "gridcell" }, ...x);
    const name = (): HTMLElement => {
      const title = h("div", { class: "ob-tl-title" }, h("strong", { title: r.title }, r.title), ...this.badges(r));
      if (L === "compact") return c("is-name", title);
      if (this.shown().includes("artist")) return c("is-name", title);
      const by = h("div", { class: "ob-tl-by" }, ...this.artists(r));
      if (L !== "detailed") return c("is-name", title, by);
      const facts = [r.album, r.year ? String(r.year) : "", r.addedAt ? t("page.addedOn", { date: date(r.addedAt) }) : "", r.addedBy && this.opts.columns.addedBy ? r.addedBy : "", st?.plays ? tp("home.unit.plays", st.plays) : ""].filter(Boolean);
      return c("is-name", title, by, h("div", { class: "ob-tl-facts" }, facts.join(" · ")));
    };
    const by: Record<TrackColumn, () => HTMLElement> = {
      index: () => c("is-index", h("span", null, String(this.opts.album && this.host.sort().key === "custom" ? r.no : i + 1)), this.playBtn(r)),
      cover: () => c("is-cover", this.art(r, 64)),
      artist: () => c("is-soft", ...this.artists(r)),
      album: () => c("is-soft", r.albumUri ? h("a", { class: "ob-tl-link", "data-uri": r.albumUri, tabindex: "-1", title: r.album }, r.album) : r.album),
      added: () => c("is-soft", r.addedAt ? date(r.addedAt) : "—"),
      addedBy: () => c("is-soft", r.addedBy || "—"),
      year: () => c("is-soft", r.year ? String(r.year) : "—"),
      playcount: () => c("is-soft is-num", r.playcount !== null ? nf.format(r.playcount) : "—"),
      plays: () => (L === "analytics"
        ? c("is-bar", h("i", { style: `width:${Math.round(((st?.plays ?? 0) / this.maxPlays) * 100)}%` }), h("span", null, st?.plays ? nf.format(st.plays) : "0"))
        : c("is-soft is-num", st?.plays ? nf.format(st.plays) : "—")),
      lastPlayed: () => c("is-soft", st?.lastPlayed ? date(st.lastPlayed) : "—"),
      offline: () => c("is-off-col", h("span", { class: "ob-tl-off", hidden: true })),
      lists: () => c("is-like", /^spotify:(track|episode):/.test(r.uri) ? this.host.membership!.button(r.uri, "ob-tl-lists") : null),
      like: () => c("is-like", this.like()),
      duration: () => c("is-soft is-num", r.durationMs ? formatClock(r.durationMs) : "—"),
    };
    const cells: HTMLElement[] = [];
    let named = false;
    const shown = this.shown(), spacer = this.spacerAt(shown), gap = () => h("div", { role: "presentation" });
    shown.forEach((k, i) => {
      if (!named && k !== "index" && k !== "cover") { cells.push(name()); named = true; if (i === spacer) cells.push(gap()); }
      else if (i === spacer) cells.push(gap());
      cells.push(by[k]());
    });
    if (!named) cells.push(name());
    if (spacer === shown.length) cells.push(gap());
    return this.base(r, i, "ob-tl-row", style, ...cells, c("is-menu", this.menu()));
  }

  /** Selection, playing track and hearts of the rows on screen. Called on every state change; touches only what differs. */
  paintStates(): void {
    const now = this.host.playing();
    this.body.querySelectorAll<HTMLElement>("[data-i]").forEach((el) => {
      const i = Number(el.dataset.i), r = this.rows[i];
      if (!r) return;
      const on = !!now && now.uri === r.uri && (!now.uid || !r.uid || now.uid === r.uid);
      el.classList.toggle("is-playing", on);
      el.classList.toggle("is-paused", on && now!.paused);
      const sel = this.selected.has(r);
      el.classList.toggle("is-selected", sel);
      setAttr(el, "aria-selected", String(sel));
      const play = el.querySelector<SVGSVGElement>(".ob-tl-play svg");
      if (play) setIcon(play, on && !now!.paused ? "pause" : "play", true);
      const like = el.querySelector<HTMLElement>(".ob-tl-like");
      if (like) {
        const v = this.host.liked(r.uri);
        like.classList.toggle("is-on", v === true);
        like.hidden = v === null;
        setAttr(like, "aria-label", v ? t("dock_favorite_remove") : t("dock_favorite_add"));
        setIcon(like.firstElementChild as SVGSVGElement, "favorite", v === true);
      }
      const off = el.querySelector<HTMLElement>(".ob-tl-off");
      if (off && this.host.offline) {
        const st = this.host.offline(r.uri);
        if (off.dataset.state !== st) {
          off.dataset.state = st;
          off.hidden = st === "no";
          replace(off, st === "no" ? null : icon(st === "yes" ? "offlineDone" : st === "waiting" ? "clock" : "download", { size: 16, fill: st === "yes" }));
          off.title = st === "no" ? "" : t(`dl.${st}`);
        }
      }
    });
  }

  /** Scrolls a row into view and focuses it. */
  reveal(i: number, focus = true): void {
    const e = this.entries.find((x) => x.heading === undefined && i >= x.from && i < x.to);
    if (!e) return;
    if (this.bodyTop < 0) this.paint();
    const y = this.bodyTop + e.top, s = this.scroller, pad = 130; // the sticky bar covers the top
    if (y < s.scrollTop + pad) s.scrollTop = Math.max(0, y - pad);
    else if (y + e.height > s.scrollTop + s.clientHeight - 8) s.scrollTop = y + e.height - s.clientHeight + 8;
    this.focused = i;
    this.paint();
    if (focus) {
      this.body.querySelectorAll<HTMLElement>('[tabindex="0"]').forEach((n) => n.setAttribute("tabindex", "-1"));
      const n = this.body.querySelector<HTMLElement>(`[data-i="${i}"]`);
      n?.setAttribute("tabindex", "0");
      n?.focus({ preventScroll: true });
    }
  }

  private select(i: number, e: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }): void {
    const r = this.rows[i];
    if (!r) return;
    if (e.shiftKey && this.anchor >= 0) {
      if (!e.ctrlKey) this.selected.clear();
      for (let k = Math.min(this.anchor, i); k <= Math.max(this.anchor, i); k++) this.selected.add(this.rows[k]);
    } else if (e.ctrlKey || e.metaKey) {
      if (!this.selected.delete(r)) this.selected.add(r);
      this.anchor = i;
    } else { this.selected.clear(); this.selected.add(r); this.anchor = i; }
    this.paintStates();
    this.host.onSelection(this.selection());
  }

  private wire(): void {
    const at = (e: Event) => { const el = (e.target as Element | null)?.closest?.<HTMLElement>("[data-i]"); return el ? Number(el.dataset.i) : -1; };
    this.body.addEventListener("click", (e) => {
      const el = e.target as Element, i = at(e);
      if (i < 0) return;
      const link = el.closest<HTMLElement>("[data-uri]");
      if (link) { e.stopPropagation(); this.host.onLink(link.dataset.uri!); return; }
      const act = el.closest<HTMLElement>("[data-act]")?.dataset.act;
      if (act === "play") this.host.onPlay(this.rows[i], i);
      else if (act === "like") this.host.onLike(this.rows[i]);
      else if (act === "lists") { if (!this.selected.has(this.rows[i])) this.select(i, {}); this.host.onLists?.(this.selection(), el.closest<HTMLElement>("[data-act]")!); }
      else if (act === "menu") { if (!this.selected.has(this.rows[i])) this.select(i, {}); this.host.onMenu(this.selection(), e); }
      else { this.focused = i; this.select(i, e); }
    });
    this.body.addEventListener("dblclick", (e) => { const i = at(e); if (i >= 0 && !(e.target as Element).closest("[data-uri], [data-act]")) this.host.onPlay(this.rows[i], i); });
    this.body.addEventListener("contextmenu", (e) => { const i = at(e); if (i < 0) return; e.preventDefault(); e.stopPropagation(); if (!this.selected.has(this.rows[i])) this.select(i, {}); this.host.onMenu(this.selection(), e); });
    this.body.addEventListener("keydown", (e) => {
      const i = at(e);
      if (i < 0 || (e.target as Element).closest("button")) return;
      const step = { ArrowDown: this.cols, ArrowUp: -this.cols, ArrowRight: this.cols > 1 ? 1 : 0, ArrowLeft: this.cols > 1 ? -1 : 0, PageDown: 10 * this.cols, PageUp: -10 * this.cols, Home: -1e9, End: 1e9 }[e.key];
      if (step) { const n = Math.max(0, Math.min(this.rows.length - 1, i + step)); this.reveal(n); if (!e.ctrlKey) this.select(n, { shiftKey: e.shiftKey }); }
      else if (e.key === "Enter") this.host.onPlay(this.rows[i], i);
      else if (e.key === " ") this.select(i, { ctrlKey: true });
      else if (e.key === "Delete") this.host.onRemove(this.selection());
      else if (e.key === "Escape" && this.selected.size) this.clearSelection();
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") { this.rows.forEach((r) => this.selected.add(r)); this.paintStates(); this.host.onSelection(this.selection()); }
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    this.wireDrag(at);
  }

  private wireDrag(at: (e: Event) => number): void {
    const mark = (el: HTMLElement | null, after = false) => { this.body.querySelectorAll(".is-before, .is-after").forEach((n) => n.classList.remove("is-before", "is-after")); el?.classList.add(after ? "is-after" : "is-before"); };
    const target = (e: DragEvent) => { const el = (e.target as Element).closest?.<HTMLElement>("[data-i]"); if (!el) return null; const b = el.getBoundingClientRect(); return { el, i: Number(el.dataset.i), after: this.cols > 1 ? e.clientX > b.left + b.width / 2 : e.clientY > b.top + b.height / 2 }; };
    this.body.addEventListener("dragstart", (e) => {
      const i = at(e);
      if (i < 0) return;
      if (!this.selected.has(this.rows[i])) this.select(i, {});
      this.dragging = this.selection();
      const uris = this.dragging.map((r) => r.uri);
      e.dataTransfer?.setData("text/x-spotify-tracks", uris.join(","));
      e.dataTransfer?.setData("text/plain", uris.map((u) => u.replace(/^spotify:(\w+):/, "https://open.spotify.com/$1/")).join("\n"));
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "copyMove";
        const ghost = h("div", { class: "ob-drag-ghost" }, this.dragging.length > 1 ? tp("tracks", this.dragging.length) : this.dragging[0].title);
        document.body.append(ghost);
        e.dataTransfer.setDragImage(ghost, 12, 12);
        this.scope.timeout(() => ghost.remove(), 0);
      }
    });
    this.body.addEventListener("dragover", (e) => {
      if (!this.dragging || !this.opts.reorder) return;
      const x = target(e);
      if (x) { e.preventDefault(); mark(x.el, x.after); }
    });
    this.body.addEventListener("drop", (e) => {
      const x = this.dragging && this.opts.reorder ? target(e) : null;
      if (x) { e.preventDefault(); e.stopPropagation(); this.host.onMove(this.dragging!, this.rows[x.i + (x.after ? 1 : 0)] ?? null); }
      mark(null);
    });
    this.body.addEventListener("dragend", () => { this.dragging = null; mark(null); });
  }

  dispose(): void { this.cancelFrame?.(); this.scope.dispose(); this.nodes.clear(); this.el.remove(); }
}

let fmt: { loc: string; f: Intl.DateTimeFormat } | null = null;
function date(ms: number): string {
  const loc = locale();
  if (fmt?.loc !== loc) fmt = { loc, f: new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", year: "numeric" }) };
  return fmt.f.format(ms);
}
