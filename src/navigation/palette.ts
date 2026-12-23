/**
 * Obsidian Command Palette (Ctrl+K): commands, pins, your library, the Spotify catalogue, local history and devices.
 * Nothing here plays by itself: Enter opens an item (tracks play), Ctrl+Enter plays it.
 */
import { h, replace } from "../core/dom.ts";
import { fuzzyScore } from "../core/keys.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import { BUILTIN_PRESETS, ENUMS } from "../state/config.ts";
import type { ConfigStore } from "../state/store.ts";
import type { SpotifyEntity, SpotifyPlatform } from "../platform/spotify.ts";
import type { HistoryService } from "../history/service.ts";
import type { LayoutEngine } from "../layout/engine.ts";
import { trapTab } from "../components/ui.ts";
import { openEntityMenu } from "../components/entityMenu.ts";
import { artwork } from "../dashboard/kit.ts";

const RECENT_KEY = "obsidian:palette-recent";
const SEARCH_DELAY_MS = 220;
const KIND_ICON: Record<string, IconName> = { track: "play", episode: "play", album: "album", artist: "artist", playlist: "playlist" };

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  icon: IconName;
  shortcut?: string;
  badge?: string;
  /** Set for tracks, albums, artists, playlists: enables Ctrl+Enter and the context menu. */
  uri?: string;
  image?: string;
  run: () => void;
}

export interface PaletteDeps {
  store: ConfigStore;
  platform: SpotifyPlatform;
  history: HistoryService;
  layout: LayoutEngine;
  openSettings: (category?: string) => void;
  openHistory: () => void;
  openInsights: () => void;
  toggleMini: () => void;
  editHome: () => void;
  openCinematic: () => void;
  toggleCenter: () => void;
  toggleFocus: () => void;
  openPlaylistIntel: () => void;
  openShufflePreview: () => void;
}

export class CommandPalette {
  private backdrop: HTMLElement | null = null;
  private prevFocus: HTMLElement | null = null;
  private recentIds: string[] = [];
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private deps: PaletteDeps;

  constructor(deps: PaletteDeps) {
    this.deps = deps;
    try {
      const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      if (Array.isArray(v)) this.recentIds = v.filter((x) => typeof x === "string").slice(0, 5);
    } catch { /* no storage: recents last for this session */ }
  }

  get isOpen(): boolean {
    return !!this.backdrop;
  }

  toggle(): void {
    if (this.backdrop) this.close();
    else this.open();
  }

  private buildCommands(): PaletteCommand[] {
    const { store, platform, layout } = this.deps;
    const cfg = store.get();
    const sc = cfg.shortcuts;
    const cmds: PaletteCommand[] = [
      { id: "open-settings", label: t("palette_cmd_settings"), category: t("palette_cat_intelligence"), icon: "settings", shortcut: sc.settings, run: () => this.deps.openSettings() },
      { id: "open-history", label: t("palette_cmd_history"), category: t("palette_cat_intelligence"), icon: "history", shortcut: sc.history, run: () => this.deps.openHistory() },
      { id: "open-insights", label: t("palette_cmd_insights"), category: t("palette_cat_intelligence"), icon: "insights", shortcut: sc.insights, run: () => this.deps.openInsights() },
      { id: "edit-home", label: t("palette_cmd_edit_home"), category: t("palette_cat_appearance"), icon: "edit", run: () => this.deps.editHome() },
      { id: "toggle-mini", label: t("palette_cmd_mini"), category: t("palette_cat_intelligence"), icon: "mini", run: () => this.deps.toggleMini() },
      { id: "open-cinematic", label: t("palette_cmd_cinematic"), category: t("palette_cat_intelligence"), icon: "cinematic", shortcut: sc.cinematic, run: () => this.deps.openCinematic() },
      { id: "toggle-center", label: t("palette_cmd_center"), category: t("palette_cat_intelligence"), icon: "center", shortcut: sc.center, run: () => this.deps.toggleCenter() },
      { id: "swap-sidebars", label: t("palette_cmd_swap"), category: t("palette_cat_appearance"), icon: "swap", run: () => layout.swapSidebars() },
      { id: "reset-layout", label: t("palette_cmd_reset_layout"), category: t("palette_cat_appearance"), icon: "reset", run: () => { layout.resetLayout(); platform.notify(t("layout_reset_done")); } },
      { id: "toggle-focus", label: t("palette_cmd_focus"), category: t("palette_cat_intelligence"), icon: "focus", shortcut: sc.focus, run: () => this.deps.toggleFocus() },
      { id: "shuffle-preview", label: t("palette_cmd_shuffle_preview"), category: t("palette_cat_intelligence"), icon: "smartShuffle", shortcut: sc.shuffle, run: () => this.deps.openShufflePreview() },
      { id: "playlist-intel", label: t("palette_cmd_playlist_intel"), category: t("palette_cat_intelligence"), icon: "insights", run: () => this.deps.openPlaylistIntel() },
      { id: "open-sleep", label: t("palette_cmd_sleep"), category: t("palette_cat_intelligence"), icon: "timer", run: () => this.deps.openSettings("sleep") },
      { id: "open-privacy", label: t("palette_cmd_privacy"), category: t("palette_cat_intelligence"), icon: "privacy", run: () => this.deps.openSettings("privacy") },
      { id: "open-diag", label: t("palette_cmd_diagnostics"), category: t("palette_cat_intelligence"), icon: "diagnostics", run: () => this.deps.openSettings("diagnostics") },
      { id: "nav-home", label: t("palette_cmd_home"), category: t("palette_cat_nav"), icon: "home", run: () => platform.navigate("/") },
      { id: "nav-search", label: t("palette_cmd_search"), category: t("palette_cat_nav"), icon: "search", run: () => platform.navigate("/search") },
      { id: "nav-library", label: t("palette_cmd_library"), category: t("palette_cat_nav"), icon: "library", run: () => platform.navigate("/collection/tracks") },
      { id: "nav-queue", label: t("palette_cmd_queue"), category: t("palette_cat_nav"), icon: "queue", run: () => platform.navigate("/queue") },
      { id: "pb-toggle", label: t("palette_cmd_playpause"), category: t("palette_cat_playback"), icon: "play", run: () => platform.togglePlay() },
      { id: "pb-next", label: t("palette_cmd_next"), category: t("palette_cat_playback"), icon: "next", run: () => platform.next() },
      { id: "pb-prev", label: t("palette_cmd_prev"), category: t("palette_cat_playback"), icon: "prev", run: () => platform.prev() },
      { id: "pb-mute", label: t("palette_cmd_mute"), category: t("palette_cat_playback"), icon: "mute", run: () => platform.toggleMute() },
      { id: "perf-cycle", label: t("palette_cmd_perf_toggle"), category: t("palette_cat_appearance"), icon: "performance", run: () => {
        const modes = ENUMS.performanceMode;
        const next = modes[(modes.indexOf(store.get().performanceMode) + 1) % modes.length];
        store.update({ performanceMode: next });
        platform.notify(`${t("s_perfMode")}: ${t(`opt_perf_${next}`)}`);
      } },
    ];

    for (const name of [...Object.keys(BUILTIN_PRESETS), ...Object.keys(cfg.customPresets)]) {
      cmds.push({
        id: `preset-${name}`,
        label: t("palette_cmd_preset", { name: BUILTIN_PRESETS[name] ? t(`preset_${name}`) : name }),
        category: t("palette_cat_appearance"),
        icon: "presets",
        run: () => store.update({ preset: name, appearanceMode: "manual" }),
      });
    }
    for (const mode of ENUMS.shuffleMode) {
      cmds.push({
        id: `shuffle-${mode}`,
        label: t("palette_cmd_shuffle", { name: t(`shuffle_mode_${mode}`) }),
        category: t("palette_cat_playback"),
        icon: "smartShuffle",
        run: () => store.update({ shuffleMode: mode }),
      });
    }
    return cmds;
  }

  private entity(it: Pick<SpotifyEntity, "uri" | "name" | "subtitle" | "image">, category: string): PaletteCommand {
    const { platform } = this.deps;
    const kind = it.uri.split(":")[1] ?? "";
    const playable = kind === "track" || kind === "episode";
    return {
      id: `uri-${it.uri}`, uri: it.uri, image: it.image ?? "", category, icon: KIND_ICON[kind] ?? "album",
      label: it.subtitle ? `${it.name} — ${it.subtitle}` : it.name,
      badge: t(`home.kind.${kind}`),
      run: () => {
        const path = playable ? null : platform.uriToPath(it.uri);
        if (path) platform.navigate(path); else platform.play(it.uri);
      },
    };
  }

  private async localTracks(): Promise<PaletteCommand[]> {
    const { history, platform } = this.deps;
    if (!history.db.supported) return [];
    const seen = new Set<string>();
    const out: PaletteCommand[] = [];
    for (const ev of await history.db.query({ limit: 400 }).catch(() => [])) {
      if (seen.has(ev.uri) || !/^spotify:(track|episode):/.test(ev.uri)) continue;
      seen.add(ev.uri);
      out.push({ ...this.entity({ uri: ev.uri, name: ev.title, subtitle: ev.artists.map((a) => a.name).join(", "), image: "" }, t("palette_cat_history")), icon: "history", badge: t("local_data_badge"),
        run: () => platform.playInContext(ev.contextUri || ev.albumUri || ev.uri, ev.uri) });
    }
    return out;
  }

  open(): void {
    if (this.backdrop || typeof document === "undefined") return;
    this.prevFocus = document.activeElement as HTMLElement | null;
    const { platform, store } = this.deps;
    const commands = this.buildCommands();
    const pins = store.get().pins.map((p) => this.entity(p, t("palette_cat_pins")));
    let library: PaletteCommand[] = [], local: PaletteCommand[] = [], devices: PaletteCommand[] = [], remote: PaletteCommand[] = [];
    let status = "";
    let shown: PaletteCommand[] = [];
    let rows: HTMLElement[] = [];
    let selected = 0;

    const input = h("input", { type: "search", class: "ob-palette-input", placeholder: t("palette_placeholder"), role: "combobox", "aria-expanded": "true", "aria-controls": "ob-palette-list", "aria-label": t("nav_palette") });
    const list = h("div", { class: "ob-palette-list", role: "listbox", id: "ob-palette-list" });
    const foot = h("div", { class: "ob-palette-foot", role: "status" });

    const execute = (cmd: PaletteCommand, play = false) => {
      if (!cmd.uri) {
        this.recentIds = [cmd.id, ...this.recentIds.filter((x) => x !== cmd.id)].slice(0, 5);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(this.recentIds)); } catch { /* storage unavailable */ }
      }
      this.close();
      if (play && cmd.uri) platform.play(cmd.uri); else cmd.run();
    };

    const select = (i: number, scroll = true) => {
      rows[selected]?.classList.remove("is-selected");
      rows[selected]?.setAttribute("aria-selected", "false");
      selected = rows.length ? (i + rows.length) % rows.length : 0;
      const el = rows[selected];
      el?.classList.add("is-selected");
      el?.setAttribute("aria-selected", "true");
      if (el) input.setAttribute("aria-activedescendant", el.id); else input.removeAttribute("aria-activedescendant");
      if (scroll) el?.scrollIntoView?.({ block: "nearest" });
    };

    const rank = (q: string, items: PaletteCommand[], max: number, byCategory = false) => items
      .map((c) => ({ c, s: Math.max(fuzzyScore(q, c.label), byCategory ? fuzzyScore(q, c.category) * 0.7 : -1) }))
      .filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.c);

    const render = () => {
      const raw = input.value.trim(), onlyCommands = raw.startsWith(">"), q = onlyCommands ? raw.slice(1).trim() : raw;
      const keep = shown[selected]?.id;
      const groups: [string, PaletteCommand[]][] = [];
      if (!q) {
        const recents = this.recentIds.map((id) => commands.find((c) => c.id === id)).filter((c): c is PaletteCommand => !!c);
        if (recents.length) groups.push([t("palette_cat_recent"), recents]);
        if (!onlyCommands && pins.length) groups.push([t("palette_cat_pins"), pins.slice(0, 8)]);
        const rest = commands.filter((c) => !recents.includes(c));
        for (const cat of new Set(rest.map((c) => c.category))) groups.push([cat, rest.filter((c) => c.category === cat)]);
      } else {
        const cmds = rank(q, [...commands, ...devices], onlyCommands ? 30 : 6, true);
        groups.push([t("palette_cat_commands"), cmds]);
        if (!onlyCommands) {
          const seen = new Set<string>();
          const uniq = (l: PaletteCommand[]) => l.filter((c) => !seen.has(c.uri!) && !!seen.add(c.uri!));
          groups.push([t("palette_cat_pins"), uniq(rank(q, pins, 4))], [t("palette_cat_library"), uniq(rank(q, library, 6))], [t("palette_cat_spotify"), uniq(remote).slice(0, 12)], [t("palette_cat_history"), uniq(rank(q, local, 5))]);
        }
      }
      // The group with the best match comes first: a playlist called "Focus" must not hide under commands that merely contain the letters.
      const best = (l: PaletteCommand[]) => Math.max(-1, ...l.slice(0, 3).map((c) => fuzzyScore(q, c.label)));
      if (q && !onlyCommands) groups.sort((a, b) => (b[1] === remote ? 0 : best(b[1])) - (a[1] === remote ? 0 : best(a[1])));
      shown = groups.flatMap(([, l]) => l);
      rows = [];
      const nodes: HTMLElement[] = [];
      for (const [cat, items] of groups) {
        if (!items.length) continue;
        nodes.push(h("div", { class: "ob-palette-cat", role: "presentation" }, cat));
        for (const cmd of items) {
          const i = rows.length;
          const row = h("div", { id: `ob-pal-${i}`, role: "option", class: "ob-palette-item", "aria-selected": "false", onClick: ((e: MouseEvent) => execute(cmd, e.ctrlKey || e.metaKey)) as unknown as EventListener },
            cmd.uri ? artwork(cmd.image, "ob-palette-art", cmd.icon, cmd.uri.startsWith("spotify:artist:")) : icon(cmd.icon, { size: 16 }),
            h("span", { class: "ob-palette-item-lbl" }, cmd.label),
            cmd.badge ? h("span", { class: "ob-badge" }, cmd.badge) : null,
            cmd.shortcut ? h("span", { class: "ob-kbd" }, cmd.shortcut) : null);
          row.addEventListener("mousemove", () => { if (selected !== i) select(i, false); });
          if (cmd.uri) row.addEventListener("contextmenu", (e) => { e.preventDefault(); this.close(); openEntityMenu(this.deps, cmd.uri!, e); });
          rows.push(row);
          nodes.push(row);
        }
      }
      if (!rows.length && !status) nodes.push(h("div", { class: "ob-empty" }, t("palette_empty")));
      replace(list, ...nodes);
      replace(foot, status || t("palette_hint"));
      // Results that arrive later must not move the selection away from what the user picked.
      const at = keep ? shown.findIndex((c) => c.id === keep) : -1;
      select(at > 0 ? at : 0, at > 0);
    };

    const search = () => {
      const q = input.value.trim();
      const my = ++this.seq;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      if (q.length < 2 || q.startsWith(">")) { remote = []; status = ""; return; }
      status = t("palette_searching");
      this.timer = setTimeout(() => {
        platform.searchEntities(q, 12).then((found) => {
          if (my !== this.seq || !this.backdrop) return;
          remote = found.map((e) => this.entity(e, t("palette_cat_spotify")));
          status = "";
          render();
        }, () => {
          if (my !== this.seq || !this.backdrop) return;
          remote = [];
          status = t("palette_search_failed");
          render();
        });
      }, SEARCH_DELAY_MS);
    };

    input.addEventListener("input", () => { shown = []; selected = 0; search(); render(); });
    input.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); select(selected + (e.key === "ArrowDown" ? 1 : -1)); }
      else if (e.key === "Enter" && shown[selected]) { e.preventDefault(); execute(shown[selected], e.ctrlKey || e.metaKey); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); this.close(); }
    });

    const dialog = h("div", { class: "ob-palette", role: "dialog", "aria-modal": "true", "aria-label": t("nav_palette") },
      h("div", { class: "ob-palette-input-row" }, icon("search", { size: 20 }), input, h("span", { class: "ob-kbd" }, "ESC")),
      list, foot);
    const backdrop = h("div", { class: "ob-palette-backdrop" }, dialog);
    this.backdrop = backdrop;
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) this.close(); });
    backdrop.addEventListener("keydown", (e) => trapTab(e, backdrop));
    document.body.append(backdrop);
    render();
    input.focus();

    // Local sources fill in as they arrive; each one is optional.
    const fill = (load: Promise<PaletteCommand[]>, set: (l: PaletteCommand[]) => void) => void load.then((l) => {
      if (this.backdrop !== backdrop) return;
      set(l);
      if (input.value.trim()) render();
    }).catch(() => undefined);
    fill(this.localTracks(), (l) => { local = l; });
    fill(platform.libraryItems("all", 200).then((l) => l.map((e) => this.entity(e, t("palette_cat_library")))), (l) => { library = l; });
    fill(Promise.resolve(platform.devices.get().devices.filter((d) => !d.active && !d.disabled).map((d): PaletteCommand => ({
      id: `device-${d.id}`, label: t("palette_play_on", { name: d.name }), category: t("palette_cat_devices"), icon: "connect",
      run: () => void platform.devices.transfer(d.id).then((r) => { if (r === "failed" || r === "timeout") platform.notify(t("dock_transfer_failed"), true); }),
    }))), (l) => { devices = l; });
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

  dispose(): void {
    this.close();
  }
}
