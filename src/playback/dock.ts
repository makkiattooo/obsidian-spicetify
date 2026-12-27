/**
 * Obsidian player bar.
 *
 * One DOM for every arrangement: track, transport, timeline, volume and tools are siblings inside a grid, and the attributes
 * written by the theme engine (data-ob-dock, -mode, -bg, -vol) place them. Changing the look never rebuilds the bar, so a drag
 * on the timeline or the keyboard focus survives it.
 */
import { h, safeImageUrl, setAttr, setText } from "../core/dom.ts";
import { formatClock } from "../core/format.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon, setIcon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import type { SpotifyPlatform, PlayerSnapshot } from "../platform/spotify.ts";
import { artistLine } from "../platform/track.ts";
import { followProgress, type ProgressFollower } from "./progress.ts";
import type { SleepTimer } from "../playback/sleepTimer.ts";
import type { ConfigStore } from "../state/store.ts";
import { openEntityMenu } from "../components/entityMenu.ts";
import { membership } from "../playlists/membership.ts";
import { pickPlaylist } from "../pages/actions.ts";
import { menuLine, openContextMenu, openPopoverMenu, type MenuItem } from "../components/ui.ts";
import type { IconName } from "../icons/map.ts";
import { MODULE_ACTION } from "../core/catalog.ts";
import type { ActionRegistry, KeyService } from "../core/actions.ts";
import type { VideoService } from "./video.ts";
import { openDevicePanel } from "./devices.ts";
import { createShufflePill, type ShufflePill } from "./shuffleMenu.ts";

export interface DockCallbacks {
  registry: ActionRegistry;
  keys: KeyService;
  video: VideoService;
  openSleepSettings: () => void;
  customize: () => void;
}

/** What gives way first when the bar gets narrow. Everything that is not listed stays; what leaves is in the "more" menu. */
const LEAVES = ["share", "radio", "focus", "details", "download", "mini", "cinematic", "sleep", "lyrics", "back15", "fwd15", "volume", "queue", "video", "connect", "add", "repeat", "shuffle", "like"];
/** Order of the "more" menu; "" is a line. */
const MORE = ["like", "add", "details", "", "video", "lyrics", "queue", "", "connect", "mini", "cinematic", "download", "", "radio", "share", "focus"];
const ICONS: Record<string, IconName> = { back15: "rewind", fwd15: "ahead", add: "add", details: "info", lyrics: "lyrics", queue: "queue", cinematic: "cinematic", mini: "mini", focus: "focus", download: "offline", radio: "radio", share: "share", video: "video" };

export class PlaybackDock {
  private scope = new Scope("playback-dock");
  private root: HTMLElement | null = null;
  private nativeBar: HTMLElement | null = null;
  private viewScope: Scope | null = null;
  private pos: ProgressFollower | null = null;
  private draggingSeek = false;

  private platform: SpotifyPlatform;
  private store: ConfigStore;
  private timer: SleepTimer;
  private wrap: HTMLElement | null = null;
  private mods = new Map<string, HTMLElement>();
  private zones!: { left: HTMLElement; center: HTMLElement; right: HTMLElement };
  private dropped = new Set<string>();
  private overflowBtn!: HTMLButtonElement;
  private cb: DockCallbacks;

  // Cached element refs (updated in place without rebuilding DOM)
  private artImg!: HTMLImageElement;
  private titleBtn!: HTMLButtonElement;
  private artistBtn!: HTMLElement;
  private memberBtn!: HTMLButtonElement;
  private favBtn!: HTMLButtonElement;
  private favIcon!: SVGSVGElement;
  private shufflePill!: ShufflePill;
  private playBtn!: HTMLButtonElement;
  private playIcon!: SVGSVGElement;
  private repeatBtn!: HTMLButtonElement;
  private repeatIcon!: SVGSVGElement;
  private elapsedEl!: HTMLElement;
  private totalBtn!: HTMLButtonElement;
  private seekInput!: HTMLInputElement;
  private volBtn!: HTMLButtonElement;
  private volIcon!: SVGSVGElement;
  private volInput!: HTMLInputElement;
  private timerBadge!: HTMLButtonElement;

  private lastSnap: PlayerSnapshot | null = null;
  private durationMs = 0;
  private deviceEl!: HTMLButtonElement;
  private connectBtn!: HTMLButtonElement;
  private artUrl = "";

  constructor(platform: SpotifyPlatform, store: ConfigStore, timer: SleepTimer, cb: DockCallbacks) {
    this.platform = platform;
    this.store = store;
    this.timer = timer;
    this.cb = cb;
  }

  init(): void {
    this.syncMount();
    this.scope.add(this.store.events.on("change", ({ keys }) => {
      if (keys.includes("dockEnabled")) this.syncMount();
      else if (this.root) {
        if (keys.includes("shuffleMode")) this.syncShuffleIcon();
        if (keys.includes("dockSlots") || keys.includes("dockExtra") || keys.includes("dockLayout")) this.arrange();
        if (keys.includes("dockBackground")) this.paintBackdrop();
        if (keys.includes("timeDisplay")) this.pos?.sync();
      }
    }));
    for (const ev of ["song", "playpause", "state"] as const) this.scope.add(this.platform.events.on(ev, (s) => this.updateState(s)));
    this.scope.add(this.platform.events.on("shuffle", () => this.syncShuffleIcon()));
    this.scope.add(this.timer.events.on("change", () => this.paintTimer()));
    // Spotify may rebuild its playback bar at any time (reconnects, account changes); an identity check is enough to notice.
    this.scope.interval(() => { if (this.store.get().dockEnabled && !this.root?.isConnected) this.syncMount(); }, 1000);
  }

  /** Rebuilds the dock with labels in the active language. */
  refreshLabels(): void {
    if (!this.root) return;
    this.unmount();
    this.syncMount();
  }

  private syncMount(): void {
    if (!this.store.get().dockEnabled) {
      this.unmount();
      return;
    }
    if (this.root?.isConnected) return;
    const host = q("nowPlayingBar");
    if (!host) return;
    if (this.root) this.unmount(); // detached together with Spotify's old bar
    this.viewScope = this.scope.child("playback-dock-view");
    this.build();
    this.wrap = h("div", { class: "ob-dock-host" }, this.root!);
    host.append(this.wrap);
    this.setNativeBarInert(host, true);
    this.updateState(this.platform.snapshot());
    this.paintTimer();
    if (typeof ResizeObserver !== "undefined") {
      let width = 0;
      const ro = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w !== width) { width = w; this.fit(); } });
      ro.observe(this.wrap);
      this.viewScope.add(() => ro.disconnect());
    }
    this.viewScope.add(this.cb.video.events.on("change", () => this.paintVideo()));
    this.gestures(this.root!, this.viewScope);
    this.pos = followProgress(this.platform, this.viewScope, (ms, dur) => {
      this.durationMs = dur;
      if (!this.draggingSeek) this.paintProgress(ms);
    }, { everyMs: this.store.get().performanceMode === "maximum" ? 1000 : 250 });
  }

  private setNativeBarInert(host: HTMLElement | null, hidden: boolean): void {
    const bar = (host?.querySelector?.(".main-nowPlayingBar-nowPlayingBar") as HTMLElement | null) ?? this.nativeBar;
    if (!bar) return;
    this.nativeBar = hidden ? bar : null;
    if (hidden) {
      bar.setAttribute("aria-hidden", "true");
      (bar as any).inert = true;
    } else {
      bar.removeAttribute("aria-hidden");
      (bar as any).inert = false;
    }
  }

  private unmount(): void {
    this.viewScope?.dispose();
    this.viewScope = null;
    this.pos = null;
    this.draggingSeek = false;
    this.artUrl = "";
    this.setNativeBarInert(null, false);
    this.wrap?.remove();
    this.wrap = null;
    this.root = null;
    this.mods.clear();
    this.dropped.clear();
  }

  private build(): void {
    // 1. Artwork
    this.artImg = h("img", { alt: "", decoding: "async", hidden: true });
    const artBtn = h("button", { type: "button", class: "ob-dock-art", "aria-label": t("s_artworkClick"), onClick: () => this.onArtworkClick() }, icon("album", { size: 20 }), this.artImg);

    // 2. Track metadata
    this.titleBtn = h("button", { type: "button", class: "ob-dock-title", onClick: () => {
      const uri = this.lastSnap?.track?.albumUri;
      const path = uri ? this.platform.uriToPath(uri) : null;
      if (path) this.platform.navigate(path);
    } }, t("no_track_playing"));
    this.artistBtn = h("div", { class: "ob-dock-artist" });
    // Shown only while another device is playing: this window then acts as a remote control for it.
    this.deviceEl = h("button", { type: "button", class: "ob-dock-device", hidden: true, onClick: () => openDevicePanel(this.deviceEl, this.platform.devices) }, icon("connect", { size: 16 }), h("span", null, ""));
    const meta = h("div", { class: "ob-dock-meta" }, this.titleBtn, this.artistBtn, this.deviceEl);

    // 3. Save track
    this.favIcon = icon("favorite", { size: 20 });
    this.favBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn ob-heart", "aria-label": t("dock_favorite_add"), onClick: () => {
      this.platform.toggleHeart();
    } }, this.favIcon);

    // 4-8. Transport controls: Shuffle (inline horizontal capsule) | Prev | Play/Pause | Next | Repeat
    this.shufflePill = createShufflePill({
      platform: this.platform,
      scope: this.viewScope!,
      iconSize: 20,
      className: "ob-dock-shuffle",
    });

    const prevBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_prev"), "aria-label": t("dock_prev"), onClick: () => this.platform.prev() }, icon("prev", { size: 24, fill: true }));

    this.playIcon = icon("play", { size: 28, fill: true });
    this.playBtn = h("button", { type: "button", class: "ob-dock-play", title: t("dock_play"), "aria-label": t("dock_play"), onClick: () => this.platform.togglePlay() }, this.playIcon);

    const nextBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_next"), "aria-label": t("dock_next"), onClick: () => this.platform.next() }, icon("next", { size: 24, fill: true }));

    this.repeatIcon = icon("repeat", { size: 20 });
    this.repeatBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_repeat_off"), "aria-label": t("dock_repeat_off"), onClick: () => {
      this.platform.cycleRepeat();
    } }, this.repeatIcon);


    // 9-11. Elapsed | Seek bar (flex) | Duration
    this.elapsedEl = h("span", { class: "ob-dock-time" }, "0:00");
    this.seekInput = h("input", { type: "range", class: "ob-seek", min: 0, max: 1000, value: 0, "aria-label": t("dock_seek") });
    this.seekInput.addEventListener("pointerdown", () => { this.draggingSeek = true; });
    for (const ev of ["pointercancel", "blur"]) this.seekInput.addEventListener(ev, () => { if (this.draggingSeek) { this.draggingSeek = false; this.pos?.sync(); } });
    this.seekInput.addEventListener("input", () => {
      const ms = (Number(this.seekInput.value) / 1000) * this.durationMs;
      this.paintProgress(ms);
    });
    this.seekInput.addEventListener("change", () => {
      this.draggingSeek = false;
      const ms = (Number(this.seekInput.value) / 1000) * this.durationMs;
      this.platform.seek(ms);
      this.pos?.jump(ms);
    });
    this.totalBtn = h("button", { type: "button", class: "ob-dock-time is-right", title: t("dock_time_toggle"), onClick: () => {
      const next = this.store.get().timeDisplay === "total" ? "remaining" : "total";
      this.store.update({ timeDisplay: next });
      this.pos?.sync();
    } }, "0:00");

    const timeline = h("div", { class: "ob-dock-timeline" }, this.elapsedEl, this.seekInput, this.totalBtn);

    // 12. Compact Volume
    this.volIcon = icon("volume", { size: 20 });
    this.volBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_mute"), "aria-label": t("dock_mute"), onClick: () => {
      this.platform.toggleMute();
    } }, this.volIcon);
    this.volInput = h("input", { type: "range", class: "ob-seek ob-dock-vol-slider", min: 0, max: 100, value: 100, "aria-label": t("dock_volume") });
    this.volInput.addEventListener("input", () => {
      const v = Number(this.volInput.value) / 100;
      this.volInput.style.setProperty("--ob-pct", `${this.volInput.value}%`);
      this.platform.setVolume(v);
      this.paintVolume(v, v === 0);
    });
    const volGroup = h("div", { class: "ob-dock-vol" }, this.volBtn, this.volInput);

    // 13. Playback Utilities + Responsive Overflow Menu
    this.timerBadge = h("button", { type: "button", class: "ob-dock-timer-badge", style: "display:none", title: t("sleep_title"), onClick: () => this.cb.openSleepSettings() }, icon("timer", { size: 16 }), h("span", null, ""));
    const connectBtn = this.connectBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_connect"), "aria-label": t("dock_connect"), "aria-haspopup": "dialog", "aria-expanded": "false", onClick: () => openDevicePanel(connectBtn, this.platform.devices) }, icon("connect", { size: 20 }));
    const more = this.overflowBtn = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: t("dock_overflow"), "aria-label": t("dock_overflow"), "aria-haspopup": "menu", "aria-expanded": "false", onClick: () => openPopoverMenu(more, this.moreItems(), "right", this.store.get().dockExtra.position === "bottom") }, icon("more", { size: 20 }));
    this.memberBtn = membership(this.platform).button("", "ob-icon-btn ob-dock-btn", (el) => this.pickCurrent(el));
    const likeGroup = h("div", { class: "ob-dock-like" }, this.favBtn, this.memberBtn);
    meta.addEventListener("contextmenu", (e) => { const tr = this.lastSnap?.track; if (!tr) return; e.preventDefault(); e.stopPropagation(); openEntityMenu({ platform: this.platform, store: this.store }, tr.uri, e, tr); });
    this.mods = new Map<string, HTMLElement>([["cover", artBtn], ["info", meta], ["like", likeGroup], ["shuffle", this.shufflePill.el], ["prev", prevBtn], ["play", this.playBtn], ["next", nextBtn], ["repeat", this.repeatBtn], ["volume", volGroup], ["sleep", this.timerBadge], ["connect", connectBtn], ["more", more]]);
    this.zones = { left: h("div", { class: "ob-dock-track" }), center: h("div", { class: "ob-dock-transport" }), right: h("div", { class: "ob-dock-utils" }) };
    this.root = h("section", { class: "ob-dock", role: "region", "aria-label": t("cat_dock") }, this.zones.left, this.zones.center, timeline, this.zones.right);
    this.arrange();
  }

  private run(ref: string, from?: HTMLElement): void { this.cb.registry.run(ref, from); }

  /** Element of a module; the simple ones are made when they are first used. */
  private module(id: string): HTMLElement | null {
    const have = this.mods.get(id);
    if (have) return have;
    const own = id.startsWith("do:"), ref = own ? id.slice(3) : MODULE_ACTION[id];
    if (!ref || !this.cb.registry.has(ref)) return null;
    if (id === "add") {
      const add = membership(this.platform).button("", "ob-icon-btn ob-dock-btn", (el) => this.pickCurrent(el));
      this.mods.set(id, add);
      return add;
    }
    const label = own ? this.cb.registry.label(ref) : t(`dock.item.${id}`);
    const b = h("button", { type: "button", class: "ob-icon-btn ob-dock-btn", title: label, "aria-label": label, "data-action": ref, onClick: () => this.run(ref, b) }, icon(own ? this.cb.registry.get(ref)!.icon : ICONS[id] ?? "more", { size: 20 }), h("span", { class: "ob-dock-lbl" }, label));
    this.mods.set(id, b);
    return b;
  }

  /** Puts the modules where the settings say. Elements are moved, never rebuilt, so the focus and a running drag survive. */
  private arrange(): void {
    if (!this.root) return;
    const c = this.store.get(), sl = c.dockSlots, x = c.dockExtra;
    const fill = (zone: HTMLElement, ids: string[]) => {
      const els = ids.map((id) => (id === "sep" ? h("i", { class: "ob-dock-sep", "aria-hidden": "true" }) : id === "space" ? h("i", { class: "ob-dock-space", "aria-hidden": "true" }) : this.module(id))).filter((e): e is HTMLElement => !!e);
      const same = els.length === zone.children.length && els.every((e, i) => zone.children[i] === e);
      if (!same) zone.replaceChildren(...els);
    };
    fill(this.zones.left, sl.left); fill(this.zones.center, sl.center);
    fill(this.zones.right, [...sl.right, ...([...sl.left, ...sl.center, ...sl.right].includes("more") ? [] : ["more"])]);
    this.elapsedEl.hidden = this.totalBtn.hidden = !x.time;
    this.root.classList.toggle("has-labels", x.labels);
    // one plus is enough: with its own module in the layout, the one beside the heart goes
    this.memberBtn.hidden = [...sl.left, ...sl.center, ...sl.right].includes("add");
    this.syncMember();
    this.syncHeart();
    this.paintVideo();
    this.paintTimer();
    this.fit();
  }

  /** Moves modules into the "more" menu while the zones do not fit next to each other. */
  private fit(): void {
    const root = this.root, c = this.store.get();
    if (!root) return;
    for (const id of this.dropped) this.mods.get(id)?.classList.remove("is-dropped");
    this.dropped.clear();
    const width = root.clientWidth;
    if (width) {
      const need = () => {
        const wide = (z: HTMLElement) => [...z.children].reduce((n, e) => { const el = e as HTMLElement; return n + (el.hidden || el.classList.contains("is-dropped") || el.classList.contains("ob-dock-space") ? 0 : (el === this.mods.get("info") ? 130 : el.offsetWidth) + c.dockExtra.gap); }, 0);
        const l = wide(this.zones.left), m = wide(this.zones.center), r = wide(this.zones.right);
        return c.dockLayout === "stacked" ? 2 * Math.max(l, r) + Math.max(m, 280, root.clientWidth * 0.38) + 76 : l + m + r + 260;
      };
      const all = [...c.dockSlots.left, ...c.dockSlots.center, ...c.dockSlots.right];
      for (const id of [...all.filter((i) => i.startsWith("do:")).reverse(), ...LEAVES]) {
        if (need() <= width) break;
        const el = this.mods.get(id);
        if (!el || !all.includes(id)) continue;
        el.classList.add("is-dropped");
        this.dropped.add(id);
        this.overflowBtn.classList.remove("is-dropped"); // it takes room too
      }
    }
    // an own bar without the button gets one only when something had to leave
    this.overflowBtn.classList.toggle("is-dropped", !this.dropped.size && ![...c.dockSlots.left, ...c.dockSlots.center, ...c.dockSlots.right].includes("more"));
  }

  /** Everything the bar does not show right now, with its shortcut. */
  private moreItems(): MenuItem[] {
    const c = this.store.get(), reg = this.cb.registry, shown = new Set([...c.dockSlots.left, ...c.dockSlots.center, ...c.dockSlots.right].filter((id) => !this.dropped.has(id)));
    const item = (ref: string, label = reg.label(ref), ic = reg.get(ref)?.icon): MenuItem => ({ label, iconName: ic, shortcut: this.cb.keys.hint(ref), disabled: !reg.available(ref), active: reg.get(ref)?.on?.(ref.split(":")[1]) || undefined, onSelect: () => this.run(ref, this.overflowBtn) });
    const out: MenuItem[] = [];
    for (const id of MORE) {
      if (!id) { if (out.length && !out[out.length - 1].separator) out.push(menuLine); continue; }
      if (!shown.has(id)) out.push(item(MODULE_ACTION[id], t(`dock.item.${id}`), ICONS[id]));
    }
    for (const id of this.dropped) if (id.startsWith("do:")) out.push(item(id.slice(3)));
    out.push({ label: t("dock_fullscreen"), iconName: "fullscreen", onSelect: () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); else document.documentElement.requestFullscreen?.().catch(() => {}); } },
      { label: t("sleep_title"), iconName: "timer", children: () => reg.get("sleep.set")!.values!().map((v) => item(`sleep.set:${v.value}`, v.label, undefined)) }, menuLine,
      { label: t("dock.customize"), iconName: "tune", onSelect: () => this.cb.customize() });
    return out;
  }

  /** Optional gestures; without a setting the bar behaves as before. */
  private gestures(root: HTMLElement, s: Scope): void {
    const g = () => this.store.get().dockExtra.gestures, part = (e: Event) => { const el = e.target as HTMLElement; return el.closest(".ob-dock-art") ? "cover" : el.closest(".ob-dock-meta") ? "info" : el.closest("button, input") ? "" : "bar"; };
    s.on(root, "dblclick", (e) => { const p = part(e), ref = p ? g()[`${p}Double`] : ""; if (ref) this.run(ref, e.target as HTMLElement); });
    s.on(root, "auxclick", (e) => { if (e.button !== 1) return; const p = part(e), ref = p === "cover" ? g().coverMiddle : p === "bar" ? g().barMiddle : ""; if (ref) { e.preventDefault(); this.run(ref, e.target as HTMLElement); } });
    s.on(root, "contextmenu", (e) => { if (part(e) === "bar") { e.preventDefault(); openContextMenu(e, [{ label: t("dock.customize"), iconName: "tune", onSelect: () => this.cb.customize() }]); } });
    let last = 0;
    s.on(root, "wheel", (e) => {
      const el = e.target as HTMLElement, w = el.closest(".ob-dock-vol") ? "volume" : this.store.get().dockExtra.wheel;
      if (w === "none" || !e.deltaY) return;
      e.preventDefault();
      const up = e.deltaY < 0;
      if (w === "volume") this.run(up ? "playback.volumeUp" : "playback.volumeDown");
      else if (Date.now() - last > (w === "track" ? 500 : 80)) { last = Date.now(); this.run(w === "seek" ? `playback.seek:${up ? 5 : -5}` : up ? "playback.next" : "playback.prev"); }
    }, { passive: false });
  }

  /** The switch between sound and picture is there only while Spotify offers one for this track. */
  private paintVideo(): void {
    const b = this.mods.get("video"), v = this.cb.video.get();
    if (!b) return;
    const hide = !v.canVideo && !v.canAudio, was = b.hidden;
    b.hidden = hide;
    b.classList.toggle("is-active", v.canAudio);
    b.classList.toggle("is-busy", v.switching);
    const label = t(v.canAudio ? "video.toAudio" : "video.toVideo");
    b.title = label;
    setAttr(b, "aria-label", label);
    if (was !== hide) this.fit();
  }

  private pickCurrent(anchor: HTMLElement): void {
    const tr = this.lastSnap?.track;
    if (tr) pickPlaylist(anchor, { platform: this.platform, store: this.store }, [tr.uri]);
  }

  private syncMember(): void {
    const uri = this.lastSnap?.track?.uri ?? "", ok = /^spotify:(track|episode):/.test(uri);
    for (const el of [this.memberBtn, this.mods.get("add")]) {
      if (!el) continue;
      if (ok) membership(this.platform).retarget(el, uri);
      el.classList.toggle("is-void", !ok);
    }
  }

  /** Every artist is its own link. */
  private paintArtists(tr: PlayerSnapshot["track"]): void {
    const sig = tr ? tr.artists.map((a) => `${a.uri}|${a.name}`).join(",") || "?" : "";
    if (this.artistBtn.getAttribute("data-sig") === sig) return;
    this.artistBtn.setAttribute("data-sig", sig);
    const go = (uri: string) => { const path = this.platform.uriToPath(uri); if (path) this.platform.navigate(path); };
    this.artistBtn.replaceChildren(...(!tr ? [] : !tr.artists.length ? [t("unknown_artist")] : tr.artists.flatMap((a, i) => [i ? ", " : "", a.uri ? h("button", { type: "button", class: "ob-dock-artist-link", onClick: () => go(a.uri!) }, a.name) : a.name])));
  }

  private syncHeart(): void {
    const heart = this.lastSnap?.heart ?? null;
    this.favBtn.hidden = heart === null;
    if (heart === null) return;
    setIcon(this.favIcon, "favorite", heart);
    this.favBtn.classList.toggle("is-active", heart);
    setAttr(this.favBtn, "aria-label", heart ? t("dock_favorite_remove") : t("dock_favorite_add"));
    setAttr(this.favBtn, "aria-pressed", String(heart));
  }

  /** The cover as background is one small, already loaded image; the blur is baked by the compositor once per track. */
  private paintBackdrop(): void {
    if (!this.root) return;
    const on = this.store.get().dockBackground === "artwork" && this.artUrl;
    if (on) this.root.style.setProperty("--ob-dock-cover", `url("${this.artUrl}")`);
    else this.root.style.removeProperty("--ob-dock-cover");
  }

  private onArtworkClick(): void {
    const action = this.store.get().artworkClickAction;
    if (action === "cinematic") this.run("cinematic.toggle");
    else if (action === "center") this.run("panel.show");
    else {
      const uri = this.lastSnap?.track?.albumUri;
      const path = uri ? this.platform.uriToPath(uri) : null;
      if (path) this.platform.navigate(path);
    }
  }

  private syncShuffleIcon(): void {
    const mode = this.lastSnap?.shuffleMode ?? this.platform.snapshot().shuffleMode;
    this.shufflePill?.sync(mode);
  }

  updateState(s: PlayerSnapshot): void {
    this.lastSnap = s;
    if (!this.root) return;
    const tr = s.track;
    this.paintArtwork(tr?.image ?? "");
    this.paintDevice();
    this.paintVideo();
    if (tr) {
      setText(this.titleBtn, tr.title || t("unknown_track"));
      setAttr(this.titleBtn, "title", `${tr.title} — ${artistLine(tr)}`);
    } else {
      setText(this.titleBtn, t("no_track_playing"));
    }
    this.paintArtists(tr);
    this.syncMember();

    this.durationMs = this.platform.duration() || tr?.durationMs || 0; // same stream length the native bar shows (catalogue length can differ by seconds)

    setIcon(this.playIcon, s.isPaused ? "play" : "pause", true);
    this.playBtn.title = s.isPaused ? t("dock_play") : t("dock_pause");
    this.playBtn.setAttribute("aria-label", this.playBtn.title);

    this.syncHeart();

    this.syncShuffleIcon();

    setIcon(this.repeatIcon, s.repeat === 2 ? "repeatOne" : "repeat", s.repeat > 0);
    this.repeatBtn.classList.toggle("is-active", s.repeat > 0);
    const repLbl = s.repeat === 2 ? t("dock_repeat_track") : s.repeat === 1 ? t("dock_repeat_context") : t("dock_repeat_off");
    this.repeatBtn.title = repLbl;
    this.repeatBtn.setAttribute("aria-label", repLbl);

    this.paintVolume(s.volume, s.muted);
  }

  /** Keeps the old cover until the new one is ready and never leaves the previous track's cover on a track without one. */
  private paintArtwork(raw: string): void {
    const url = safeImageUrl(raw);
    if (url === this.artUrl) return;
    this.artUrl = url;
    this.paintBackdrop();
    if (!url) { this.artImg.hidden = true; return; }
    const next = h("img", { alt: "", decoding: "async" });
    next.onload = () => { if (this.artUrl === url) { this.artImg.replaceWith(next); this.artImg = next; } };
    next.onerror = () => { if (this.artUrl === url) this.artImg.hidden = true; };
    next.src = url;
  }

  private paintDevice(): void {
    const d = this.platform.connectDevice();
    const remote = !!d && !d.local;
    this.deviceEl.hidden = !remote;
    this.artistBtn.hidden = remote; // same row height, the artist stays in the tooltip of the title
    this.connectBtn.classList.toggle("is-active", remote);
    if (!remote) return;
    const label = t("dock_playing_on", { name: d.name });
    setText(this.deviceEl.lastElementChild!, label);
    setAttr(this.deviceEl, "title", label);
  }

  private paintVolume(vol: number, muted: boolean): void {
    const pct = muted ? 0 : Math.round(vol * 100);
    const busy = typeof document !== "undefined" && document.activeElement === this.volInput;
    if (!busy || muted) { // the user's own drag is ahead of Spotify's echo
      this.volInput.value = String(pct);
      this.volInput.style.setProperty("--ob-pct", `${pct}%`);
    }
    setIcon(this.volIcon, muted || pct === 0 ? "mute" : pct < 45 ? "volumeLow" : "volume");
    this.volBtn.title = muted ? t("dock_unmute") : t("dock_mute");
    setAttr(this.volBtn, "aria-label", this.volBtn.title);
  }

  private paintProgress(ms: number): void {
    if (!this.seekInput) return; // progress events can arrive before the dock is built (start-up race)
    const clamped = Math.max(0, Math.min(this.durationMs || ms, ms));
    const pct = this.durationMs > 0 ? (clamped / this.durationMs) * 100 : 0;
    // No duration (DJ commentary, ads, live streams): show an indeterminate bar and disable seeking.
    const live = !(this.durationMs > 0);
    this.seekInput.disabled = live;
    this.seekInput.closest(".ob-dock-timeline")?.classList.toggle("is-live", live);
    this.seekInput.value = String(Math.round(pct * 10));
    this.seekInput.style.setProperty("--ob-pct", `${pct.toFixed(2)}%`);
    setAttr(this.seekInput, "aria-valuetext", `${formatClock(clamped)} / ${formatClock(this.durationMs)}`);
    setText(this.elapsedEl, live ? "" : formatClock(clamped));
    const rightText = this.store.get().timeDisplay === "remaining" && this.durationMs > 0
      ? `-${formatClock(Math.max(0, this.durationMs - clamped))}`
      : formatClock(this.durationMs);
    setText(this.totalBtn, live ? "" : rightText);
  }

  private paintTimer(): void {
    if (!this.root) return;
    const st = this.timer.get();
    if (st.mode === "off") {
      this.timerBadge.style.display = "none";
      return;
    }
    this.timerBadge.style.display = "";
    const span = this.timerBadge.lastElementChild!;
    if (st.mode === "duration") setText(span, formatClock(this.timer.remainingMs()));
    else if (st.mode === "end_track") setText(span, t("sleep_end_track"));
    else setText(span, t("sleep_end_queue"));
  }

  dispose(): void {
    this.unmount();
    this.scope.dispose();
  }
}
