/**
 * Command palette. Local results (actions, settings, library, history) appear with the keystroke; the Spotify catalogue follows on its
 * own and never moves what is already selected. Enter opens, Ctrl+Enter plays, Alt+Enter queues; nothing plays by itself.
 */
import { h, replace } from "../core/dom.ts";
import { fuzzyScore } from "../core/keys.ts";
import type { ActionRegistry, KeyService } from "../core/actions.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import type { ConfigStore } from "../state/store.ts";
import type { SpotifyEntity, SpotifyPlatform } from "../platform/spotify.ts";
import type { HistoryService } from "../history/service.ts";
import { IconButton, trapTab } from "../components/ui.ts";
import type { ClientServices } from "../platform/client.ts";
import { openEntityMenu, queueUri } from "../components/entityMenu.ts";
import { artwork } from "../dashboard/kit.ts";
import { fold } from "../pages/model.ts";

const RECENT_KEY = "obsidian:palette-recent", SEARCH_DELAY_MS = 180, RECENT_MAX = 8;
const KIND_ICON: Record<string, IconName> = { track: "play", episode: "play", album: "album", artist: "artist", playlist: "playlist", show: "library" };
const FILTERS = ["all", "commands", "track", "album", "artist", "playlist", "show", "library", "settings"] as const;
type Filter = (typeof FILTERS)[number];

export interface PaletteItem { id: string; label: string; sub?: string; category: string; icon: IconName; shortcut?: string; badge?: string; uri?: string; image?: string; on?: boolean; /** Words that find it but are not shown. */ also?: string; run: () => void }
interface Recent { id: string; uri?: string; name?: string; subtitle?: string; image?: string }

export interface PaletteDeps {
  store: ConfigStore; platform: SpotifyPlatform; history: HistoryService; registry: ActionRegistry; keys: KeyService; client?: ClientServices;
  /** Every row of the settings, for searching. */
  settings: () => { cat: string; label: string; desc?: string }[];
  openSettings: (category: string, query?: string) => void;
}

/** Best match of the words of `q`, ignoring accents; -1 when a word is not there at all. */
export function matchScore(q: string, text: string): number {
  const f = fold(q), s = fold(text), whole = fuzzyScore(f, s);
  // "taco" means the artist called Taco before one word that only begins with it
  if (whole >= 500) return whole + (` ${s} `.includes(` ${f} `) ? 60 : 0);
  const words = f.split(/\s+/).filter(Boolean);
  if (words.length > 1 && words.every((w) => s.includes(w))) return 450 - s.length * 0.1;
  // loose letters only count for short texts, where they still mean something
  return whole > 0 && s.length < 48 && f.length > 1 ? Math.min(whole, 200) : -1;
}

export class CommandPalette {
  private backdrop: HTMLElement | null = null;
  private prevFocus: HTMLElement | null = null;
  private recent: Recent[] = [];
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private deps: PaletteDeps;

  constructor(deps: PaletteDeps) {
    this.deps = deps;
    try {
      const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      if (Array.isArray(v)) this.recent = v.map((x) => (typeof x === "string" ? { id: x } : x)).filter((x) => x && typeof x.id === "string").slice(0, RECENT_MAX);
    } catch { /* no storage: recents last for this session */ }
  }
  get isOpen(): boolean { return !!this.backdrop; }
  toggle(): void { if (this.backdrop) this.close(); else this.open(); }

  private commands(): PaletteItem[] {
    const { registry: reg, keys } = this.deps;
    return reg.entries().filter((e) => reg.available(e.ref)).map(({ ref, action, label }) => ({
      id: ref, label, category: t(`act.cat.${action.category}`), icon: action.icon, shortcut: keys.hint(ref) || undefined, on: action.on?.(ref.split(":")[1]) || undefined, run: () => void reg.run(ref),
    }));
  }
  private entity(it: Pick<SpotifyEntity, "uri" | "name" | "subtitle" | "image">, category: string): PaletteItem {
    const { platform } = this.deps, kind = it.uri.split(":")[1] ?? "", playable = kind === "track" || kind === "episode";
    return { id: `uri-${it.uri}`, uri: it.uri, image: it.image ?? "", category, icon: KIND_ICON[kind] ?? "album", label: it.name, sub: it.subtitle, badge: t(`home.kind.${kind}`), run: () => { const path = playable ? null : platform.uriToPath(it.uri); if (path) platform.navigate(path); else platform.play(it.uri); } };
  }
  private async localTracks(): Promise<PaletteItem[]> {
    const { history, platform } = this.deps;
    if (!history.db.supported) return [];
    const seen = new Set<string>(), out: PaletteItem[] = [];
    for (const ev of await history.db.query({ limit: 400 }).catch(() => [])) {
      if (seen.has(ev.uri) || !/^spotify:(track|episode):/.test(ev.uri)) continue;
      seen.add(ev.uri);
      out.push({ ...this.entity({ uri: ev.uri, name: ev.title, subtitle: ev.artists.map((a) => a.name).join(", "), image: "" }, t("palette_cat_history")), icon: "history", badge: t("local_data_badge"), run: () => void platform.playInContext(ev.contextUri || ev.albumUri || ev.uri, ev.uri) });
    }
    return out;
  }
  private remember(i: PaletteItem): void {
    const r: Recent = i.uri ? { id: i.id, uri: i.uri, name: i.label, subtitle: i.sub, image: i.image } : { id: i.id };
    this.recent = [r, ...this.recent.filter((x) => x.id !== i.id)].slice(0, RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(this.recent)); } catch { /* storage unavailable */ }
  }

  open(): void {
    if (this.backdrop || typeof document === "undefined") return;
    this.prevFocus = document.activeElement as HTMLElement | null;
    const { platform, store } = this.deps;
    const commands = this.commands();
    const pins = store.get().pins.map((p) => this.entity(p, t("palette_cat_pins")));
    let settings: PaletteItem[] | null = null;
    const settingRows = () => (settings ??= this.deps.settings().map((r, i) => ({ id: `set-${i}`, label: r.label, sub: r.desc, category: t("palette_cat_settings"), icon: "settings" as const, run: () => this.deps.openSettings(r.cat, r.label) })));
    let library: PaletteItem[] = [], local: PaletteItem[] = [], devices: PaletteItem[] = [], remote: PaletteItem[] = [];
    let status = "", filter: Filter = "all", moved = false;
    let shown: PaletteItem[] = [], rows: HTMLElement[] = [], selected = 0;

    const input = h("input", { type: "search", class: "ob-palette-input", placeholder: t("palette_placeholder"), role: "combobox", spellcheck: "false", autocomplete: "off", "aria-expanded": "true", "aria-controls": "ob-palette-list", "aria-label": t("nav_palette") });
    const list = h("div", { class: "ob-palette-list", role: "listbox", id: "ob-palette-list" });
    const side = h("aside", { class: "ob-palette-side", hidden: true });
    const chips = h("div", { class: "ob-chips ob-palette-kinds", role: "radiogroup", "aria-label": t("palette_kinds") });
    const foot = h("div", { class: "ob-palette-foot" }), live = h("span", { class: "ob-sr", role: "status" });

    const execute = (i: PaletteItem, how: "open" | "play" | "queue" = "open") => {
      this.remember(i);
      this.close();
      if (i.uri && how === "play") platform.play(i.uri);
      else if (i.uri && how === "queue") void queueUri(platform, i.uri);
      else i.run();
    };
    const menuOf = (i: PaletteItem, e: MouseEvent) => { if (i.uri) openEntityMenu({ platform, store, client: this.deps.client }, i.uri, e, undefined, { name: i.label, subtitle: i.sub, image: i.image }); };

    /** Details of the selected item, only from what is already known, so moving through the list asks for nothing. */
    const preview = () => {
      const i = shown[selected];
      const on = store.get().palettePreview && !!i?.uri;
      side.hidden = !on;
      if (!on) return;
      const act = (ic: IconName, label: string, fn: () => void) => IconButton(ic, label, fn, { size: 20 });
      replace(side, artwork(i.image, "ob-palette-big", i.icon, i.uri!.startsWith("spotify:artist:")), h("strong", null, i.label), i.sub ? h("span", null, i.sub) : null, i.badge ? h("span", { class: "ob-badge" }, i.badge) : null,
        h("div", { class: "ob-palette-acts" }, act("play", t("home.action.play"), () => execute(i, "play")), /:(artist|show):/.test(i.uri!) ? null : act("queue", t("menu.queue"), () => execute(i, "queue")), act("more", t("dock_overflow"), () => { const r = side.getBoundingClientRect(); menuOf(i, new MouseEvent("contextmenu", { clientX: r.left + 24, clientY: r.bottom - 24 })); })));
    };
    const select = (n: number, scroll = true) => {
      rows[selected]?.classList.remove("is-selected");
      rows[selected]?.setAttribute("aria-selected", "false");
      selected = rows.length ? (n + rows.length) % rows.length : 0;
      const el = rows[selected];
      el?.classList.add("is-selected");
      el?.setAttribute("aria-selected", "true");
      if (el) input.setAttribute("aria-activedescendant", el.id); else input.removeAttribute("aria-activedescendant");
      if (scroll) el?.scrollIntoView?.({ block: "nearest" });
      preview();
    };
    const rank = (q: string, items: PaletteItem[], max: number) => items
      .map((c) => ({ c, s: Math.max(matchScore(q, c.label), c.sub ? matchScore(q, `${c.label} ${c.sub}`) * 0.9 : -1, c.also && fold(c.also).includes(fold(q)) ? 120 : -1, fold(c.category).includes(fold(q)) ? 90 : -1) + (this.recent.some((r) => r.id === c.id) ? 40 : 0) }))
      .filter((x) => x.s >= (this.recent.some((r) => r.id === x.c.id) ? 40 : 0)).sort((a, b) => b.s - a.s).slice(0, max);

    const groups = (): [string, PaletteItem[]][] => {
      const raw = input.value.trim(), only = raw.startsWith(">") || filter === "commands", q = raw.startsWith(">") ? raw.slice(1).trim() : raw;
      const kind = (l: PaletteItem[]) => (["track", "album", "artist", "playlist", "show"].includes(filter) ? l.filter((x) => x.uri?.startsWith(`spotify:${filter}:`)) : l);
      if (!q) {
        const out: [string, PaletteItem[]][] = [];
        if (filter === "settings") return [[t("palette_cat_settings"), settingRows().slice(0, 60)]];
        if (filter !== "all" && !only) return [[t("palette_cat_pins"), kind(pins)], [t("palette_cat_library"), kind(library).slice(0, 60)]];
        const recents = this.recent.map((r) => (r.uri ? this.entity({ uri: r.uri, name: r.name ?? r.uri, subtitle: r.subtitle ?? "", image: r.image ?? "" }, "") : commands.find((c) => c.id === r.id))).filter((c): c is PaletteItem => !!c && (!only || !c.uri));
        if (recents.length) out.push([t("palette_cat_recent"), recents]);
        if (!only && pins.length) out.push([t("palette_cat_pins"), pins.slice(0, 6)]);
        const used = new Set(recents.map((r) => r.id)), rest = commands.filter((c) => !used.has(c.id) && (only || !c.id.includes(":")));
        for (const cat of new Set(rest.map((c) => c.category))) out.push([cat, rest.filter((c) => c.category === cat)]);
        return out;
      }
      const scored: { name: string; items: PaletteItem[]; best: number }[] = [];
      const seen = new Set<string>();
      const put = (name: string, r: { c: PaletteItem; s: number }[]) => { const items = r.filter((x) => !x.c.uri || (!seen.has(x.c.uri) && !!seen.add(x.c.uri))); if (items.length) scored.push({ name, items: items.map((x) => x.c), best: items[0].s }); };
      const all = filter === "all";
      if (all || only) put(t("palette_cat_commands"), rank(q, [...commands, ...devices], only ? 60 : 6));
      if (!only) {
        if (all || filter === "settings") put(t("palette_cat_settings"), rank(q, settingRows(), all ? 4 : 60));
        if (filter !== "settings") {
          put(t("palette_cat_pins"), rank(q, kind(pins), 4));
          put(t("palette_cat_library"), rank(q, kind(library), all ? 6 : 40));
          if (filter !== "library") put(t("palette_cat_history"), rank(q, kind(local), all ? 4 : 20));
        }
      }
      // The best match comes first; the catalogue always stays below what is already there, so nothing jumps when it arrives.
      scored.sort((a, b) => b.best - a.best);
      const out = scored.map((g): [string, PaletteItem[]] => [g.name, g.items]);
      if (!only && filter !== "settings" && filter !== "library") { const r = kind(remote).filter((x) => !seen.has(x.uri!)); if (r.length) out.push([t("palette_cat_spotify"), all ? r.slice(0, 14) : r]); }
      return out;
    };
    const render = () => {
      const keep = moved ? shown[selected]?.id : undefined, nodes: HTMLElement[] = [];
      shown = []; rows = [];
      for (const [cat, items] of groups()) {
        if (!items.length) continue;
        nodes.push(h("div", { class: "ob-palette-cat", role: "presentation" }, cat));
        for (const i of items) {
          const n = rows.length;
          const row = h("div", { id: `ob-pal-${n}`, role: "option", class: "ob-palette-item", "aria-selected": "false", onClick: ((e: MouseEvent) => execute(i, e.ctrlKey || e.metaKey ? "play" : e.altKey ? "queue" : "open")) as unknown as EventListener },
            i.uri ? artwork(i.image, "ob-palette-art", i.icon, i.uri.startsWith("spotify:artist:")) : h("span", { class: "ob-palette-ic" }, icon(i.icon, { size: 20 })),
            h("span", { class: "ob-palette-item-lbl" }, i.label, i.sub ? h("small", null, i.sub) : null),
            i.on ? icon("check", { size: 16 }) : null, i.badge ? h("span", { class: "ob-badge" }, i.badge) : null, i.shortcut ? h("span", { class: "ob-kbd" }, i.shortcut) : null);
          row.addEventListener("mousemove", () => { if (selected !== n) { moved = true; select(n, false); } });
          if (i.uri) row.addEventListener("contextmenu", (e) => { e.preventDefault(); menuOf(i, e); });
          shown.push(i); rows.push(row); nodes.push(row);
        }
      }
      if (!rows.length) nodes.push(status === "wait" ? h("div", { class: "ob-palette-wait", "aria-busy": "true" }, ...Array.from({ length: 5 }, () => h("span", { class: "ob-sk" }))) : h("div", { class: "ob-empty" }, icon("search", { size: 28 }), h("strong", null, t("palette_empty")), h("span", null, t("palette_emptyHint"))));
      replace(list, ...nodes);
      const key = (k: string, label: string) => h("span", null, h("kbd", null, k), label);
      replace(foot, status === "wait" ? h("span", { class: "ob-spin" }) : null, status === "bad" ? h("span", { class: "is-bad" }, t("palette_search_failed")) : null, key("Enter", t("palette_k.open")), key("Ctrl+Enter", t("palette_k.play")), key("Alt+Enter", t("palette_k.queue")), key("Tab", t("palette_k.kind")), key(">", t("palette_k.commands")));
      live.textContent = status === "wait" ? t("palette_searching") : t("palette_count", { n: rows.length });
      const at = keep ? shown.findIndex((c) => c.id === keep) : -1;
      select(at >= 0 ? at : 0, at >= 0);
    };
    const paintChips = () => replace(chips, ...FILTERS.map((f) => h("button", { type: "button", role: "radio", tabindex: "-1", class: `ob-chip${filter === f ? " is-active" : ""}`, "aria-checked": String(filter === f), onClick: () => { filter = f; moved = false; paintChips(); search(); render(); input.focus(); } }, t(`palette_f.${f}`))));

    const search = () => {
      const q = input.value.trim(), my = ++this.seq;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      if (q.length < 2 || q.startsWith(">") || filter === "commands" || filter === "settings" || filter === "library") { remote = []; status = ""; return; }
      // older results that still fit the longer word stay until the new ones are there
      remote = remote.filter((r) => matchScore(q, `${r.label} ${r.sub ?? ""}`) > 0);
      status = "wait";
      this.timer = setTimeout(() => {
        platform.searchEntities(q, 24).then((found) => { if (my !== this.seq || !this.backdrop) return; remote = found.map((e) => this.entity(e, t("palette_cat_spotify"))); status = ""; render(); },
          () => { if (my !== this.seq || !this.backdrop) return; remote = []; status = "bad"; render(); });
      }, SEARCH_DELAY_MS);
    };

    input.addEventListener("input", () => { moved = false; selected = 0; search(); render(); list.scrollTop = 0; });
    input.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
      if (step) { e.preventDefault(); moved = true; const n = selected + step; select(Math.abs(step) > 1 ? Math.max(0, Math.min(rows.length - 1, n)) : n); }
      else if (e.key === "Tab") { e.preventDefault(); filter = FILTERS[(FILTERS.indexOf(filter) + (e.shiftKey ? FILTERS.length - 1 : 1)) % FILTERS.length]; moved = false; paintChips(); search(); render(); }
      else if (e.key === "Enter" && shown[selected]) { e.preventDefault(); e.stopPropagation(); execute(shown[selected], e.ctrlKey || e.metaKey ? "play" : e.altKey ? "queue" : "open"); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (input.value) { input.value = ""; moved = false; search(); render(); } else this.close(); }
      else if (e.key === "ContextMenu" && rows[selected]) { e.preventDefault(); const r = rows[selected].getBoundingClientRect(); menuOf(shown[selected], new MouseEvent("contextmenu", { clientX: r.left + 40, clientY: r.bottom })); }
    });

    const dialog = h("div", { class: "ob-palette", role: "dialog", "aria-modal": "true", "aria-label": t("nav_palette") },
      h("div", { class: "ob-palette-input-row" }, icon("search", { size: 20 }), input, IconButton("info", t("palette_preview"), () => { store.update({ palettePreview: !store.get().palettePreview }); preview(); input.focus(); }, { size: 16 }), h("span", { class: "ob-kbd" }, "Esc")),
      chips, h("div", { class: "ob-palette-body" }, list, side), foot, live);
    const backdrop = this.backdrop = h("div", { class: "ob-palette-backdrop" }, dialog);
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) this.close(); });
    backdrop.addEventListener("keydown", (e) => trapTab(e, backdrop));
    document.body.append(backdrop);
    paintChips();
    render();
    input.focus();

    // Local sources fill in as they arrive; each one is optional.
    const fill = (load: Promise<PaletteItem[]>, set: (l: PaletteItem[]) => void) => void load.then((l) => { if (this.backdrop !== backdrop) return; set(l); if (input.value.trim() || filter !== "all") render(); }).catch(() => undefined);
    fill(this.localTracks(), (l) => { local = l; });
    fill(platform.libraryItems("all", 500).then((l) => l.map((e) => this.entity(e, t("palette_cat_library")))), (l) => { library = l; });
    fill(Promise.resolve(platform.devices.get().devices.filter((d) => !d.active && !d.disabled).map((d): PaletteItem => ({ id: `device-${d.id}`, label: t("palette_play_on", { name: d.name }), category: t("palette_cat_devices"), icon: "connect", run: () => void platform.devices.transfer(d.id).then((r) => { if (r === "failed" || r === "timeout") platform.notify(t("dock_transfer_failed"), true); }) }))), (l) => { devices = l; });
  }

  close(): void {
    this.seq++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.backdrop?.remove();
    this.backdrop = null;
    this.prevFocus?.focus?.();
    this.prevFocus = null;
  }
  dispose(): void { this.close(); }
}
